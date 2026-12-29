import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

// Next는 화면 하나를 그리는 동안 같은 GET을 한 번만 보내고 답을 다시 쓴다(signal을 넘기면 뺀다 —
// next/dist/server/lib/dedupe-fetch.js). 그래도 명단의 새 버전에 옛 본문이 붙으면 안 된다(#50).
test("화면을 그리는 사이 차단된 사람은 그 뒤에도 차단으로 읽힌다", async (t) => {
  Object.assign(process.env, {
    STORAGE_DRIVER: "drive",
    GOOGLE_CLIENT_ID: randomUUID(),
    GOOGLE_CLIENT_SECRET: randomUUID(),
    GOOGLE_REFRESH_TOKEN: randomUUID(),
    DRIVE_ROOT_FOLDER_ID: "root-1",
    DRIVE_STATE_FOLDER_ID: "state-1",
  });
  let etag = '"1"';
  let status = "approved";
  let rendering = true;
  const drive = (url: string) => {
    if (url.includes("oauth2")) {
      return Response.json({ access_token: randomUUID(), expires_in: 3600 });
    }
    if (url.includes("/files/state-1?")) {
      return Response.json({
        id: "state-1",
        name: ".sharedesk",
        mimeType: "application/vnd.google-apps.folder",
        parents: ["root-1"],
        trashed: false,
      });
    }
    if (url.includes("/drive/v2/files?")) {
      return Response.json({ items: [{ id: "users-1", etag }] });
    }
    if (url.includes("?fields=etag")) return Response.json({ etag });
    return Response.json({
      version: 2,
      rev: 1,
      invitations: [],
      users: [{ id: "u", email: "u@example.com", name: "u", status }],
    });
  };
  const memo = new Map<string, Response>();
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit = {}) => {
    if (!rendering || init.signal || (init.method ?? "GET") !== "GET") return drive(url);
    if (!memo.has(url)) memo.set(url, drive(url));
    return memo.get(url)!.clone();
  });

  const { findUserById } = await import("../src/lib/users");
  assert.equal((await findUserById("u"))?.status, "approved");
  etag = '"2"';
  status = "blocked";
  assert.equal((await findUserById("u", { fresh: true }))?.status, "blocked");
  rendering = false;
  assert.equal((await findUserById("u", { fresh: true }))?.status, "blocked");
});
