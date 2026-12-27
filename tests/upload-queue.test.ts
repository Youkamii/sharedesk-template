import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createPendingUploadFlow } from "../src/lib/client/pending-upload-flow";
import { createMemoryPendingUploadStore } from "../src/lib/client/pending-uploads";
import { thumbnailKind, thumbnailRetryDelay } from "../src/lib/client/thumbnail";
import {
  createUploadQueue,
  uploadSummary,
  visibleUploads,
  type UploadItem,
} from "../src/lib/client/upload-queue";
import { createSerialQueue } from "../src/lib/serial-queue";
import { getAdapter } from "../src/lib/storage";
import { ROOT_ID, StorageError } from "../src/lib/storage/types";
import {
  finishUploadReservations,
  getStorageStatus,
  reserveUploads,
} from "../src/lib/storage-quota";
import { setDeskSettings } from "../src/lib/users";

const target = (name: string) => ({
  id: name,
  file: new File(["x"], name),
  parentId: ROOT_ID,
});
const session = { mode: "proxy" } as const;
const tick = () => new Promise((resolve) => setImmediate(resolve));

test("준비는 묶어서 한 번에 하나씩, 전송은 정한 수까지만 동시에 돈다 (#42)", async () => {
  const queue = createUploadQueue(undefined, 3, 10);
  const groups: number[] = [];
  let preparing = 0;
  let sending = 0;
  let peak = 0;
  const outcomes = await queue.add(
    Array.from({ length: 25 }, (_, index) => target(`${index}`)),
    {
      prepare: async (group) => {
        preparing += 1;
        assert.equal(preparing, 1);
        groups.push(group.length);
        await tick();
        preparing -= 1;
        return group.map(() => session);
      },
      send: async () => {
        sending += 1;
        peak = Math.max(peak, sending);
        await tick();
        sending -= 1;
      },
    },
  );
  assert.deepEqual(groups, [10, 10, 5]);
  assert.equal(peak, 3);
  assert.deepEqual(outcomes.map((item) => item.target.id), Array.from({ length: 25 }, (_, i) => `${i}`));
  assert.ok(outcomes.every((item) => item.ok));
});

test("큰 파일은 묶지 않고, 준비만 해 둔 양이 상한을 넘으면 더 준비하지 않는다 (#42)", async () => {
  const queue = createUploadQueue();
  const big = (name: string) => {
    const file = new File([], name);
    Object.defineProperty(file, "size", { value: 1024 ** 3 });
    return { id: name, file, parentId: ROOT_ID };
  };
  const groups: number[] = [];
  const finish: Array<() => void> = [];
  const running = queue.add(["1", "2", "3", "4", "5", "6"].map(big), {
    prepare: async (group) => {
      groups.push(group.length);
      return group.map(() => session);
    },
    send: () => new Promise<void>((resolve) => finish.push(resolve)),
  });
  for (let i = 0; i < 10; i += 1) await tick();
  assert.equal(finish.length, 3);
  assert.deepEqual(groups, [1, 1, 1, 1], "보내는 셋과 다음 하나까지만");
  while (groups.length < 6 || finish.length) {
    finish.splice(0).forEach((resolve) => resolve());
    await tick();
  }
  assert.ok((await running).every((item) => item.ok));
});

test("한 파일의 실패는 나머지를 막지 않고, 다 보낸 파일은 완료 처리 전에 자리를 비운다 (#42)", async () => {
  const queue = createUploadQueue(undefined, 1, 10);
  let finishFirst = () => {};
  const started: string[] = [];
  const running = queue.add(["a", "거부", "b", "끊김", "c"].map(target), {
    prepare: async (group) =>
      group.map((item) => (item.id === "거부" ? new Error("용량 부족") : session)),
    send: async (item, _session, onTransferred) => {
      started.push(item.id);
      if (item.id === "끊김") throw new Error("네트워크");
      if (item.id !== "a") return;
      onTransferred();
      await new Promise<void>((resolve) => { finishFirst = resolve; });
    },
  });
  await tick();
  await tick();
  assert.deepEqual(started, ["a", "b", "끊김", "c"], "a의 완료 처리를 기다리지 않는다");
  finishFirst();
  assert.deepEqual((await running).map((item) => item.ok), [true, false, true, false, true]);

  const lost = await queue.add([target("d")], {
    prepare: async () => { throw new Error("서버"); },
    send: async () => assert.fail("준비가 실패하면 보내지 않는다"),
  });
  assert.equal(lost[0].ok, false);
});

test("잇달아 끝난 업로드의 완료 알림은 묶고, 결과는 파일마다 돌려준다 (#42)", async () => {
  const posts: unknown[] = [];
  let openFirst = () => {};
  const flow = createPendingUploadFlow({
    store: createMemoryPendingUploadStore(),
    onRecordsChange: () => {},
    startHeartbeat: () => () => {},
    completionLock: createSerialQueue(),
    post: async (_path, body) => {
      posts.push(body);
      if (posts.length === 1) {
        await new Promise<void>((resolve) => { openFirst = resolve; });
        return { ok: true };
      }
      return { results: [{ ok: true }, { error: "정보 불일치", status: 409 }] };
    },
    xhrFactory: () => {
      let load = () => {};
      let url = "";
      return {
        status: 200,
        get responseText() { return JSON.stringify({ id: `file-${url.at(-1)}` }); },
        upload: { addEventListener: () => {} },
        open: (_method: string, next: string) => { url = next; },
        setRequestHeader: () => {},
        getResponseHeader: () => null,
        addEventListener: (type: string, listener: () => void) => { if (type === "load") load = listener; },
        send: () => setImmediate(() => load()),
      } as unknown as XMLHttpRequest;
    },
  });
  const upload = (key: string) => {
    const file = new File(["x"], key);
    return flow.uploadDirect(
      flow.createRecord({ sessionUrl: `https://www.googleapis.com/upload/${key}`, reservationId: `r-${key}`, parentId: ROOT_ID, file }),
      file, () => {}, { persist: false },
    );
  };
  const uploads = Promise.allSettled(["1", "2", "3"].map(upload));
  for (let i = 0; i < 6; i += 1) await tick();
  openFirst();
  assert.deepEqual((await uploads).map((item) => item.status), ["fulfilled", "fulfilled", "rejected"]);
  assert.deepEqual(posts, [
    { reservationId: "r-1", fileId: "file-1" },
    { uploads: [{ reservationId: "r-2", fileId: "file-2" }, { reservationId: "r-3", fileId: "file-3" }] },
  ]);
});

