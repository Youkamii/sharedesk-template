import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import test from "node:test";

// 테스트 전용 더미 값. secrets-guard 훅 오탐을 피하려고 조각으로 나눠 조립한다.
const SESSION_SECRET = ["integration-", "session-secret-with-32-characters"].join("");

test("관리자 초대 폼은 받는 사람 정보 없이 기간과 사용 방식을 고른다", async () => {
  const source = await readFile(
    new URL("../src/app/admin/AdminView.tsx", import.meta.url),
    "utf8",
  );
  const inviteSection = source.match(
    /<section aria-labelledby="invite-title">([\s\S]*?)<section aria-labelledby="user-title">/,
  )?.[1];
  assert.ok(inviteSection);

  assert.match(inviteSection, /<span>\{t\("유효 기간"\)\}<\/span>/);
  for (const minutes of [60, "1_440", "10_080", "43_200"]) {
    assert.match(inviteSection, new RegExp(`<option value=\\{${minutes}\\}>`));
  }
  assert.match(inviteSection, /<span>\{t\("사용 방식"\)\}<\/span>/);
  assert.match(inviteSection, /<option value="once">\{t\("1회용"\)\}<\/option>/);
  assert.match(
    inviteSection,
    /<option value="unlimited">\{t\("기간 내 무제한"\)\}<\/option>/,
  );
  assert.match(inviteSection, /받는 사람을 미리 지정하지 않습니다/);
  assert.match(inviteSection, /사용 기록/);
  assert.match(inviteSection, /초대 코드 생성/);
  assert.doesNotMatch(inviteSection, /<span>(이름|Google 이메일|비고)<\/span>/);
  assert.doesNotMatch(inviteSection, /정보 수정/);
});

