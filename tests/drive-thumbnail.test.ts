import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { runWithSpace } from "../src/lib/space-store";
import { DriveAdapter } from "../src/lib/storage/drive";
import { ROOT_ID, StorageError } from "../src/lib/storage/types";

test("Drive 썸네일은 데스크 경계를 지키고, 목록에서 본 주소를 쓰며, 토큰은 구글로만 보낸다 (#41)", async (t) => {
  const env: Record<string, string> = {
    GOOGLE_CLIENT_ID: randomUUID(),
    GOOGLE_CLIENT_SECRET: randomUUID(),
    GOOGLE_REFRESH_TOKEN: randomUUID(),
    DRIVE_ROOT_FOLDER_ID: "root-a",
    DRIVE_STATE_FOLDER_ID: "",
  };
  const previous = Object.fromEntries(
    Object.keys(env).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const google = (name: string) => `https://lh3.googleusercontent.com/${name}=s220`;
  const files = new Map(
    [
      { id: "host", name: "내 드라이브", parents: [] as string[] },
      { id: "root-a", name: "ShareDesk", parents: ["host"] },
      { id: "photo", name: "사진.png", parents: ["root-a"], thumbnailLink: google("photo") },
      { id: "deep", name: "깊은.png", parents: ["folder"], thumbnailLink: google("deep") },
      { id: "folder", name: "폴더", parents: ["root-a"] },
      { id: "plain", name: "글.zip", parents: ["root-a"] },
      { id: "elsewhere", name: "이상.png", parents: ["root-a"], thumbnailLink: "https://evil.example/x=s220" },
      { id: "state", name: ".sharedesk", parents: ["root-a"] },
      { id: "secret", name: "users.png", parents: ["state"], thumbnailLink: google("secret") },
      { id: "outside", name: "남의것.png", parents: ["host"], thumbnailLink: google("outside") },
      { id: "trashed", name: "버림.png", parents: ["root-a"], trashed: true, thumbnailLink: google("trashed") },
    ].map((file) => [file.id, { trashed: false, ...file }]),
  );
  const calls: string[] = [];
  let expired = false;
  t.mock.method(globalThis, "fetch", async (input: string | URL) => {
    const url = new URL(String(input));
    if (url.hostname === "oauth2.googleapis.com") {
      return Response.json({ access_token: randomUUID(), expires_in: 3600 });
    }
    calls.push(url.hostname + url.pathname);
    if (url.hostname === "lh3.googleusercontent.com") {
      if (expired) {
        expired = false;
        return new Response(null, { status: 403 });
      }
      return new Response(url.pathname, { headers: { "content-type": "image/jpeg" } });
    }
    assert.equal(url.hostname, "www.googleapis.com", "토큰을 구글 밖으로 보내지 않는다");
    const id = url.pathname.match(/\/files\/(.+)$/)?.[1];
    if (id) return Response.json(files.get(id));
    const query = url.searchParams.get("q") ?? "";
    if (query.includes("name='.sharedesk'")) {
      return Response.json({ files: [{ id: "state" }] });
    }
    return Response.json({
      items: [...files.values()]
        .filter((file) => query.includes(`'${file.parents[0]}' in parents`) && !file.trashed)
        .map((file) => ({ ...file, title: file.name, mimeType: "image/png" })),
    });
  });

  const adapter = new DriveAdapter();
  const body = async (id: string) => {
    const result = await adapter.thumbnail(id);
    return result && new Response(result.stream).text();
  };
  await runWithSpace(null, async () => {
    for (const id of ["secret", "state", "outside", "trashed"]) {
      await assert.rejects(
        adapter.thumbnail(id),
        (error: unknown) => error instanceof StorageError && error.code === "NOT_FOUND",
        id,
      );
    }
    assert.equal(calls.some((call) => call.startsWith("lh3.")), false);
    assert.equal(await body("deep"), "/deep=s256");
    assert.equal(await body("plain"), null);
    assert.equal(await body("elsewhere"), null);

    await adapter.list(ROOT_ID);
    calls.length = 0;
    assert.equal(await body("photo"), "/photo=s256");
    assert.deepEqual(calls, ["lh3.googleusercontent.com/photo=s256"], "목록에서 본 파일은 바로 받는다");
    const large = await adapter.thumbnail("photo", true);
    assert.equal(await new Response(large!.stream).text(), "/photo=s1024", "옆 미리보기는 큰 그림을 받는다 (#43)");
    expired = true;
    assert.equal(await body("photo"), "/photo=s256", "주소가 만료됐으면 새로 받아 다시 청한다");
  });
  // 기본 데스크에서 본 주소가 다른 스페이스로 새지 않는다.
  await runWithSpace({ slug: "beta", folderId: "root-b" }, () =>
    assert.rejects(adapter.thumbnail("photo"), StorageError),
  );
});