test("묶음 예약은 합계로 한도를 지키고, 넘는 파일만 거부하며, 한 파일로 두 예약을 마칠 수 없다 (#42)", async () => {
  const root = await mkdtemp(join(tmpdir(), "sharedesk-batch-quota-"));
  const previousDriver = process.env.STORAGE_DRIVER;
  const previousRoot = process.env.LOCAL_STORAGE_ROOT;
  process.env.STORAGE_DRIVER = "local";
  process.env.LOCAL_STORAGE_ROOT = root;
  try {
    const mb = 1024 * 1024;
    await setDeskSettings({ deskStorageLimitBytes: 100 * mb });
    const file = (name: string, size: unknown) => ({ parentId: ROOT_ID, name, size });
    const results = await reserveUploads({
      userId: "u",
      transport: "direct",
      files: [file("a", 60 * mb), file("b", 60 * mb), file("c", 40 * mb), file("d", -1)],
    });
    assert.deepEqual(results.map((item) => item.ok), [true, false, true, false]);
    assert.equal((await getStorageStatus(true)).reservedBytes, 100 * mb);
    const release = results.flatMap((item) => (item.ok && item.id ? [{ id: item.id }] : []));
    assert.deepEqual(await finishUploadReservations(release, "남"), [false, false]);
    assert.deepEqual(await finishUploadReservations(release, "u"), [true, true]);
    assert.equal((await getStorageStatus(true)).reservedBytes, 0);

    // 동시에 여러 묶음이 와도 합계가 한도를 넘지 않는다.
    const rounds = await Promise.allSettled(
      ["x", "y", "z"].map((name) =>
        reserveUploads({ userId: "u", transport: "direct", files: [file(name, 60 * mb)] }),
      ),
    );
    assert.equal(
      rounds.filter((item) => item.status === "fulfilled" && item.value[0].ok).length,
      1,
    );
    assert.equal((await getStorageStatus(true)).reservedBytes, 60 * mb);

    const entry = await getAdapter().upload(ROOT_ID, "one.txt", "text/plain", new Blob(["one"]).stream());
    const pair = await reserveUploads({
      userId: "u", transport: "direct", files: [file("one.txt", 3), file("one.txt", 3)],
    });
    const finished = await finishUploadReservations(
      pair.map((item) => ({ id: item.ok ? item.id! : "", entry })), "u", { unclaimedOnly: true },
    );
    assert.equal(finished[0], true);
    assert.ok(finished[1] instanceof StorageError);
  } finally {
    if (previousDriver === undefined) delete process.env.STORAGE_DRIVER;
    else process.env.STORAGE_DRIVER = previousDriver;
    if (previousRoot === undefined) delete process.env.LOCAL_STORAGE_ROOT;
    else process.env.LOCAL_STORAGE_ROOT = previousRoot;
    await rm(root, { recursive: true, force: true });
  }
});

test("업로드 목록은 전체 진행률을 바이트로 세고, 많으면 움직이는 것부터 보인다 (#42)", () => {
  const item = (id: string, size: number, status: UploadItem["status"]): UploadItem => ({
    id, file: new File(["x".repeat(size)], id), parentId: ROOT_ID, status, error: null,
  });
  const items = [item("a", 50, "done"), item("b", 50, "uploading"), item("c", 900, "failed")];
  assert.deepEqual(uploadSummary(items, () => 25), { total: 3, done: 1, failed: 1, active: 1, percent: 75 });
  assert.equal(uploadSummary([item("z", 0, "done")], () => 0).percent, 100);
  assert.deepEqual(visibleUploads(items, 2).shown.map(({ id }) => id), ["b", "c"]);
  assert.equal(visibleUploads(items, 2).hidden, 1);
});

test("썸네일은 사진·영상·PDF만 청하고, 방금 올린 파일만 몇 번 더 기다린다 (#41)", () => {
  const kind = (name: string, mimeType: string | null = null, isFolder = false) =>
    thumbnailKind({ name, mimeType, isFolder });
  assert.equal(kind("a.webp"), "image");
  assert.equal(kind("a.gif", "image/gif"), "image");
  assert.equal(kind("a.mp4", "video/mp4"), "video");
  assert.equal(kind("a.pdf"), "pdf");
  for (const name of ["a.docx", "a.txt", "a.zip", "a.svg"]) assert.equal(kind(name), null);
  assert.equal(kind("a.png", null, true), null);

  const now = Date.parse("2026-12-27T00:00:00Z");
  assert.equal(thumbnailRetryDelay("2026-12-26T23:59:00Z", 0, now), 4_000);
  assert.equal(thumbnailRetryDelay("2026-12-26T23:59:00Z", 4, now), null);
  assert.equal(thumbnailRetryDelay("2026-12-01T00:00:00Z", 0, now), null);
  assert.equal(thumbnailRetryDelay(null, 0, now), null);
});