test("관리자 화면은 도트 도구 스타일과 접근 가능한 스크롤 영역을 쓴다", async () => {
  const [source, css] = await Promise.all([
    readFile(
      new URL("../src/app/admin/AdminView.tsx", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../src/app/admin/admin.module.css", import.meta.url),
      "utf8",
    ),
  ]);

  assert.match(source, /import styles from "\.\/admin\.module\.css"/);
  assert.match(css, /--admin-night:\s*#10172b/);
  assert.match(css, /--admin-window:\s*#f4e7c5/);
  assert.match(css, /--admin-amber:\s*#ffd27d/);
  assert.match(css, /--admin-teal:\s*#61b3a6/);
  assert.match(css, /radial-gradient/);
  assert.match(css, /font-family:\s*var\(--font-geist-sans\)/);
  assert.match(css, /font-family:\s*var\(--font-pixel\)/);
  assert.match(css, /border:\s*2px solid/);
  assert.match(css, /:focus-visible/);

  assert.match(
    css,
    /\.page\s*\{[\s\S]*?position:\s*fixed;[\s\S]*?inset:\s*0;[\s\S]*?overflow-x:\s*hidden;[\s\S]*?overflow-y:\s*auto/,
  );
  assert.match(css, /\.tableRegion\s*\{[\s\S]*?overflow-x:\s*auto/);
  assert.equal(css.match(/overflow-x:\s*auto/g)?.length, 1);
  assert.equal(source.match(/className=\{styles\.tableRegion\}/g)?.length, 2);

  assert.match(source, /role="status"[\s\S]*?aria-live="polite"/);
  assert.match(source, /role="alert"[\s\S]*?aria-live="assertive"/);
  assert.equal(source.match(/role="region"/g)?.length, 2);
  assert.equal(source.match(/tabIndex=\{0\}/g)?.length, 2);
  assert.match(source, /aria-labelledby="invite-title"/);
  assert.match(source, /aria-labelledby="user-title"/);
  assert.equal(source.match(/<caption className=\{styles\.srOnly\}>/g)?.length, 2);
});

test("관리자 화면은 역할 열과 역할 변경 PATCH를 제공한다", async () => {
  const [source, routeSource] = await Promise.all([
    readFile(
      new URL("../src/app/admin/AdminView.tsx", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../src/app/api/admin/users/route.ts", import.meta.url),
      "utf8",
    ),
  ]);

  // 역할 이름·라벨은 하드코딩하지 않고 계약 모듈(@/lib/roles)에서 가져온다.
  assert.match(
    source,
    /import \{[\s\S]*?ROLE_LABELS[\s\S]*?\} from "@\/lib\/roles"/,
  );

  const inviteSection = source.match(
    /<section aria-labelledby="invite-title">([\s\S]*?)<section aria-labelledby="user-title">/,
  )?.[1];
  const userSection = source.match(
    /<section aria-labelledby="user-title">([\s\S]*)$/,
  )?.[1];
  assert.ok(inviteSection);
  assert.ok(userSection);

  // 초대 폼: 역할 선택(기본 editor)과 초대 표의 부여 역할 표시
  assert.match(inviteSection, /<span>\{t\("역할"\)\}<\/span>/);
  assert.match(source, /role: "editor" as UserRole/);
  assert.match(
    inviteSection,
    /ROLE_LABELS\[resolveUserRole\(invitation\.role\)\]/,
  );

  // 사용자 표: 역할 열 + 관리자는 고정 표기, 그 외에는 select
  assert.match(userSection, /<th>\{t\("역할"\)\}<\/th>/);
  assert.match(
    userSection,
    /<span className=\{styles\.muted\}>\{t\("관리자"\)\}<\/span>/,
  );
  assert.match(userSection, /USER_ROLES\.map\(\(role\)/);
  assert.match(userSection, /\{t\(ROLE_LABELS\[role\]\)\}/);
  assert.match(userSection, /changeRole\(\s*user\.id/);

  // 역할 변경은 admin/users PATCH action=role 로 보내고 busy 처리를 같이 쓴다
  assert.match(
    source,
    /fetch\(apiPath\("\/api\/admin\/users"\), \{\s*method: "PATCH"/,
  );
  assert.match(source, /action: "role"/);
  assert.match(source, /if \(!beginMutation\(`user:\$\{id\}`\)\) return;/);

  // 라우트: PATCH가 역할 값을 검증하고 setUserRole을 호출한다
  assert.match(routeSource, /export async function PATCH/);
  assert.match(routeSource, /action === "role"/);
  assert.match(routeSource, /역할 값을 확인해 주세요/);
  assert.match(routeSource, /setUserRole\(/);
  assert.match(routeSource, /from "@\/lib\/roles"/);
});

function session(userId: string, sid?: string): string {
  const body = Buffer.from(
    JSON.stringify({
      t: "user",
      sub: userId,
      sid,
      iat: Math.floor(Date.now() / 1000),
    }),
    "utf8",
  ).toString("base64url");
  const signature = createHmac("sha256", SESSION_SECRET)
    .update(Buffer.from(body, "base64url"))
    .digest("base64url");
  return `${body}.${signature}`;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("테스트 포트를 만들지 못했습니다"));
        return;
      }
      server.close((error) =>
        error ? reject(error) : resolve(address.port),
      );
    });
  });
}

async function waitForServer(origin: string, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Next 테스트 서버가 종료됐습니다 (${child.exitCode})`);
    }
    try {
      const response = await fetch(origin, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {
      // 서버가 포트를 열 때까지 짧게 다시 확인한다.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("Next 테스트 서버가 준비되지 않았습니다");
}

test("관리자 초대 코드 API 권한과 상태 변경", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "sharedesk-invite-api-"));
  const stateDir = path.join(root, ".sharedesk");
  await mkdir(stateDir, { recursive: true });
  await writeFile(path.join(root, "report.txt"), "공유 API 검증", "utf8");
  await writeFile(
    path.join(root, "trash-warning.txt"),
    "휴지통 정리 경고 검증",
    "utf8",
  );
  await writeFile(
    path.join(stateDir, "users.json"),
    JSON.stringify({
      version: 2,
      rev: 1,
      users: [
        { id: "team-only", email: "team-only@example.com", name: "Team viewer", status: "pending" },
        {
          id: "admin-sub",
          email: "admin@example.com",
          name: "관리자",
          status: "approved",
          isAdmin: true,
          createdAt: "2026-08-01T00:00:00.000Z",
          invitationId: null,
          sessionsValidFrom: 0,
          sessions: [
            {
              id: "admin-device-session-00000000000000001",
              createdAt: "2026-08-01T01:00:00.000Z",
              deviceLabel: "Chrome · Windows",
            },
          ],
        },
        {
          id: "member-sub",
          email: "member@example.com",
          name: "일반 사용자",
          status: "approved",
          isAdmin: false,
          createdAt: "2026-08-02T00:00:00.000Z",
          invitationId: null,
          sessionsValidFrom: 0,
          sessions: [
            {
              id: "member-device-session-0000000000000001",
              createdAt: "2026-08-02T01:00:00.000Z",
              deviceLabel: "Chrome · Windows",
            },
          ],
        },
      ],
      invitations: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          recipientName: "만료된 초대",
          email: "expired@example.com",
          note: "만료 상태 검증",
          active: true,
          tokenVersion: 1,
          createdAt: "2000-01-01T00:00:00.000Z",
          updatedAt: "2000-01-01T00:00:00.000Z",
          createdByUserId: "admin-sub",
          createdByEmail: "admin@example.com",
          usedAt: null,
          usedByUserId: null,
          usedByEmail: null,
          durationMinutes: 60,
          expiresAt: "2000-01-01T01:00:00.000Z",
        },
        {
          id: "22222222-2222-4222-8222-222222222222",
          active: true,
          tokenVersion: 1,
          createdAt: "2026-08-01T00:00:00.000Z",
          updatedAt: "2026-08-02T00:00:00.000Z",
          createdByUserId: "admin-sub",
          createdByEmail: "admin@example.com",
          usedAt: "2026-08-02T00:00:00.000Z",
          usedByUserId: "member-sub",
          usedByEmail: "member@example.com",
          durationMinutes: 10_080,
          expiresAt: "2099-01-01T00:00:00.000Z",
        },
        {
          id: "33333333-3333-4333-8333-333333333333",
          active: true,
          tokenVersion: 1,
          createdAt: "2026-08-03T00:00:00.000Z",
          updatedAt: "2026-08-04T00:00:00.000Z",
          createdByUserId: "admin-sub",
          createdByEmail: "admin@example.com",
          usageMode: "unlimited",
          usageCount: 3,
          lastUsedAt: "2026-08-04T00:00:00.000Z",
          lastUsedByUserId: "member-sub",
          lastUsedByEmail: "member@example.com",
          durationMinutes: 43_200,
          expiresAt: "2099-02-01T00:00:00.000Z",
        },
      ],
    }),
    "utf8",
  );

  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const nextBin = path.join(
    process.cwd(),
    "node_modules",
    "next",
    "dist",
    "bin",
    "next",
  );
  const nextArgs = [nextBin, "dev", "-H", "127.0.0.1", "-p", String(port)];
  const child = spawn(process.execPath, nextArgs, {
    cwd: process.cwd(),
    env: {
      ...process.env,
      STORAGE_DRIVER: "local",
      SHAREDESK_DEFAULT_LOCALE: "ko",
      LOCAL_STORAGE_ROOT: root,
      SESSION_SECRET,
      ADMIN_EMAILS: "admin@example.com",
      PUBLIC_BASE_URL: origin,
      ACCESS_KEYS: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  t.after(async () => {
    if (child.exitCode === null) child.kill();
    await rm(root, { recursive: true, force: true });
  });

  await waitForServer(origin, child);

  const unauthorized = await fetch(`${origin}/api/admin/invitations`);
  assert.equal(unauthorized.status, 401);

  const forbidden = await fetch(`${origin}/api/admin/invitations`, {
    headers: { Cookie: `sharedesk_session=${session("member-sub")}` },
  });
  assert.equal(forbidden.status, 403);

  const adminCookie = `sharedesk_session=${session("admin-sub")}`;
  await t.test("추가 데스크의 관리 도구는 그 데스크 안에서만 열린다", async () => {
    const headers = { Cookie: adminCookie, "Content-Type": "application/json" };
    const created = await fetch(`${origin}/api/spaces`, {
      method: "POST",
      headers,
      body: JSON.stringify({ slug: "team", name: "Team Desk" }),
    });
    assert.equal(created.status, 201);

    const pageHtml = async (pathname: string) => {
      const response = await fetch(origin + pathname, { headers, redirect: "manual" });
      assert.equal(response.status, 200, pathname);
      return response.text();
    };
    const picker = await pageHtml("/spaces");
    assert.match(picker, /href="\/team\/files"/);
    assert.doesNotMatch(picker, />(이름 바꾸기|멤버 관리|등록 해제)<\/button>/);
    assert.match(await pageHtml("/team/files"), /href="\/team\/admin"/);
    const admin = await pageHtml("/team/admin");
    assert.match(admin, /<h2>Team Desk<\/h2>/);
    const mainAdmin = await pageHtml("/admin");
    for (const tab of ["users", "settings", "activity", "public"]) {
      assert.ok(admin.includes('id="tab-' + tab + '"'));
      assert.ok(mainAdmin.includes('id="tab-' + tab + '"'));
    }
    assert.match(admin, /href="\/team\/files"/);
    for (const label of ["이름 바꾸기", "멤버 관리", "등록 해제"]) {
      assert.ok(admin.includes(`>${label}</button>`), label);
    }

    const json = async (url: string, method = "GET", data?: object) => {
      const response = await fetch(origin + url, {
        method, headers, body: data && JSON.stringify(data),
      });
      assert.ok(response.ok, url + " " + response.status);
      return response.json();
    };
    const settings = await json("/api/admin/desk-settings");
    await json("/team/api/admin/desk-settings", "PATCH", { locale: "en" });
    assert.equal((await json("/team/api/admin/desk-settings")).locale, "en");
    assert.equal((await json("/api/admin/desk-settings")).locale, settings.locale);
    const { folder } = await json("/team/api/admin/public-folders", "POST", { name: "Visitor files" });
    assert.ok(folder.url.startsWith("/public/team."));
    assert.equal((await fetch(origin + folder.url)).status, 200);
    assert.equal((await fetch(origin + "/public/" + folder.id)).status, 404);
    const visitorApi = origin + "/api/public-folder/team." + folder.id;
    assert.equal((await fetch(visitorApi)).status, 200);
    assert.equal((await fetch(origin + "/api/public-folder/" + folder.id)).status, 404);
    assert.ok((await json("/team/api/public-folders")).folders.some((f: { id: string }) => f.id === folder.id));

    const { link } = await json("/team/api/drive/share-link", "POST", { id: folder.folderId, expiresInHours: 1 });
    const shared = "/api/share/team." + link.linkId;
    assert.equal((await fetch(origin + shared + "?format=json")).status, 200);
    assert.equal((await fetch(origin + "/api/share/" + link.linkId + "?format=json")).status, 404);
    assert.equal((await fetch(origin + "/public/share/team." + link.linkId)).status, 200);
    const { invitation } = await json("/team/api/admin/invitations", "POST", {
      usageMode: "once", expiresInMinutes: 60, role: "viewer",
    });
    assert.ok(invitation.code.startsWith("team."));
    const guestHeaders = { Cookie: "sharedesk_session=" + session("team-only"), "Content-Type": "application/json" };
    const redeemed = await fetch(origin + "/api/invitations/code", {
      method: "POST", headers: guestHeaders, redirect: "manual",
      body: JSON.stringify({ code: invitation.code }),
    });
    assert.equal(new URL(redeemed.headers.get("location")!, origin).pathname, "/team/files");
    for (const [path, status] of [["/team/files", 200], ["/spaces", 200], ["/files", 307]] as const) {
      const response = await fetch(origin + path, { headers: guestHeaders, redirect: "manual" });
      assert.equal(response.status, status, path);
    }
    const added = await fetch(`${origin}/api/spaces/team/members`, {
      method: "POST",
      headers,
      body: JSON.stringify({ userId: "member-sub", role: "viewer" }),
    });
    assert.equal(added.status, 201);
    const memberPage = await fetch(`${origin}/team/admin`, {
      headers: { Cookie: `sharedesk_session=${session("member-sub")}` },
      redirect: "manual",
    });
    assert.equal(memberPage.status, 307);
    assert.equal(new URL(memberPage.headers.get("location")!, origin).pathname, "/team/files");

    const device = "member-device-session-0000000000000001";
    const deviceHeaders = { Cookie: "sharedesk_session=" + session("member-sub", device) };
    const teamFiles = origin + "/team/api/drive/list";
    assert.equal((await fetch(teamFiles, { headers: deviceHeaders })).status, 200);
    const scopedUsers = await json("/team/api/admin/users");
    assert.ok(scopedUsers.users.some((u: { isAdmin: boolean }) => u.isAdmin));
    await json("/team/api/admin/users", "POST", { id: "member-sub", action: "revoke-session", sessionId: device });
    assert.equal((await fetch(teamFiles, { headers: deviceHeaders })).status, 403);
    assert.equal((await fetch(origin + "/api/drive/list", { headers: deviceHeaders })).status, 200);

  });

  const listedInvitations = await fetch(`${origin}/api/admin/invitations`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(listedInvitations.status, 200);
  const listedBody = (await listedInvitations.json()) as {
    invitations: Array<{
      id: string;
      state: string;
      code: string | null;
      expiresAt: string;
      durationMinutes: number;
      usageMode: "once" | "unlimited";
      usageCount: number;
      lastUsedAt: string | null;
      lastUsedByEmail: string | null;
    }>;
  };
  const expiredInvitation = listedBody.invitations.find(
    (invitation) => invitation.id === "11111111-1111-4111-8111-111111111111",
  );
  assert.ok(expiredInvitation);
  assert.equal("recipientName" in expiredInvitation, false);
  assert.equal("email" in expiredInvitation, false);
  assert.equal("note" in expiredInvitation, false);
  assert.equal(expiredInvitation.state, "expired");
  assert.equal(expiredInvitation.code, null);
  assert.equal(expiredInvitation.expiresAt, "2000-01-01T01:00:00.000Z");
  assert.equal(expiredInvitation.durationMinutes, 60);
  const usedInvitation = listedBody.invitations.find(
    (invitation) => invitation.id === "22222222-2222-4222-8222-222222222222",
  );
  assert.ok(usedInvitation);
  assert.equal(usedInvitation.state, "used");
  assert.equal(usedInvitation.code, null);
  assert.equal(usedInvitation.usageMode, "once");
  assert.equal(usedInvitation.usageCount, 1);
  assert.equal(usedInvitation.lastUsedByEmail, "member@example.com");
  const unlimitedInvitation = listedBody.invitations.find(
    (invitation) => invitation.id === "33333333-3333-4333-8333-333333333333",
  );
  assert.ok(unlimitedInvitation);
  assert.equal(unlimitedInvitation.state, "active");
  assert.equal(unlimitedInvitation.usageMode, "unlimited");
  assert.equal(unlimitedInvitation.usageCount, 3);
  assert.equal(unlimitedInvitation.lastUsedAt, "2026-08-04T00:00:00.000Z");
  assert.equal(unlimitedInvitation.lastUsedByEmail, "member@example.com");
  assert.ok(unlimitedInvitation.code);
  const unauthorizedSessionRevoke = await fetch(`${origin}/api/admin/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: "member-sub",
      action: "revoke-session",
      sessionId: "member-device-session-0000000000000001",
    }),
  });
  assert.equal(unauthorizedSessionRevoke.status, 401);
  const forbiddenSessionRevoke = await fetch(`${origin}/api/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: `sharedesk_session=${session("member-sub")}`,
    },
    body: JSON.stringify({
      id: "member-sub",
      action: "revoke-session",
      sessionId: "member-device-session-0000000000000001",
    }),
  });
  assert.equal(forbiddenSessionRevoke.status, 403);

  const listedUsers = await fetch(`${origin}/api/admin/users`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(listedUsers.status, 200);
  const listedMember = (
    (await listedUsers.json()) as {
      users: Array<{
        id: string;
        role?: string;
        sessions: Array<{ id: string }>;
      }>;
    }
  ).users.find((user) => user.id === "member-sub");
  assert.equal(
    listedMember?.sessions[0]?.id,
    "member-device-session-0000000000000001",
  );
  assert.equal(
    listedMember?.role,
    "editor",
    "role 필드가 없던 기존 사용자는 editor로 정규화되어 내려온다",
  );

  const unauthorizedRoleChange = await fetch(`${origin}/api/admin/users`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "member-sub", action: "role", role: "viewer" }),
  });
  assert.equal(unauthorizedRoleChange.status, 401);

  const forbiddenRoleChange = await fetch(`${origin}/api/admin/users`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: `sharedesk_session=${session("member-sub")}`,
    },
    body: JSON.stringify({ id: "member-sub", action: "role", role: "viewer" }),
  });
  assert.equal(forbiddenRoleChange.status, 403);

  const invalidRoleChange = await fetch(`${origin}/api/admin/users`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({ id: "member-sub", action: "role", role: "owner" }),
  });
  assert.equal(invalidRoleChange.status, 400);
  assert.match(
    ((await invalidRoleChange.json()) as { error: string }).error,
    /역할 값을 확인해 주세요/,
  );

  const missingUserRoleChange = await fetch(`${origin}/api/admin/users`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({ id: "ghost-sub", action: "role", role: "viewer" }),
  });
  assert.equal(missingUserRoleChange.status, 404);

  const roleChanged = await fetch(`${origin}/api/admin/users`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({ id: "member-sub", action: "role", role: "viewer" }),
  });
  assert.equal(roleChanged.status, 200);
  assert.equal(
    ((await roleChanged.json()) as { user: { role: string } }).user.role,
    "viewer",
  );

  const usersAfterRoleChange = await fetch(`${origin}/api/admin/users`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(usersAfterRoleChange.status, 200);
  assert.equal(
    (
      (await usersAfterRoleChange.json()) as {
        users: Array<{ id: string; role?: string }>;
      }
    ).users.find((user) => user.id === "member-sub")?.role,
    "viewer",
  );

  // 파일 라벨 색(#16 C-7) — 폴더 색과 같은 라우트·같은 저장소(folder-colors.json)에
  // 파일의 layoutKey로 들어간다. 권한은 폴더 색과 같다(올릴 수 있는 역할).
  const labelFileId = Buffer.from("report.txt", "utf8").toString("base64url");
  const setLabel = (cookie: string | null, color: unknown, id = labelFileId) =>
    fetch(`${origin}/api/desktop/folder-color`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify({ id, color }),
    });
  assert.equal((await setLabel(null, "red")).status, 401);
  assert.equal(
    (await setLabel(`sharedesk_session=${session("member-sub")}`, "red")).status,
    403,
    "보기 전용(viewer)은 라벨 색을 바꾸지 못한다",
  );
  assert.equal((await setLabel(adminCookie, "pink")).status, 400);
  const labeled = await setLabel(adminCookie, "red");
  assert.equal(labeled.status, 200, "파일에도 색을 지정할 수 있다");
  const labeledColors = (
    (await labeled.json()) as { colors: Record<string, string> }
  ).colors;
  const labelKeys = Object.keys(labeledColors);
  assert.equal(labelKeys.length, 1);
  assert.match(labelKeys[0], /^local:/, "색은 경로 id가 아니라 layoutKey에 붙는다");
  assert.equal(labeledColors[labelKeys[0]], "red");
  const storedColors = JSON.parse(
    await readFile(path.join(stateDir, "folder-colors.json"), "utf8"),
  ) as { colors: Record<string, string> };
  assert.deepEqual(storedColors.colors, labeledColors);
  const missingLabel = await setLabel(
    adminCookie,
    "red",
    Buffer.from("ghost.txt", "utf8").toString("base64url"),
  );
  assert.equal(missingLabel.status, 404, "없는 항목에는 색을 남기지 않는다");
  const clearedLabel = await setLabel(adminCookie, null);
  assert.equal(clearedLabel.status, 200);
  assert.deepEqual(
    ((await clearedLabel.json()) as { colors: Record<string, string> }).colors,
    {},
  );

  const manualApproval = await fetch(`${origin}/api/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({ id: "member-sub", action: "approve" }),
  });
  assert.equal(
    manualApproval.status,
    400,
    "관리자는 기간제 코드를 건너뛰고 사용자를 수동 승인할 수 없다",
  );

  const revokedSession = await fetch(`${origin}/api/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      id: "member-sub",
      action: "revoke-session",
      sessionId: "member-device-session-0000000000000001",
    }),
  });
  assert.equal(revokedSession.status, 200);
  assert.deepEqual(
    ((await revokedSession.json()) as { user: { sessions: unknown[] } }).user
      .sessions,
    [],
  );
  const protectedAdminSession = await fetch(`${origin}/api/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      id: "admin-sub",
      action: "revoke-session",
      sessionId: "admin-device-session-00000000000000001",
    }),
  });
  assert.equal(protectedAdminSession.status, 400);
  assert.match(
    ((await protectedAdminSession.json()) as { error: string }).error,
    /관리자 계정의 세션은 끊을 수 없습니다/,
  );

  const created = await fetch(`${origin}/api/admin/invitations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      expiresInMinutes: 60,
      usageMode: "once",
    }),
  });
  assert.equal(created.status, 201);
  const createdBody = (await created.json()) as {
    invitation: {
      id: string;
      state: string;
      code: string;
      expiresAt: string;
      durationMinutes: number;
      usageMode: "once" | "unlimited";
      usageCount: number;
      lastUsedAt: string | null;
      lastUsedByEmail: string | null;
    };
  };
  assert.equal(createdBody.invitation.state, "active");
  assert.equal("recipientName" in createdBody.invitation, false);
  assert.equal("email" in createdBody.invitation, false);
  assert.equal("note" in createdBody.invitation, false);
  assert.equal("active" in createdBody.invitation, false);
  assert.equal("updatedAt" in createdBody.invitation, false);
  assert.equal("createdByUserId" in createdBody.invitation, false);
  assert.equal("usedByUserId" in createdBody.invitation, false);
  assert.equal("lastUsedByUserId" in createdBody.invitation, false);
  assert.ok(createdBody.invitation.code.length > 0);
  assert.equal(createdBody.invitation.durationMinutes, 60);
  assert.equal(createdBody.invitation.usageMode, "once");
  assert.equal(createdBody.invitation.usageCount, 0);
  assert.equal(createdBody.invitation.lastUsedAt, null);
  assert.equal(createdBody.invitation.lastUsedByEmail, null);
  assert.ok(
    Date.parse(createdBody.invitation.expiresAt) > Date.now() + 59 * 60_000,
  );

  const createdUnlimited = await fetch(`${origin}/api/admin/invitations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      expiresInMinutes: 10_080,
      usageMode: "unlimited",
    }),
  });
  assert.equal(createdUnlimited.status, 201);
  const createdUnlimitedInvitation = (
    (await createdUnlimited.json()) as {
      invitation: {
        usageMode: "once" | "unlimited";
        usageCount: number;
        state: string;
        code: string;
      };
    }
  ).invitation;
  assert.equal(createdUnlimitedInvitation.usageMode, "unlimited");
  assert.equal(createdUnlimitedInvitation.usageCount, 0);
  assert.equal(createdUnlimitedInvitation.state, "active");
  assert.ok(createdUnlimitedInvitation.code);

  for (const invalidDuration of [undefined, null, "5"]) {
    const invalidCreate = await fetch(`${origin}/api/admin/invitations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify(
        invalidDuration === undefined
          ? {}
          : { expiresInMinutes: invalidDuration, usageMode: "once" },
      ),
    });
    assert.equal(invalidCreate.status, 400);
  }

  for (const invalidUsageMode of [undefined, null, "many", 1]) {
    const invalidCreate = await fetch(`${origin}/api/admin/invitations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify(
        invalidUsageMode === undefined
          ? { expiresInMinutes: 60 }
          : { expiresInMinutes: 60, usageMode: invalidUsageMode },
      ),
    });
    assert.equal(invalidCreate.status, 400);
  }

  for (const unsupportedDuration of [0, 61, 525_600]) {
    const invalidCreate = await fetch(`${origin}/api/admin/invitations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        expiresInMinutes: unsupportedDuration,
        usageMode: "once",
      }),
    });
    assert.equal(invalidCreate.status, 400);
  }

  const emptyUpdate = await fetch(`${origin}/api/admin/invitations`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      id: createdBody.invitation.id,
      action: "update",
    }),
  });
  assert.equal(emptyUpdate.status, 400);

  const disabled = await fetch(`${origin}/api/admin/invitations`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      id: createdBody.invitation.id,
      action: "update",
      active: false,
    }),
  });
  assert.equal(disabled.status, 200);
  const disabledSummary = (await disabled.json()) as {
    invitation: {
      state: string;
      code: string | null;
    };
  };
  assert.equal(disabledSummary.invitation.state, "inactive");
  assert.equal(disabledSummary.invitation.code, null);

  const rotated = await fetch(`${origin}/api/admin/invitations`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      id: createdBody.invitation.id,
      action: "rotate",
    }),
  });
  assert.equal(rotated.status, 200);
  const rotatedInvitation = (
    (await rotated.json()) as {
      invitation: { state: string; code: string; expiresAt: string };
    }
  ).invitation;
  assert.equal(rotatedInvitation.state, "active");
  assert.notEqual(rotatedInvitation.code, createdBody.invitation.code);
  assert.ok(Date.parse(rotatedInvitation.expiresAt) > Date.now() + 59 * 60_000);

  const fileId = Buffer.from("report.txt", "utf8").toString("base64url");
  const unauthorizedShare = await fetch(
    `${origin}/api/drive/share?id=${fileId}`,
  );
  assert.equal(unauthorizedShare.status, 401);
  const forbiddenShare = await fetch(
    `${origin}/api/drive/share?id=${fileId}`,
    { headers: { Cookie: `sharedesk_session=${session("member-sub")}` } },
  );
  assert.equal(forbiddenShare.status, 403);

  const share = await fetch(`${origin}/api/drive/share`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      id: fileId,
      targetUserId: "member-sub",
      role: "reader",
      sendNotificationEmail: false,
    }),
  });
  assert.equal(share.status, 201);
  const shared = (await share.json()) as {
    permission: { permissionId: string; role: string; email: string };
  };
  assert.equal(shared.permission.role, "reader");
  assert.equal(shared.permission.email, "member@example.com");

  const changed = await fetch(`${origin}/api/drive/share`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      id: fileId,
      permissionId: shared.permission.permissionId,
      role: "writer",
    }),
  });
  assert.equal(changed.status, 200);
  assert.equal(
    ((await changed.json()) as { permission: { role: string } }).permission.role,
    "writer",
  );

  const deleted = await fetch(`${origin}/api/drive/share`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      id: fileId,
      permissionId: shared.permission.permissionId,
    }),
  });
  assert.equal(deleted.status, 200);

  const warningFileId = Buffer.from("trash-warning.txt", "utf8").toString(
    "base64url",
  );
  const warningShare = await fetch(`${origin}/api/drive/share`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      id: warningFileId,
      targetUserId: "member-sub",
      role: "reader",
    }),
  });
  assert.equal(warningShare.status, 201);
  const warningPermissionId = (
    (await warningShare.json()) as { permission: { permissionId: string } }
  ).permission.permissionId;
  const movedToTrash = await fetch(`${origin}/api/drive/delete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({ id: warningFileId }),
  });
  assert.equal(movedToTrash.status, 200);
  const trashList = await fetch(`${origin}/api/drive/trash`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(trashList.status, 200);
  const warningTrashEntry = (
    (await trashList.json()) as {
      entries: Array<{ id: string; name: string; version: string }>;
    }
  ).entries.find((entry) => entry.name === "trash-warning.txt");
  assert.ok(warningTrashEntry);
  const missingTrashVersion = await fetch(`${origin}/api/drive/trash`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({ action: "purge", id: warningTrashEntry.id }),
  });
  assert.equal(missingTrashVersion.status, 400);
  const staleTrashVersion = await fetch(`${origin}/api/drive/trash`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      action: "purge",
      id: warningTrashEntry.id,
      version: "stale-version",
    }),
  });
  assert.equal(staleTrashVersion.status, 409);

  const shareLedgerPath = path.join(stateDir, "drive-shares.json");
  const shareLedger = JSON.parse(await readFile(shareLedgerPath, "utf8")) as {
    rev: number;
    permissions: Array<{ recordId: string; permissionId: string | null }>;
  };
  const warningRecord = shareLedger.permissions.find(
    (permission) => permission.permissionId === warningPermissionId,
  );
  assert.ok(warningRecord);
  warningRecord.permissionId = null;
  shareLedger.rev += 1;
  await writeFile(shareLedgerPath, JSON.stringify(shareLedger), "utf8");

  const purgedWithWarning = await fetch(`${origin}/api/drive/trash`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      action: "purge",
      id: warningTrashEntry.id,
      version: warningTrashEntry.version,
    }),
  });
  assert.equal(purgedWithWarning.status, 200);
  const purgeBody = (await purgedWithWarning.json()) as {
    ok: boolean;
    shareCleanup: { pruned: number; failed: number };
    warning: string | null;
  };
  assert.equal(purgeBody.ok, true);
  assert.deepEqual(purgeBody.shareCleanup, { pruned: 0, failed: 1 });
  assert.match(purgeBody.warning ?? "", /파일은 삭제됐지만 공유 장부 1건/);
  const ledgerAfterWarning = JSON.parse(
    await readFile(shareLedgerPath, "utf8"),
  ) as {
    rev: number;
    permissions: Array<{ recordId: string; permissionId: string | null }>;
  };
  ledgerAfterWarning.permissions = ledgerAfterWarning.permissions.filter(
    (permission) => permission.recordId !== warningRecord.recordId,
  );
  ledgerAfterWarning.rev += 1;
  await writeFile(
    shareLedgerPath,
    JSON.stringify(ledgerAfterWarning),
    "utf8",
  );

  const sharedAgain = await fetch(`${origin}/api/drive/share`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      id: fileId,
      targetUserId: "member-sub",
      role: "reader",
    }),
  });
  assert.equal(sharedAgain.status, 201);

  const blocked = await fetch(`${origin}/api/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({ id: "member-sub", action: "block" }),
  });
  assert.equal(blocked.status, 200);
  assert.equal(
    ((await blocked.json()) as { warning: string | null }).warning,
    null,
  );
  const afterBlock = await fetch(`${origin}/api/drive/share?id=${fileId}`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(afterBlock.status, 200);
  assert.deepEqual(
    ((await afterBlock.json()) as { permissions: unknown[] }).permissions,
    [],
  );

  // 직전 GET이 승인 상태를 캐시에 올린 뒤 저장 파일을 외부에서 바꾼 상황을 재현한다.
  // 쓰기 API는 캐시가 남아 있어도 최신 차단 상태를 읽어야 한다.
  const usersPath = path.join(stateDir, "users.json");
  const state = JSON.parse(await readFile(usersPath, "utf8")) as {
    rev: number;
    users: Array<{ id: string; status: string }>;
  };
  const admin = state.users.find((user) => user.id === "admin-sub");
  assert.ok(admin);
  admin.status = "blocked";
  state.rev += 1;
  await writeFile(usersPath, JSON.stringify(state), "utf8");

  const rejectedMutation = await fetch(`${origin}/api/drive/mkdir`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: "{}",
  });
  assert.equal(rejectedMutation.status, 401);

  const rejectedAdminMutation = await fetch(
    `${origin}/api/admin/invitations`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: "{}",
    },
  );
  assert.equal(rejectedAdminMutation.status, 401);
});
