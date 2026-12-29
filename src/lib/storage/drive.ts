import { randomUUID } from "node:crypto";
import {
  CreatePermissionOptions,
  DownloadResult,
  EmptyTrashResult,
  Entry,
  ROOT_ID,
  SPACES_DIR,
  STATE_DIR,
  StateRead,
  StorageAdapter,
  StorageError,
  StoragePermission,
  StorageUsage,
  ThumbnailResult,
  TEMPORARY_FILE_PREFIX,
  ShareRole,
  TrashDeleteTarget,
  TrashEntry,
  UploadSession,
  assertUserName,
  assertValidName,
  conflictError,
  stateAccessDenied,
} from "./types";
import {
  entryMediaOf,
  MEDIA_FIELDS_V2,
  MEDIA_FIELDS_V3,
  type DriveMediaFields,
} from "./drive-media";
import {
  isGoogleWorkspacePreviewMime,
  officePreviewImport,
  type OfficePreviewImport,
} from "@/lib/preview";
import { createOfficePreviewFallback } from "@/lib/office-preview-fallback";
import { processShared } from "@/lib/process-shared";
import { currentSpaceFolderId } from "@/lib/space-store";

// Google Drive v3 REST 어댑터 — googleapis 패키지 없이 fetch만 사용.
// drive.file은 앱에 허용된 파일을 제한한다. 데스크·내부 영역 격리는
// 별도의 조상 검사로 집행한다 — 다른 스페이스도 같은 OAuth 앱을 쓴다.

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";
const V2_API = "https://www.googleapis.com/drive/v2";
const V2_UPLOAD_API = "https://www.googleapis.com/upload/drive/v2";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const FILE_FIELDS = "id,name,mimeType,size,modifiedTime";
const FILE_FIELDS_V2 = `id,title,mimeType,fileSize,modifiedDate,etag,${MEDIA_FIELDS_V2}`;
const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const TRASH_CONCURRENCY = 4;
const MAX_OFFICE_PREVIEW_SOURCE_BYTES = 25 * 1024 * 1024;
const MAX_OFFICE_PREVIEW_PDF_BYTES = 10 * 1024 * 1024;
const OFFICE_PREVIEW_PREFIX = ".sharedesk-preview-";
const OFFICE_PREVIEW_CLEANUP_ATTEMPTS = 3;
const OFFICE_PREVIEW_STALE_MS = 10 * 60 * 1000;
// 썸네일 주소(#41)는 구글이 몇 시간짜리로 발급한다. 목록을 읽을 때 함께 받아 잠깐
// 들고 있으면, 아이콘마다 경계 검사와 메타데이터 조회를 되풀이하지 않아도 된다.
// 이 표에 있다는 것은 방금 그 데스크 안에서 확인된 파일이라는 뜻이라 열쇠에 루트를 넣는다.
const THUMBNAIL_LINK_TTL_MS = 10 * 60 * 1000;
const MAX_THUMBNAIL_LINKS = 5_000;
const THUMBNAIL_SIZE_PX = 256;
const LARGE_THUMBNAIL_SIZE_PX = 1024;
const thumbnailLinks = new Map<string, { link: string; expiresAt: number }>();
const pendingOfficePreviewCleanupIds = new Set<string>();

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from(
      { length: Math.min(concurrency, items.length) },
      async () => {
        while (next < items.length) {
          const index = next++;
          results[index] = await task(items[index]);
        }
      },
    ),
  );
  return results;
}

const tokenCache = processShared("drive-token", () => ({
  current: null as { token: string; exp: number } | null,
}));

async function accessToken(): Promise<string> {
  if (tokenCache.current && Date.now() < tokenCache.current.exp) {
    return tokenCache.current.token;
  }
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) {
    throw new StorageError(
      "UPSTREAM",
      "구글 인증 정보가 없습니다 — npm run setup을 먼저 실행하세요",
    );
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    throw new StorageError(
      "UPSTREAM",
      "구글 토큰 갱신에 실패했습니다 — npm run setup으로 재인증이 필요할 수 있습니다",
    );
  }
  const body = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };
  tokenCache.current = {
    token: body.access_token,
    exp: Date.now() + (body.expires_in - 60) * 1000,
  };
  return tokenCache.current.token;
}

function rootFolderId(): string {
  // 멀티 데스크(#12): 스페이스 문맥이 있으면 그 스페이스의 폴더가 루트다.
  // 없으면 설치 루트(DRIVE_ROOT_FOLDER_ID) — 기존 단일 데스크.
  const spaceRoot = currentSpaceFolderId();
  if (spaceRoot) return spaceRoot;
  const id = process.env.DRIVE_ROOT_FOLDER_ID;
  if (!id) {
    throw new StorageError(
      "UPSTREAM",
      "루트 폴더가 설정되지 않았습니다 — npm run setup을 먼저 실행하세요",
    );
  }
  return id;
}

function resolveId(id: string): string {
  const real = id === ROOT_ID ? rootFolderId() : id;
  if (!ID_PATTERN.test(real)) {
    throw new StorageError("BAD_ID", "잘못된 id입니다");
  }
  return real;
}

function assertNotRootShareTarget(fileId: string): void {
  if (fileId === rootFolderId()) {
    throw new StorageError("BAD_ID", "루트 폴더 자체는 공유할 수 없습니다");
  }
}

// drive.file scope는 "이 앱이 만든 파일"까지만 좁혀줄 뿐, 그 파일이 나중에 주인 손으로
// ShareDesk 폴더 밖으로 옮겨져도 id만 알면 계속 닿는다. 앱이 약속한 경계는 루트 폴더이므로
// 조상을 따라 올라가 루트 자손임을 직접 확인한다. 휴지통에 든 대상도 여기서 걸러진다.
const MAX_ANCESTOR_HOPS = 32;

// 앱 내부 영역(.sharedesk). 파일 API가 이 폴더나 그 자손에 닿으면 거부한다 —
// 명단이 곧 접근 권한이라 사용자가 읽거나 고칠 수 있으면 안 된다.
// 멀티 데스크(#12): 상태 폴더·파일 id 캐시를 스페이스별로 가른다. 전역
// 하나로 두면 A 스페이스의 .sharedesk id가 B 요청에 새어 남의 명단을 읽는다.
// 루트 폴더(스페이스면 그 folderId)를 키로 쓴다.
interface StateCache {
  dirId: string | null;
  dirPromise: Promise<string> | null;
  fileIds: Map<string, string>;
}
const stateCaches = processShared(
  "drive-state",
  () => new Map<string, StateCache>(),
);

function stateCache(): StateCache {
  const key = rootFolderId();
  let cache = stateCaches.get(key);
  if (!cache) {
    cache = { dirId: null, dirPromise: null, fileIds: new Map() };
    stateCaches.set(key, cache);
  }
  return cache;
}

function assertNotStateArea(id: string): void {
  const cache = stateCache();
  if (cache.dirId && id === cache.dirId) throw stateAccessDenied();
}

function forgetStateFile(name: string): void {
  const cache = stateCache();
  cache.fileIds.delete(name);
  cache.dirId = null;
  cache.dirPromise = null;
}

type StateFolder = {
  id: string;
  name?: string;
  mimeType?: string;
  parents?: string[];
  trashed?: boolean;
  createdTime?: string;
};

// 이름으로 자식 폴더를 찾고 없으면 만든다. 동시 생성으로 여럿이 생겼으면
// 상태 폴더와 같은 규칙(createdTime 정렬)으로 하나를 정해 재사용한다 —
// 스페이스 루트가 둘로 갈리면 참여자마다 다른 폴더를 보게 된다.
async function findOrCreateChildFolder(
  parentId: string,
  name: string,
): Promise<string> {
  const params = new URLSearchParams({
    q: `'${parentId}' in parents and name='${escapeQuery(name)}' and mimeType='${FOLDER_MIME}' and trashed=false`,
    fields: "files(id,createdTime)",
    pageSize: "10",
  });
  const found = (await (await driveFetch(`${API}/files?${params}`)).json()) as {
    files: Array<{ id: string; createdTime?: string }>;
  };
  found.files.sort(
    (a, b) =>
      (a.createdTime ?? "").localeCompare(b.createdTime ?? "") ||
      a.id.localeCompare(b.id),
  );
  if (found.files[0]) return found.files[0].id;
  const created = (await (
    await driveFetch(`${API}/files?fields=id`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        name,
        mimeType: FOLDER_MIME,
        parents: [parentId],
      }),
    })
  ).json()) as { id: string };
  // 동시 생성 경합을 한 번 더 확인해 canonical을 정한다.
  const again = (await (await driveFetch(`${API}/files?${params}`)).json()) as {
    files: Array<{ id: string; createdTime?: string }>;
  };
  again.files.sort(
    (a, b) =>
      (a.createdTime ?? "").localeCompare(b.createdTime ?? "") ||
      a.id.localeCompare(b.id),
  );
  const canonical = again.files[0]?.id ?? created.id;
  if (canonical !== created.id) {
    await driveFetch(`${API}/files/${created.id}`, { method: "DELETE" }).catch(
      () => undefined,
    );
  }
  return canonical;
}

function sortStateFolders(files: StateFolder[]): StateFolder[] {
  return [...files].sort(
    (a, b) =>
      (a.createdTime ?? "").localeCompare(b.createdTime ?? "") ||
      a.id.localeCompare(b.id),
  );
}

async function listStateDirs(root: string): Promise<StateFolder[]> {
  const params = new URLSearchParams({
    q: `'${root}' in parents and name='${escapeQuery(STATE_DIR)}' and mimeType='${FOLDER_MIME}' and trashed=false`,
    fields: "files(id,createdTime)",
    pageSize: "1000",
  });
  const found = (await (await driveFetch(`${API}/files?${params}`)).json()) as {
    files: StateFolder[];
  };
  return sortStateFolders(found.files);
}

async function resolveStateDir(): Promise<string> {
  const root = rootFolderId();
  // DRIVE_STATE_FOLDER_ID는 설치 루트의 .sharedesk만 가리킨다. 스페이스
  // 문맥에서는 무시하고 그 스페이스 루트 아래에서 직접 찾는다 — 아니면
  // 모든 스페이스가 기본 데스크의 상태 폴더를 공유해 명단이 뒤섞인다.
  const configured = currentSpaceFolderId()
    ? undefined
    : process.env.DRIVE_STATE_FOLDER_ID?.trim();
  if (configured) {
    if (!ID_PATTERN.test(configured)) {
      throw new StorageError("BAD_ID", "잘못된 상태 폴더 id입니다");
    }
    const response = await driveFetch(
      `${API}/files/${configured}?fields=id,name,mimeType,parents,trashed`,
    );
    const folder = (await response.json()) as StateFolder;
    if (
      folder.name !== STATE_DIR ||
      folder.mimeType !== FOLDER_MIME ||
      folder.trashed ||
      folder.parents?.[0] !== root
    ) {
      throw new StorageError(
        "UPSTREAM",
        "DRIVE_STATE_FOLDER_ID가 ShareDesk 루트의 .sharedesk 폴더가 아닙니다",
      );
    }
    return folder.id;
  }

  const existing = await listStateDirs(root);
  if (existing.length > 1) {
    throw new StorageError(
      "UPSTREAM",
      ".sharedesk 폴더가 여러 개입니다. DRIVE_STATE_FOLDER_ID로 사용할 폴더를 지정해 주세요",
    );
  }
  if (existing[0]) return existing[0].id;

  const created = (await (
    await driveFetch(`${API}/files?fields=id`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        name: STATE_DIR,
        mimeType: FOLDER_MIME,
        parents: [root],
      }),
    })
  ).json()) as StateFolder;

  // 다른 인스턴스도 동시에 폴더를 만들었을 수 있다. 생성 뒤 다시 조회해
  // 결정적으로 하나를 고르고, 이 인스턴스가 만든 비선택 폴더만 정확히 치운다.
  const afterCreate = await listStateDirs(root);
  const canonical = afterCreate[0];
  if (!canonical) {
    throw new StorageError("UPSTREAM", ".sharedesk 폴더를 확인하지 못했습니다");
  }
  if (canonical.id !== created.id) {
    await driveFetch(`${API}/files/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ trashed: true }),
    });
  }
  return canonical.id;
}

async function ensureStateDir(): Promise<string> {
  const cache = stateCache();
  if (cache.dirId) return cache.dirId;
  if (!cache.dirPromise) cache.dirPromise = resolveStateDir();
  try {
    cache.dirId = await cache.dirPromise;
    return cache.dirId;
  } finally {
    cache.dirPromise = null;
  }
}

// v2 files.list를 끝까지 읽는다. v3와 달리 항목마다 버전(ETag)을 함께 준다.
async function listV2<T>(q: string, itemFields: string): Promise<T[]> {
  const items: T[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      q,
      fields: `nextPageToken,items(${itemFields})`,
      maxResults: "1000",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const body = (await (
      await driveFetch(`${V2_API}/files?${params}`)
    ).json()) as { items: T[]; nextPageToken?: string };
    items.push(...body.items);
    pageToken = body.nextPageToken;
  } while (pageToken);
  return items;
}

// 상태 파일을 이름으로 찾는다. 처음 찾을 때는 버전(ETag)도 함께 받아, 이어지는 읽기가 버전을 따로
// 묻는 왕복을 줄인다(#50). 이미 위치를 아는 파일의 버전은 여기서 알 수 없다(null).
async function locateStateFile(
  name: string,
): Promise<{ id: string; etag: string | null } | null> {
  const cached = stateCache().fileIds.get(name);
  if (cached) return { id: cached, etag: null };
  const dir = await ensureStateDir();
  const items = await listV2<{ id: string; etag?: string }>(
    `'${dir}' in parents and title='${escapeQuery(name)}' and trashed=false`,
    "id,etag",
  );
  if (items.length > 1) {
    throw new StorageError(
      "UPSTREAM",
      `${name} 상태 파일이 여러 개라 안전하게 선택할 수 없습니다`,
    );
  }
  if (!items[0]) return null;
  stateCache().fileIds.set(name, items[0].id);
  return { id: items[0].id, etag: items[0].etag ?? null };
}

async function findStateFile(name: string): Promise<string | null> {
  return (await locateStateFile(name))?.id ?? null;
}

async function createStateFile(
  name: string,
  body: string,
): Promise<{ id: string; created: boolean }> {
  const dir = await ensureStateDir();
  // 다른 인스턴스가 방금 만들었을 수 있다. 드라이브는 동명 파일을 허용하므로
  // 만들기 직전에 한 번 더 확인해 명단이 둘로 갈리는 것을 줄인다.
  const params = new URLSearchParams({
    q: `'${dir}' in parents and name='${escapeQuery(name)}' and trashed=false`,
    fields: "files(id,createdTime)",
    pageSize: "1000",
  });
  const again = (await (await driveFetch(`${API}/files?${params}`)).json()) as {
    files: Array<{ id: string; createdTime?: string }>;
  };
  again.files.sort(
    (a, b) =>
      (a.createdTime ?? "").localeCompare(b.createdTime ?? "") ||
      a.id.localeCompare(b.id),
  );
  if (again.files.length > 1) {
    throw new StorageError(
      "UPSTREAM",
      `${name} 상태 파일이 여러 개라 안전하게 선택할 수 없습니다`,
    );
  }
  if (again.files[0]) {
    stateCache().fileIds.set(name, again.files[0].id);
    return { id: again.files[0].id, created: false };
  }
  const boundary = `sharedesk-${randomUUID()}`;
  const multipart = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify({ name, parents: [dir] }),
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    body,
    `--${boundary}--`,
    "",
  ].join("\r\n");
  const created = (await (
    await driveFetch(`${UPLOAD_API}/files?uploadType=multipart&fields=id`, {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body: multipart,
    })
  ).json()) as { id: string };

  stateCache().fileIds.delete(name);
  const candidates = (await (
    await driveFetch(`${API}/files?${params}`)
  ).json()) as {
    files: Array<{ id: string; createdTime?: string }>;
  };
  candidates.files.sort(
    (a, b) =>
      (a.createdTime ?? "").localeCompare(b.createdTime ?? "") ||
      a.id.localeCompare(b.id),
  );
  const canonical = candidates.files[0];
  if (!canonical) {
    throw new StorageError(
      "UPSTREAM",
      `${name} 상태 파일을 확인하지 못했습니다`,
    );
  }
  if (canonical.id !== created.id) {
    await driveFetch(`${API}/files/${created.id}`, { method: "DELETE" });
    stateCache().fileIds.set(name, canonical.id);
    return { id: canonical.id, created: false };
  }
  stateCache().fileIds.set(name, created.id);
  return { id: created.id, created: true };
}

type AncestryMeta = {
  id: string;
  name: string;
  parents?: string[];
  trashed?: boolean;
};

function assertNotInternalArea(meta: AncestryMeta): void {
  assertNotStateArea(meta.id);
  // 기본 데스크의 자손에는 .spaces 아래의 모든 스페이스도 포함된다.
  // 목록에서 숨기는 것만으로는 알려진 파일 ID를 통한 접근을 막지 못한다.
  // 현재 루트에 도달하기 전 만나는 예약 영역은 자손 전체와 함께 차단한다.
  if (meta.name === STATE_DIR || meta.name === SPACES_DIR) {
    throw stateAccessDenied();
  }
}

// 조상 폴더의 이름·부모를 잠깐 기억한다(#50). 폴더를 한 단계씩 들어가거나 사진을 넘길 때마다
// 같은 조상을 차례로 되묻느라 수백 ms씩 기다리지 않게 한다. 대상 자신은 언제나 새로 확인하고,
// 쓰기(올리기·옮기기·지우기·공유)는 이 기억을 쓰지 않고 끝까지 다시 확인한다.
const ANCESTOR_TTL_MS = 30_000;
const MAX_RECENT_ANCESTORS = 1_000;
const recentAncestors = new Map<
  string,
  { meta: AncestryMeta; expiresAt: number }
>();

function recentAncestor(id: string): AncestryMeta | null {
  const hit = recentAncestors.get(id);
  return hit && hit.expiresAt > Date.now() ? hit.meta : null;
}

function rememberAncestor({ id, name, parents, trashed }: AncestryMeta): void {
  if (trashed) return;
  recentAncestors.delete(id);
  recentAncestors.set(id, {
    meta: { id, name, parents, trashed },
    expiresAt: Date.now() + ANCESTOR_TTL_MS,
  });
  // 넣은 순서가 곧 만료 순서라, 넘치면 앞에서부터 버린다.
  for (const oldest of recentAncestors.keys()) {
    if (recentAncestors.size <= MAX_RECENT_ANCESTORS) break;
    recentAncestors.delete(oldest);
  }
}

async function assertInsideRoot(
  id: string,
  initialMeta?: AncestryMeta,
  {
    allowTrashed = false,
    reading = false,
  }: { allowTrashed?: boolean; reading?: boolean } = {},
): Promise<void> {
  const root = rootFolderId();
  // 내부 영역 id를 모르는 상태에서는 차단 판정을 할 수 없으므로 먼저 확보한다.
  await ensureStateDir();
  assertNotStateArea(id);
  if (id === root) return;

  let current = id;
  for (let hop = 0; hop < MAX_ANCESTOR_HOPS; hop++) {
    const known = reading && hop > 0 ? recentAncestor(current) : null;
    const meta =
      known ??
      (hop === 0 && initialMeta?.id === current
        ? initialMeta
        : ((await (
            await driveFetch(
              `${API}/files/${current}?fields=id,name,parents,trashed`,
            )
          ).json()) as AncestryMeta));
    if (reading && !known) rememberAncestor(meta);
    assertNotInternalArea(meta);
    if (meta.trashed && !allowTrashed) {
      throw new StorageError("NOT_FOUND", "대상이 휴지통에 있습니다");
    }
    const parent = meta.parents?.[0];
    if (!parent) break;
    // 조상 어딘가가 내부 영역이면 그 아래 전부 접근 금지.
    assertNotStateArea(parent);
    if (parent === root) {
      return;
    }
    current = parent;
  }
  throw new StorageError("NOT_FOUND", "공유 폴더 안에 없는 대상입니다");
}

function escapeQuery(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

async function driveFetch(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const t0 = Date.now();
  const token = await accessToken();
  const tTok = Date.now();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  // Next는 화면 하나를 그리는 동안 같은 GET을 한 번만 보내고 그 답을 다시 쓴다. 그러면 새 버전에
  // 옛 본문이 붙어 명단(접근 권한)이 옛것으로 굳을 수 있다. signal을 넘기면 언제나 새로 묻는다.
  const { signal } = new AbortController();
  const res = await fetch(url, { signal, ...init, headers });
  if (process.env.SHAREDESK_TRACE) {
    const path = url.replace("https://www.googleapis.com", "").slice(0, 70);
    console.log(
      `[drive] ${(init.method ?? "GET").padEnd(6)} ${String(
        Date.now() - t0,
      ).padStart(5)}ms (tok ${tTok - t0}ms) ${path}`,
    );
  }
  if (res.status === 404) {
    throw new StorageError("NOT_FOUND", "대상이 없습니다");
  }
  if (res.status === 409 || res.status === 412) {
    throw conflictError();
  }
  if (res.status === 401 || res.status === 403) {
    throw new StorageError(
      "UPSTREAM",
      "구글 드라이브 접근이 거부되었습니다 (권한/토큰 문제)",
    );
  }
  if (!res.ok) {
    throw new StorageError(
      "UPSTREAM",
      `구글 드라이브 오류 (HTTP ${res.status})`,
    );
  }
  return res;
}

interface DriveFile extends DriveMediaFields {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  createdTime?: string;
  parents?: string[];
  trashed?: boolean;
}

type DriveUsageFile = {
  id: string;
  name?: string;
  mimeType?: string;
  size?: string;
  parents?: string[];
  trashed?: boolean;
};

async function listUsageFiles(trashed: boolean): Promise<DriveUsageFile[]> {
  const files: DriveUsageFile[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      q: `trashed=${trashed}`,
      fields: "nextPageToken,files(id,name,mimeType,size,parents,trashed)",
      pageSize: "1000",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await driveFetch(`${API}/files?${params}`);
    const body = (await response.json()) as {
      files?: DriveUsageFile[];
      nextPageToken?: string;
    };
    files.push(...(body.files ?? []));
    pageToken = body.nextPageToken;
  } while (pageToken);
  return files;
}

function numericBytes(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

async function readPreviewPdf(response: Response): Promise<Uint8Array> {
  const declared = response.headers.get("content-length");
  if (declared && Number(declared) > MAX_OFFICE_PREVIEW_PDF_BYTES) {
    throw new StorageError(
      "UPSTREAM",
      "변환된 PDF가 10 MiB를 넘어 브라우저 미리보기 한도를 초과했습니다.",
    );
  }
  const reader = response.body?.getReader();
  if (!reader) {
    throw new StorageError("UPSTREAM", "변환된 PDF를 읽지 못했습니다.");
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_OFFICE_PREVIEW_PDF_BYTES) {
        await reader.cancel().catch(() => {});
        throw new StorageError(
          "UPSTREAM",
          "변환된 PDF가 10 MiB를 넘어 브라우저 미리보기 한도를 초과했습니다.",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function deleteOfficePreviewFile(id: string): Promise<boolean> {
  for (let attempt = 0; attempt < OFFICE_PREVIEW_CLEANUP_ATTEMPTS; attempt++) {
    try {
      await driveFetch(`${API}/files/${id}`, { method: "DELETE" });
      pendingOfficePreviewCleanupIds.delete(id);
      return true;
    } catch (error) {
      if (error instanceof StorageError && error.code === "NOT_FOUND") {
        pendingOfficePreviewCleanupIds.delete(id);
        return true;
      }
      if (attempt < OFFICE_PREVIEW_CLEANUP_ATTEMPTS - 1) {
        await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
      }
    }
  }
  pendingOfficePreviewCleanupIds.add(id);
  return false;
}

async function cleanupOfficePreviewFiles(stateFolder: string): Promise<void> {
  for (const id of [...pendingOfficePreviewCleanupIds]) {
    await deleteOfficePreviewFile(id);
  }

  const staleBefore = Date.now() - OFFICE_PREVIEW_STALE_MS;
  for (const trashed of [true, false]) {
    const params = new URLSearchParams({
      q: `'${stateFolder}' in parents and name contains '${OFFICE_PREVIEW_PREFIX}' and trashed=${trashed}`,
      fields: "files(id,name,createdTime)",
      pageSize: "1000",
    });
    const response = await driveFetch(`${API}/files?${params}`);
    const body = (await response.json()) as {
      files?: Array<{ id?: string; name?: string; createdTime?: string }>;
    };
    for (const file of body.files ?? []) {
      const createdAt = file.createdTime ? Date.parse(file.createdTime) : NaN;
      if (
        !file.id ||
        !file.name?.startsWith(OFFICE_PREVIEW_PREFIX) ||
        !Number.isFinite(createdAt) ||
        createdAt > staleBefore
      ) {
        continue;
      }
      await deleteOfficePreviewFile(file.id);
    }
  }
}

async function convertOfficePreview(
  real: string,
  meta: DriveFile,
  officeImport: OfficePreviewImport,
): Promise<DownloadResult> {
  const sourceSize = meta.size === undefined ? null : Number(meta.size);
  if (
    sourceSize !== null &&
    Number.isFinite(sourceSize) &&
    sourceSize > MAX_OFFICE_PREVIEW_SOURCE_BYTES
  ) {
    throw new StorageError(
      "UPSTREAM",
      "원본이 25 MiB를 넘어 브라우저 미리보기 변환 한도를 초과했습니다.",
    );
  }

  const source = await driveFetch(`${API}/files/${real}?alt=media`);
  if (!source.body) {
    throw new StorageError("UPSTREAM", "원본 문서를 읽지 못했습니다.");
  }
  const stateFolder = await ensureStateDir();
  await cleanupOfficePreviewFiles(stateFolder).catch((error) => {
    console.error("[drive] 임시 문서 미리보기 이전 파일 정리 실패", error);
  });
  const uploadHeaders: Record<string, string> = {
    "Content-Type": "application/json; charset=UTF-8",
    "X-Upload-Content-Type": officeImport.sourceMimeType,
  };
  const sourceLength = source.headers.get("content-length") ?? meta.size;
  if (sourceLength && /^\d+$/.test(sourceLength)) {
    uploadHeaders["X-Upload-Content-Length"] = sourceLength;
  }
  const uploadSession = await driveFetch(
    `${UPLOAD_API}/files?uploadType=resumable&fields=id,mimeType,trashed`,
    {
      method: "POST",
      headers: uploadHeaders,
      body: JSON.stringify({
        name: `${OFFICE_PREVIEW_PREFIX}${randomUUID()}`,
        mimeType: officeImport.targetMimeType,
        parents: [stateFolder],
        trashed: true,
      }),
    },
  );
  const uploadUrl = uploadSession.headers.get("location");
  if (!uploadUrl) {
    throw new StorageError("UPSTREAM", "문서 변환 세션을 만들지 못했습니다.");
  }

  let temporaryId: string | null = null;
  try {
    const putHeaders: Record<string, string> = {
      "Content-Type": officeImport.sourceMimeType,
    };
    if (sourceLength && /^\d+$/.test(sourceLength)) {
      putHeaders["Content-Length"] = sourceLength;
    }
    const convertedResponse = await driveFetch(uploadUrl, {
      method: "PUT",
      headers: putHeaders,
      body: source.body,
      duplex: "half",
    } as RequestInit);
    const converted = (await convertedResponse.json()) as {
      id?: string;
      mimeType?: string;
      trashed?: boolean;
    };
    temporaryId = converted.id ?? null;
    if (!temporaryId || converted.mimeType !== officeImport.targetMimeType) {
      throw new StorageError("UPSTREAM", "Google 문서 변환이 끝나지 않았습니다.");
    }
    if (converted.trashed !== true) {
      await driveFetch(`${API}/files/${temporaryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ trashed: true }),
      });
    }

    const params = new URLSearchParams({ mimeType: "application/pdf" });
    const exported = await driveFetch(
      `${API}/files/${temporaryId}/export?${params.toString()}`,
    );
    const pdf = await readPreviewPdf(exported);
    return {
      stream: new Blob([pdf.buffer as ArrayBuffer]).stream(),
      name: meta.name.toLowerCase().endsWith(".pdf")
        ? meta.name
        : `${meta.name}.pdf`,
      size: pdf.byteLength,
      mimeType: "application/pdf",
      status: 200,
      contentRange: null,
      contentLength: pdf.byteLength,
      acceptRanges: false,
    };
  } finally {
    if (temporaryId) {
      const deleted = await deleteOfficePreviewFile(temporaryId);
      if (!deleted) {
        console.error("[drive] 임시 문서 미리보기 정리 실패", {
          temporaryId,
        });
      }
    }
  }
}

interface DrivePermission {
  id: string;
  type?: string;
  emailAddress?: string;
  role?: string;
  permissionDetails?: Array<{ inherited?: boolean }>;
}

function asStoragePermission(
  permission: DrivePermission,
): StoragePermission | null {
  const details = permission.permissionDetails ?? [];
  const isDirect =
    details.length === 0 || details.some((detail) => detail.inherited === false);
  if (
    !isDirect ||
    permission.type !== "user" ||
    (permission.role !== "reader" && permission.role !== "writer")
  ) {
    return null;
  }
  return { permissionId: permission.id, role: permission.role };
}

function toStoragePermission(permission: DrivePermission): StoragePermission {
  const direct = asStoragePermission(permission);
  if (!direct) {
    throw new StorageError("NOT_FOUND", "관리할 수 있는 직접 권한이 없습니다");
  }
  return direct;
}

function permissionIdPath(permissionId: string): string {
  if (!permissionId || permissionId.length > 256) {
    throw new StorageError("BAD_ID", "잘못된 권한 id입니다");
  }
  return encodeURIComponent(permissionId);
}

async function getDirectPermission(
  fileId: string,
  permissionId: string,
): Promise<StoragePermission> {
  const fields = "id,type,emailAddress,role,permissionDetails(inherited)";
  const response = await driveFetch(
    `${API}/files/${fileId}/permissions/${permissionIdPath(permissionId)}?supportsAllDrives=true&fields=${fields}`,
  );
  return toStoragePermission((await response.json()) as DrivePermission);
}

async function assertNoPermissionForEmail(
  fileId: string,
  email: string,
): Promise<void> {
  let pageToken: string | undefined;
  const target = email.trim().toLowerCase();
  do {
    const params = new URLSearchParams({
      fields:
        "nextPageToken,permissions(id,type,emailAddress,role,permissionDetails(inherited))",
      pageSize: "100",
      supportsAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await driveFetch(
      `${API}/files/${fileId}/permissions?${params}`,
    );
    const body = (await response.json()) as {
      nextPageToken?: string;
      permissions?: DrivePermission[];
    };
    if (
      (body.permissions ?? []).some(
        (permission) =>
          permission.type === "user" &&
          permission.emailAddress?.trim().toLowerCase() === target,
      )
    ) {
      throw new StorageError("CONFLICT", "이미 Drive 권한이 있는 사용자입니다");
    }
    pageToken = body.nextPageToken;
  } while (pageToken);
}

async function findDirectPermissionForEmail(
  fileId: string,
  email: string,
): Promise<StoragePermission | null> {
  let pageToken: string | undefined;
  const target = email.trim().toLowerCase();
  do {
    const params = new URLSearchParams({
      fields:
        "nextPageToken,permissions(id,type,emailAddress,role,permissionDetails(inherited))",
      pageSize: "100",
      supportsAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await driveFetch(
      `${API}/files/${fileId}/permissions?${params}`,
    );
    const body = (await response.json()) as {
      nextPageToken?: string;
      permissions?: DrivePermission[];
    };
    for (const permission of body.permissions ?? []) {
      if (permission.emailAddress?.trim().toLowerCase() !== target) continue;
      const direct = asStoragePermission(permission);
      if (direct) return direct;
    }
    pageToken = body.nextPageToken;
  } while (pageToken);
  return null;
}

// v2 파일 리소스 — 목록·이동은 v2를 쓴다. v2만 항목별 ETag(버전)를 주고,
// If-Match 조건부 쓰기를 실제로 집행하기 때문이다 (scripts/verify-ifmatch.mjs 실측).
interface DriveFileV2 extends DriveMediaFields {
  id: string;
  title: string;
  mimeType: string;
  fileSize?: string;
  modifiedDate?: string;
  createdDate?: string;
  etag?: string;
  thumbnailLink?: string;
}

function rememberThumbnailLink(id: string, link: string): void {
  const key = `${rootFolderId()}:${id}`;
  thumbnailLinks.delete(key);
  thumbnailLinks.set(key, {
    link,
    expiresAt: Date.now() + THUMBNAIL_LINK_TTL_MS,
  });
  // Map은 넣은 순서를 지킨다 — 가장 오래된 것부터 버린다.
  if (thumbnailLinks.size > MAX_THUMBNAIL_LINKS) {
    thumbnailLinks.delete(thumbnailLinks.keys().next().value!);
  }
}

function knownThumbnailLink(id: string): string | null {
  const key = `${rootFolderId()}:${id}`;
  const known = thumbnailLinks.get(key);
  if (!known) return null;
  if (known.expiresAt > Date.now()) return known.link;
  thumbnailLinks.delete(key);
  return null;
}

async function fetchThumbnail(
  link: string,
  large: boolean,
): Promise<ThumbnailResult | null> {
  const size = large ? LARGE_THUMBNAIL_SIZE_PX : THUMBNAIL_SIZE_PX;
  const url = new URL(link.replace(/=s\d+$/, `=s${size}`));
  // 토큰을 함께 보내므로 구글 이미지 서버가 아닌 곳으로는 요청하지 않는다.
  if (
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".googleusercontent.com")
  ) {
    return null;
  }
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${await accessToken()}` },
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  return {
    stream: response.body,
    mimeType: response.headers.get("content-type") ?? "",
  };
}

// 받아 오지 않았거나 알 수 없는 칸은 넣지 않는다.
function detailsOf(
  createdAt: string | undefined,
  file: DriveMediaFields,
): Pick<Entry, "createdAt" | "media"> {
  const media = entryMediaOf(file);
  return { ...(createdAt && { createdAt }), ...(media && { media }) };
}

function toEntry(f: DriveFile, id = f.id): Entry {
  const isFolder = f.mimeType === FOLDER_MIME;
  return {
    id,
    layoutKey: `drive:${f.id}`,
    name: f.name,
    isFolder,
    size: !isFolder && f.size !== undefined ? Number(f.size) : null,
    modifiedAt: f.modifiedTime ?? null,
    mimeType: f.mimeType,
    version: null,
    ...detailsOf(f.createdTime, f),
  };
}

function toEntryV2(f: DriveFileV2): Entry {
  const isFolder = f.mimeType === FOLDER_MIME;
  return {
    id: f.id,
    layoutKey: `drive:${f.id}`,
    name: f.title,
    isFolder,
    size: !isFolder && f.fileSize !== undefined ? Number(f.fileSize) : null,
    modifiedAt: f.modifiedDate ?? null,
    mimeType: f.mimeType,
    version: f.etag ?? null,
    ...detailsOf(f.createdDate, f),
  };
}

// 같은 폴더에 같은 이름이 이미 있는지 확인 (충돌 정책 통일 — 덮어쓰지 않는다).
async function assertNameFree(parent: string, name: string): Promise<void> {
  const params = new URLSearchParams({
    q: `'${parent}' in parents and name='${escapeQuery(name)}' and trashed=false`,
    fields: "files(id)",
    pageSize: "1",
  });
  const res = await driveFetch(`${API}/files?${params}`);
  const body = (await res.json()) as { files: DriveFile[] };
  if (body.files.length > 0) throw conflictError();
}

export class DriveAdapter implements StorageAdapter {
  async getEntry(
    id: string,
    {
      reading = false,
      details = false,
    }: { reading?: boolean; details?: boolean } = {},
  ): Promise<Entry> {
    const real = resolveId(id);
    const fields = `${FILE_FIELDS},parents,trashed${details ? `,${MEDIA_FIELDS_V3}` : ""}`;
    const [res] = await Promise.all([
      driveFetch(`${API}/files/${real}?fields=${fields}`),
      ensureStateDir(),
    ]);
    const file = (await res.json()) as DriveFile;
    await assertInsideRoot(real, file, { reading });
    return toEntry(file, id === ROOT_ID ? ROOT_ID : real);
  }

  layoutKeyOf(folderId: string): string {
    return `drive:${resolveId(folderId)}`;
  }

  async isRoot(id: string): Promise<boolean> {
    return resolveId(id) === rootFolderId();
  }

  async list(folderId: string): Promise<Entry[]> {
    const folder = resolveId(folderId);
    // 경계 확인과 목록 읽기를 함께 한다(#50). 확인이 실패하면 읽은 목록은 버려진다.
    const [files] = await Promise.all([
      this.listChildren(folder),
      assertInsideRoot(folder, undefined, { reading: true }),
    ]);
    // 앱 내부 파일(.sharedesk 등)은 탐색기에 노출하지 않는다.
    const visible = files.filter((f) => !f.title.startsWith("."));
    for (const file of visible) {
      if (file.thumbnailLink) rememberThumbnailLink(file.id, file.thumbnailLink);
    }
    const entries = visible.map((f) => toEntryV2(f));
    entries.sort((a, b) =>
      a.isFolder === b.isFolder
        ? a.name.localeCompare(b.name, "ko")
        : a.isFolder
          ? -1
          : 1,
    );
    return entries;
  }

  // 경계를 확인하지 않은 날것의 목록 — list()만 부른다. 버전은 이동 OCC에 필요하다.
  private listChildren(folder: string): Promise<DriveFileV2[]> {
    return listV2(
      `'${folder}' in parents and trashed=false`,
      `${FILE_FIELDS_V2},thumbnailLink`,
    );
  }

  async getStorageUsage(): Promise<StorageUsage> {
    const [aboutResponse, activeFiles, trashedFiles] = await Promise.all([
      driveFetch(`${API}/about?fields=storageQuota(limit,usage)`),
      listUsageFiles(false),
      listUsageFiles(true),
    ]);
    const about = (await aboutResponse.json()) as {
      storageQuota?: { limit?: string; usage?: string };
    };
    const files = [...activeFiles, ...trashedFiles];
    const byId = new Map(files.map((file) => [file.id, file]));
    const root = rootFolderId();
    // 상태 폴더와 스페이스 컨테이너(.spaces)를 기본 데스크 용량 집계에서 뺀다.
    // .spaces를 합산하면 스페이스가 채운 용량 때문에 기본 데스크 업로드가
    // 한도 초과로 막힌다 — 스페이스는 자기 문맥에서 자기 용량을 센다.
    const stateRoots = new Set(
      files
        .filter(
          (file) =>
            (file.name === STATE_DIR || file.name === SPACES_DIR) &&
            file.parents?.includes(root) === true,
        )
        .map((file) => file.id),
    );
    const insideMemo = new Map<string, boolean>();
    const stateMemo = new Map<string, boolean>();
    const isInsideDesk = (id: string, seen = new Set<string>()): boolean => {
      if (id === root) return true;
      const cached = insideMemo.get(id);
      if (cached !== undefined) return cached;
      if (seen.has(id)) return false;
      seen.add(id);
      const parent = byId.get(id)?.parents?.[0];
      const inside = !!parent && isInsideDesk(parent, seen);
      insideMemo.set(id, inside);
      return inside;
    };
    const isInsideState = (id: string, seen = new Set<string>()): boolean => {
      if (stateRoots.has(id)) return true;
      const cached = stateMemo.get(id);
      if (cached !== undefined) return cached;
      if (seen.has(id)) return false;
      seen.add(id);
      const parent = byId.get(id)?.parents?.[0];
      const inside = !!parent && isInsideState(parent, seen);
      stateMemo.set(id, inside);
      return inside;
    };
    let deskUsedBytes = 0;
    for (const file of files) {
      if (
        file.mimeType === FOLDER_MIME ||
        !isInsideDesk(file.id) ||
        isInsideState(file.id)
      ) {
        continue;
      }
      deskUsedBytes += numericBytes(file.size) ?? 0;
    }
    return {
      deskUsedBytes,
      hostUsedBytes: numericBytes(about.storageQuota?.usage),
      hostLimitBytes: numericBytes(about.storageQuota?.limit),
    };
  }

  async isWithin(id: string, ancestorId: string): Promise<boolean> {
    const real = resolveId(id);
    const ancestor = resolveId(ancestorId);
    await assertInsideRoot(ancestor);
    if (real === ancestor) return true;
    assertNotStateArea(real);
    let current = real;
    for (let hop = 0; hop < MAX_ANCESTOR_HOPS; hop += 1) {
      const response = await driveFetch(
        `${API}/files/${current}?fields=id,name,parents,trashed`,
      );
      const meta = (await response.json()) as AncestryMeta;
      assertNotInternalArea(meta);
      if (meta.trashed) return false;
      const parent = meta.parents?.[0];
      if (!parent) return false;
      assertNotStateArea(parent);
      if (parent === ancestor) return true;
      if (parent === rootFolderId()) return false;
      current = parent;
    }
    return false;
  }

  async isDirectChild(id: string, parentId: string): Promise<boolean> {
    const real = resolveId(id);
    const parent = resolveId(parentId);
    const [response] = await Promise.all([
      driveFetch(`${API}/files/${real}?fields=id,parents,trashed`),
      assertInsideRoot(real),
      assertInsideRoot(parent),
    ]);
    const meta = (await response.json()) as AncestryMeta;
    return meta.parents?.includes(parent) === true;
  }

  async createSpaceRoot(slug: string): Promise<string> {
    // 반드시 기본(설치 루트) 문맥에서 부른다.
    if (currentSpaceFolderId()) {
      throw new StorageError(
        "BAD_ID",
        "스페이스 루트는 기본 데스크에서만 만들 수 있습니다",
      );
    }
    if (!/^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/.test(slug)) {
      throw new StorageError("BAD_ID", "스페이스 주소가 올바르지 않습니다");
    }
    const root = rootFolderId();
    const container = await findOrCreateChildFolder(root, SPACES_DIR);
    return findOrCreateChildFolder(container, slug);
  }

  async createFolder(parentId: string, name: string): Promise<Entry> {
    const clean = assertUserName(name);
    const parent = resolveId(parentId);
    await assertInsideRoot(parent);
    await assertNameFree(parent, clean);
    const res = await driveFetch(`${API}/files?fields=${FILE_FIELDS}`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        name: clean,
        mimeType: FOLDER_MIME,
        parents: [parent],
      }),
    });
    return toEntry((await res.json()) as DriveFile);
  }

  async rename(
    id: string,
    name: string,
    expectedVersion: string,
  ): Promise<Entry> {
    if (!expectedVersion || expectedVersion.length > 1024) {
      throw new StorageError("BAD_ID", "잘못된 파일 버전입니다");
    }
    const clean = assertUserName(name);
    const real = resolveId(id);
    if (real === rootFolderId()) {
      throw new StorageError("BAD_ID", "루트 폴더는 이름을 바꿀 수 없습니다");
    }
    await assertInsideRoot(real);
    const metaRes = await driveFetch(`${API}/files/${real}?fields=id,parents`);
    const parent = ((await metaRes.json()) as { parents?: string[] })
      .parents?.[0];
    if (parent) await assertNameFree(parent, clean);
    const params = new URLSearchParams({
      fields: FILE_FIELDS_V2,
    });
    const res = await driveFetch(`${V2_API}/files/${real}?${params}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "If-Match": expectedVersion,
      },
      body: JSON.stringify({ title: clean }),
    });
    return toEntryV2((await res.json()) as DriveFileV2);
  }

  async move(
    id: string,
    targetFolderId: string,
    expectedVersion: string,
  ): Promise<Entry> {
    const real = resolveId(id);
    if (real === rootFolderId()) {
      throw new StorageError("BAD_ID", "루트 폴더는 옮길 수 없습니다");
    }
    const target = resolveId(targetFolderId);
    if (target === real) {
      throw new StorageError("BAD_ID", "자기 자신 안으로 옮길 수 없습니다");
    }
    await ensureStateDir();
    assertNotStateArea(real);
    assertNotStateArea(target);
    const [metaRes, targetMetaRes] = await Promise.all([
      driveFetch(
        `${API}/files/${real}?fields=id,name,mimeType,parents,trashed`,
      ),
      driveFetch(
        `${API}/files/${target}?fields=id,name,mimeType,parents,trashed`,
      ),
    ]);
    const meta = (await metaRes.json()) as DriveFile & { parents?: string[] };
    const targetMeta = (await targetMetaRes.json()) as DriveFile & {
      parents?: string[];
    };
    await Promise.all([
      assertInsideRoot(real, meta),
      assertInsideRoot(target, targetMeta),
    ]);
    const parent = meta.parents?.[0];
    if (!parent) {
      throw new StorageError("NOT_FOUND", "대상의 현재 위치를 알 수 없습니다");
    }
    if (targetMeta.mimeType !== FOLDER_MIME) {
      throw new StorageError("BAD_ID", "폴더가 아닙니다");
    }

    // 폴더를 자기 자손 안으로 넣으면 순환이 생긴다. 대상 폴더의 조상을 따라
    // 올라가며 옮기려는 폴더가 나오는지 직접 확인한다 (파일은 순환 불가).
    if (meta.mimeType === FOLDER_MIME) {
      const root = rootFolderId();
      let current = target;
      for (let hop = 0; hop < MAX_ANCESTOR_HOPS; hop++) {
        if (current === root) break;
        const hopParent =
          hop === 0
            ? targetMeta.parents?.[0]
            : ((await (
                await driveFetch(`${API}/files/${current}?fields=parents`)
              ).json()) as { parents?: string[] }).parents?.[0];
        if (!hopParent) break;
        if (hopParent === real) {
          throw new StorageError(
            "BAD_ID",
            "폴더를 자기 안쪽 폴더로 옮길 수 없습니다",
          );
        }
        current = hopParent;
      }
    }

    if (parent === target) {
      const currentRes = await driveFetch(
        `${V2_API}/files/${real}?fields=${FILE_FIELDS_V2}`,
      );
      const current = (await currentRes.json()) as DriveFileV2;
      if (current.etag !== expectedVersion) {
        throw new StorageError(
          "CONFLICT",
          "다른 사람이 먼저 옮기거나 수정했습니다",
        );
      }
      return toEntryV2(current);
    }
    await assertNameFree(target, meta.name);

    // 조건부 이동 — 호출자가 마지막으로 본 버전(v2 ETag)일 때만 구글이 받아준다.
    // 그 사이 누가 옮기거나 바꿨으면 412 → CONFLICT. 이 한 번의 패치가 원자적이라
    // 어떤 경쟁에서도 파일은 정확히 한 곳에만 있게 된다.
    const params = new URLSearchParams({
      addParents: target,
      removeParents: parent,
      fields: FILE_FIELDS_V2,
    });
    try {
      const res = await driveFetch(`${V2_API}/files/${real}?${params}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json; charset=UTF-8",
          "If-Match": expectedVersion,
        },
        body: "{}",
      });
      return toEntryV2((await res.json()) as DriveFileV2);
    } catch (e) {
      if (e instanceof StorageError && e.code === "CONFLICT") {
        throw new StorageError(
          "CONFLICT",
          "다른 사람이 먼저 옮기거나 수정했습니다",
        );
      }
      throw e;
    } finally {
      recentAncestors.clear();
    }
  }

  async remove(id: string): Promise<void> {
    const real = resolveId(id);
    if (real === rootFolderId()) {
      throw new StorageError("BAD_ID", "루트 폴더는 삭제할 수 없습니다");
    }
    await assertInsideRoot(real);
    try {
      await driveFetch(`${API}/files/${real}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ trashed: true }),
      });
    } finally {
      // 응답을 못 받았어도 지워졌을 수 있다.
      thumbnailLinks.delete(`${rootFolderId()}:${real}`);
      recentAncestors.clear();
    }
  }

  // --- 휴지통 ---
  // drive.file scope라 이 앱이 만든 파일만 보인다. 폴더째 삭제된 경우 자손도
  // trashed=true로 조회되므로 explicitlyTrashed로 최상위 항목만 남긴다.

  async listTrash(): Promise<TrashEntry[]> {
    // 버전과 부모를 목록에서 함께 받고, 경계는 파일마다가 아니라 버린 자리(폴더)마다 한 번
    // 확인한다. 하나씩 따로 물으면 열몇 개만 있어도 여는 데 20초가 걸린다(#50).
    const files = (
      await listV2<
        DriveFileV2 & {
          parents?: Array<{ id: string }>;
          explicitlyTrashed?: boolean;
          trashedDate?: string;
        }
      >(
        "trashed=true",
        "id,title,mimeType,fileSize,modifiedDate,etag,parents(id),explicitlyTrashed,trashedDate",
      )
    ).filter(
      (file) =>
        file.explicitlyTrashed !== false &&
        !file.title.startsWith(".") &&
        // 데스크의 루트 자신은 항목이 아니다. 남겨 두면 옆에 버려진 다른 데스크까지 통과한다.
        file.id !== rootFolderId(),
    );
    const placeOf = (file: (typeof files)[number]) =>
      file.parents?.[0]?.id ?? "";
    const insidePlaces = new Set<string>();
    await mapWithConcurrency(
      [...new Map(files.map((file) => [placeOf(file), file])).values()],
      TRASH_CONCURRENCY,
      async (file) => {
        try {
          await assertInsideRoot(
            file.id,
            {
              id: file.id,
              name: file.title,
              parents: file.parents?.map((parent) => parent.id),
              trashed: true,
            },
            { allowTrashed: true, reading: true },
          );
          insidePlaces.add(placeOf(file));
        } catch (error) {
          // 공유 폴더 밖에서 버린 것은 보여 주지 않는다.
          if (!(error instanceof StorageError && error.code === "NOT_FOUND")) {
            throw error;
          }
        }
      },
    );
    return files
      .filter((file) => insidePlaces.has(placeOf(file)))
      .map((file): TrashEntry => {
        if (!file.etag) {
          throw new StorageError(
            "UPSTREAM",
            "휴지통 항목의 버전을 확인하지 못했습니다",
          );
        }
        return {
          ...toEntryV2(file),
          version: file.etag,
          // trashedDate는 공유 드라이브 전용이라 개인 드라이브에서는 null이다.
          // UI는 null이면 시각 없이 "보관 중"으로만 표시한다.
          trashedAt: file.trashedDate ?? null,
        };
      })
      .sort((a, b) => (b.trashedAt ?? "").localeCompare(a.trashedAt ?? ""));
  }

  // 복원·완전삭제 대상이 "사용자가 직접 버린 최상위 휴지통 항목"인지 확인한다.
  // trashed를 허용한 조상 검사와 explicitlyTrashed·비-dot 검사를 함께 써서,
  // Drive 웹에서 루트 밖으로 옮긴 항목은 휴지통 작업에서도 제외한다.
  // 이 검사가 없으면 살아있는 파일 id를 purge에 넣어 휴지통을 우회한 영구삭제가
  // 가능하고(복구 계약 파괴), 상태 파일(.으로 시작)이 복원·삭제 대상이 될 수 있다.
  private async assertTrashedTopLevel(real: string): Promise<void> {
    if (real === rootFolderId()) {
      throw new StorageError("BAD_ID", "루트 폴더는 대상이 아닙니다");
    }
    const res = await driveFetch(
      `${API}/files/${real}?fields=id,name,parents,trashed,explicitlyTrashed`,
    );
    const meta = (await res.json()) as {
      id: string;
      name: string;
      parents?: string[];
      trashed?: boolean;
      explicitlyTrashed?: boolean;
    };
    if (
      !meta.trashed ||
      meta.explicitlyTrashed === false ||
      meta.name.startsWith(".")
    ) {
      // 존재를 알리지 않도록 "휴지통에 없음"으로 응답한다.
      throw new StorageError("NOT_FOUND", "휴지통에 없는 항목입니다");
    }
    await assertInsideRoot(real, meta, { allowTrashed: true });
  }

  async restore(id: string): Promise<Entry> {
    const real = resolveId(id);
    await this.assertTrashedTopLevel(real);
    const res = await driveFetch(`${API}/files/${real}?fields=${FILE_FIELDS}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ trashed: false }),
    });
    return toEntry((await res.json()) as DriveFile);
  }

  async purge(id: string, expectedVersion: string): Promise<string> {
    const real = resolveId(id);
    await this.assertTrashedTopLevel(real);
    try {
      await driveFetch(`${V2_API}/files/${real}`, {
        method: "DELETE",
        headers: { "If-Match": expectedVersion },
      });
    } catch (error) {
      if (error instanceof StorageError && error.code === "CONFLICT") {
        throw new StorageError(
          "CONFLICT",
          "휴지통 항목이 목록을 연 뒤 변경되었습니다",
        );
      }
      throw error;
    }
    return real;
  }

  async emptyTrash(targets: TrashDeleteTarget[]): Promise<EmptyTrashResult> {
    // 사용자가 목록에서 확인한 항목만 제한된 동시성으로 조건부 삭제한다.
    // 그 뒤 추가된 항목은 남고, 복원된 항목은 NOT_FOUND로 건너뛴다.
    const uniqueTargets = [
      ...new Map(targets.map((target) => [target.id, target])).values(),
    ];
    const outcomes = await mapWithConcurrency(
      uniqueTargets,
      TRASH_CONCURRENCY,
      async (target) => {
        try {
          return {
            kind: "deleted" as const,
            fileId: await this.purge(target.id, target.version),
          };
        } catch (error) {
          if (
            error instanceof StorageError &&
            (error.code === "NOT_FOUND" || error.code === "CONFLICT")
          ) {
            return { kind: "skipped" as const };
          }
          console.error("[drive] 휴지통 항목 완전 삭제 실패", {
            fileId: target.id,
            error,
          });
          return { kind: "failed" as const };
        }
      },
    );
    return {
      fileIds: outcomes.flatMap((outcome) =>
        outcome.kind === "deleted" ? [outcome.fileId] : [],
      ),
      skipped: outcomes.filter((outcome) => outcome.kind === "skipped").length,
      failed: outcomes.filter((outcome) => outcome.kind === "failed").length,
    };
  }

  private async downloadable(
    id: string,
  ): Promise<{ real: string; meta: DriveFile }> {
    const real = resolveId(id);
    const metaRes = await driveFetch(
      `${API}/files/${real}?fields=${FILE_FIELDS},parents,trashed`,
    );
    const meta = (await metaRes.json()) as DriveFile & {
      parents?: string[];
      trashed?: boolean;
    };
    await assertInsideRoot(real, meta, { reading: true });
    if (meta.mimeType === FOLDER_MIME) {
      throw new StorageError("BAD_ID", "폴더는 다운로드할 수 없습니다");
    }
    return { real, meta };
  }

  private async downloadResolved(
    real: string,
    meta: DriveFile,
    range?: string,
  ): Promise<DownloadResult> {
    if (isGoogleWorkspacePreviewMime(meta.mimeType)) {
      const params = new URLSearchParams({ mimeType: "application/pdf" });
      const res = await driveFetch(
        `${API}/files/${real}/export?${params.toString()}`,
      );
      if (!res.body) {
        throw new StorageError("UPSTREAM", "구글 문서를 열지 못했습니다");
      }
      const length = res.headers.get("content-length");
      const contentLength = length ? Number(length) : null;
      return {
        stream: res.body as ReadableStream<Uint8Array>,
        name: meta.name.toLowerCase().endsWith(".pdf")
          ? meta.name
          : `${meta.name}.pdf`,
        size: contentLength,
        mimeType: "application/pdf",
        status: 200,
        contentRange: null,
        contentLength,
        acceptRanges: false,
      };
    }
    if (meta.mimeType.startsWith("application/vnd.google-apps.")) {
      throw new StorageError(
        "UPSTREAM",
        "이 구글 파일 형식은 아직 미리보기를 지원하지 않습니다",
      );
    }
    // 드라이브 alt=media는 Range를 그대로 받아 206으로 응답한다 (동영상 탐색).
    const res = await driveFetch(
      `${API}/files/${real}?alt=media`,
      range ? { headers: { Range: range } } : {},
    );
    if (!res.body) {
      throw new StorageError("UPSTREAM", "다운로드 스트림을 열지 못했습니다");
    }
    const contentLength = res.headers.get("content-length");
    return {
      stream: res.body as ReadableStream<Uint8Array>,
      name: meta.name,
      size: meta.size !== undefined ? Number(meta.size) : null,
      mimeType: meta.mimeType || "application/octet-stream",
      status: res.status === 206 ? 206 : 200,
      contentRange: res.headers.get("content-range"),
      contentLength: contentLength ? Number(contentLength) : null,
    };
  }

  async download(id: string, range?: string): Promise<DownloadResult> {
    const { real, meta } = await this.downloadable(id);
    return this.downloadResolved(real, meta, range);
  }

  async preview(id: string, range?: string): Promise<DownloadResult> {
    const { real, meta } = await this.downloadable(id);
    const officeImport = officePreviewImport(meta);
    if (!officeImport) return this.downloadResolved(real, meta, range);

    try {
      return await convertOfficePreview(real, meta, officeImport);
    } catch (error) {
      const isPreviewLimit =
        error instanceof StorageError &&
        error.message.includes("한도를 초과했습니다");
      if (!isPreviewLimit) {
        console.error("[drive] Office 문서 미리보기 변환 실패", {
          fileId: real,
          error,
        });
      }
      const reason = isPreviewLimit
        ? (error as StorageError).message
        : "Google 문서 변환이 완료되지 않았습니다.";
      return createOfficePreviewFallback({ id, name: meta.name, reason });
    }
  }

  async thumbnail(id: string, large = false): Promise<ThumbnailResult | null> {
    const real = resolveId(id);
    const known = knownThumbnailLink(real);
    if (known) {
      const result = await fetchThumbnail(known, large);
      if (result) return result;
      // 주소가 일찍 만료됐을 수 있다 — 아래에서 새로 받는다.
    }
    const response = await driveFetch(
      `${API}/files/${real}?fields=id,name,parents,trashed,thumbnailLink`,
    );
    const { thumbnailLink, ...meta } = (await response.json()) as AncestryMeta & {
      thumbnailLink?: string;
    };
    await assertInsideRoot(real, meta, { reading: true });
    if (!thumbnailLink) return null;
    rememberThumbnailLink(real, thumbnailLink);
    return fetchThumbnail(thumbnailLink, large);
  }

  async replaceContent(
    id: string,
    expectedVersion: string,
    mimeType: string,
    data: ReadableStream<Uint8Array>,
  ): Promise<Entry> {
    if (!expectedVersion || expectedVersion.length > 1024) {
      throw new StorageError("BAD_ID", "잘못된 파일 버전입니다");
    }
    if (!mimeType || mimeType.length > 255 || /[\r\n\0]/.test(mimeType)) {
      throw new StorageError("BAD_ID", "잘못된 파일 형식입니다");
    }
    const real = resolveId(id);
    if (real === rootFolderId()) {
      throw new StorageError("BAD_ID", "루트 폴더는 수정할 수 없습니다");
    }
    const metaResponse = await driveFetch(
      `${API}/files/${real}?fields=id,name,mimeType,parents,trashed`,
    );
    const meta = (await metaResponse.json()) as DriveFile & {
      parents?: string[];
      trashed?: boolean;
    };
    await assertInsideRoot(real, meta);
    if (
      meta.mimeType === FOLDER_MIME ||
      meta.mimeType.startsWith("application/vnd.google-apps.")
    ) {
      throw new StorageError("BAD_ID", "일반 파일이 아닙니다");
    }

    // Drive v3 업로드는 If-Match를 무시한다. 상태 파일·이동과 같은 v2 경로로
    // 조건부 본문 교체를 보내야 오래된 편집이 412(CONFLICT)로 거부된다.
    try {
      const response = await driveFetch(
        `${V2_UPLOAD_API}/files/${real}?uploadType=media&fields=${FILE_FIELDS_V2}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": mimeType,
            "If-Match": expectedVersion,
          },
          body: data,
          duplex: "half",
        } as RequestInit,
      );
      return toEntryV2((await response.json()) as DriveFileV2);
    } catch (error) {
      if (error instanceof StorageError && error.code === "CONFLICT") {
        throw new StorageError(
          "CONFLICT",
          "다른 사람이 먼저 파일을 수정했습니다",
        );
      }
      throw error;
    }
  }

  private async initResumable(
    parent: string,
    name: string,
    mimeType: string,
    size?: number,
    origin?: string,
  ): Promise<string> {
    const token = await accessToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
    };
    // 크기를 미리 알리면 구글이 불일치 업로드를 거부한다.
    if (size !== undefined && size >= 0) {
      headers["X-Upload-Content-Length"] = String(size);
    }
    if (origin) headers["Origin"] = origin;
    const res = await fetch(
      `${UPLOAD_API}/files?uploadType=resumable&fields=${FILE_FIELDS}`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ name, parents: [parent], mimeType }),
      },
    );
    const url = res.headers.get("location");
    if (!res.ok || !url) {
      throw new StorageError(
        "UPSTREAM",
        `업로드 세션을 만들지 못했습니다 (HTTP ${res.status})`,
      );
    }
    return url;
  }

  // UI는 항상 createUploadSession(direct)을 쓴다. 이 경로는 어댑터 계약을 채우고
  // API를 직접 호출하는 클라이언트(curl 등)를 위한 서버 경유 폴백이다.
  async upload(
    parentId: string,
    name: string,
    mimeType: string,
    data: ReadableStream<Uint8Array>,
  ): Promise<Entry> {
    const clean = assertUserName(name);
    const parent = resolveId(parentId);
    await assertInsideRoot(parent);
    await assertNameFree(parent, clean);
    const sessionUrl = await this.initResumable(parent, clean, mimeType);
    const put = await fetch(sessionUrl, {
      method: "PUT",
      headers: { "Content-Type": mimeType },
      body: data,
      // Node fetch(undici)는 스트림 본문에 duplex 지정이 필수
      duplex: "half",
    } as RequestInit);
    if (!put.ok) {
      throw new StorageError(
        "UPSTREAM",
        `드라이브 업로드에 실패했습니다 (HTTP ${put.status})`,
      );
    }
    const file = (await put.json()) as DriveFile;
    return toEntry(file);
  }

  async uploadTemporary(
    name: string,
    mimeType: string,
    data: ReadableStream<Uint8Array>,
  ): Promise<Entry> {
    assertUserName(name);
    const temporaryName = `${TEMPORARY_FILE_PREFIX}${randomUUID()}`;
    const sessionUrl = await this.initResumable(
      rootFolderId(),
      temporaryName,
      mimeType,
    );
    const put = await fetch(sessionUrl, {
      method: "PUT",
      headers: { "Content-Type": mimeType },
      body: data,
      duplex: "half",
    } as RequestInit);
    if (!put.ok) {
      throw new StorageError(
        "UPSTREAM",
        `드라이브 업로드에 실패했습니다 (HTTP ${put.status})`,
      );
    }
    return toEntry((await put.json()) as DriveFile);
  }

  async promoteTemporary(id: string, name: string): Promise<Entry> {
    const real = resolveId(id);
    const clean = assertUserName(name);
    const response = await driveFetch(
      `${API}/files/${real}?fields=${FILE_FIELDS},parents,trashed`,
    );
    const meta = (await response.json()) as DriveFile;
    await assertInsideRoot(real, meta);
    if (
      meta.parents?.[0] !== rootFolderId() ||
      !meta.name.startsWith(TEMPORARY_FILE_PREFIX)
    ) {
      throw new StorageError("BAD_ID", "간이 링크 파일이 아닙니다");
    }
    await assertNameFree(rootFolderId(), clean);
    const renamed = await driveFetch(
      `${API}/files/${real}?fields=${FILE_FIELDS}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ name: clean }),
      },
    );
    return toEntry((await renamed.json()) as DriveFile);
  }

  async deleteTemporary(id: string): Promise<void> {
    const real = resolveId(id);
    const response = await driveFetch(
      `${API}/files/${real}?fields=id,name,parents,trashed`,
    );
    const meta = (await response.json()) as DriveFile;
    await assertInsideRoot(real, meta);
    if (
      meta.parents?.[0] !== rootFolderId() ||
      !meta.name.startsWith(TEMPORARY_FILE_PREFIX)
    ) {
      throw new StorageError("BAD_ID", "간이 링크 파일이 아닙니다");
    }
    await driveFetch(`${API}/files/${real}`, { method: "DELETE" });
  }

  async listTemporary(): Promise<Entry[]> {
    const files: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        q: `'${rootFolderId()}' in parents and name contains '${escapeQuery(TEMPORARY_FILE_PREFIX)}' and trashed=false`,
        fields: `nextPageToken,files(${FILE_FIELDS})`,
        pageSize: "1000",
      });
      if (pageToken) params.set("pageToken", pageToken);
      const response = await driveFetch(`${API}/files?${params}`);
      const body = (await response.json()) as {
        files?: DriveFile[];
        nextPageToken?: string;
      };
      files.push(...(body.files ?? []));
      pageToken = body.nextPageToken;
    } while (pageToken);
    return files
      .filter(
        (file) =>
          file.mimeType !== FOLDER_MIME &&
          file.name.startsWith(TEMPORARY_FILE_PREFIX),
      )
      .map((file) => toEntry(file));
  }

  async createUploadSession(
    parentId: string,
    name: string,
    mimeType: string,
    size: number,
    origin: string,
  ): Promise<UploadSession> {
    const clean = assertUserName(name);
    const parent = resolveId(parentId);
    // 두 확인은 서로 기다릴 필요가 없다(#42). 다만 경계 밖 폴더의 이름 존재 여부가
    // 새지 않도록 경계 검사의 답을 먼저 따른다.
    const nameFree = assertNameFree(parent, clean);
    nameFree.catch(() => undefined);
    await assertInsideRoot(parent);
    await nameFree;
    const url = await this.initResumable(parent, clean, mimeType, size, origin);
    return { mode: "direct", url };
  }

  async createTemporaryUploadSession(
    name: string,
    mimeType: string,
    size: number,
    origin: string,
  ): Promise<UploadSession> {
    assertUserName(name);
    const temporaryName = `${TEMPORARY_FILE_PREFIX}${randomUUID()}`;
    const url = await this.initResumable(
      rootFolderId(),
      temporaryName,
      mimeType,
      size,
      origin,
    );
    return { mode: "direct", url };
  }

  async createPermission(
    id: string,
    email: string,
    role: ShareRole,
    options: CreatePermissionOptions = {},
  ): Promise<StoragePermission> {
    const fileId = resolveId(id);
    assertNotRootShareTarget(fileId);
    await assertInsideRoot(fileId);
    await assertNoPermissionForEmail(fileId, email);
    const params = new URLSearchParams({
      fields: "id,type,emailAddress,role,permissionDetails(inherited)",
      sendNotificationEmail: String(options.sendNotificationEmail === true),
      supportsAllDrives: "true",
    });
    const response = await driveFetch(
      `${API}/files/${fileId}/permissions?${params}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({
          type: "user",
          role,
          emailAddress: email,
        }),
      },
    );
    return toStoragePermission((await response.json()) as DrivePermission);
  }

  async updatePermission(
    id: string,
    permissionId: string,
    role: ShareRole,
  ): Promise<StoragePermission> {
    const fileId = resolveId(id);
    assertNotRootShareTarget(fileId);
    await assertInsideRoot(fileId);
    await getDirectPermission(fileId, permissionId);
    const params = new URLSearchParams({
      fields: "id,type,emailAddress,role,permissionDetails(inherited)",
      supportsAllDrives: "true",
    });
    const response = await driveFetch(
      `${API}/files/${fileId}/permissions/${permissionIdPath(permissionId)}?${params}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ role }),
      },
    );
    return toStoragePermission((await response.json()) as DrivePermission);
  }

  async deletePermission(id: string, permissionId: string): Promise<void> {
    const fileId = resolveId(id);
    await assertInsideRoot(fileId);
    await getDirectPermission(fileId, permissionId);
    await driveFetch(
      `${API}/files/${fileId}/permissions/${permissionIdPath(permissionId)}?supportsAllDrives=true`,
      { method: "DELETE" },
    );
  }

  async findPermissionByEmail(
    id: string,
    email: string,
  ): Promise<StoragePermission | null> {
    const fileId = resolveId(id);
    assertNotRootShareTarget(fileId);
    await assertInsideRoot(fileId);
    return findDirectPermissionForEmail(fileId, email);
  }

  async deleteTrackedPermission(
    id: string,
    permissionId: string,
  ): Promise<void> {
    const fileId = resolveId(id);
    try {
      const permission = await getDirectPermission(fileId, permissionId);
      await driveFetch(
        `${API}/files/${fileId}/permissions/${permissionIdPath(permission.permissionId)}?supportsAllDrives=true`,
        { method: "DELETE" },
      );
    } catch (error) {
      // 장부에 기록된 권한의 회수는 파일/권한이 먼저 사라졌다면 완료된 것으로 본다.
      if (!(error instanceof StorageError && error.code === "NOT_FOUND")) {
        throw error;
      }
    }
  }

  // --- 앱 상태 파일 (.sharedesk/*.json) ---

  async readState<T>(name: string): Promise<T | null> {
    const clean = assertValidName(name);
    const id = await findStateFile(clean);
    if (!id) return null;
    let text: string;
    try {
      text = await (await driveFetch(`${API}/files/${id}?alt=media`)).text();
    } catch (e) {
      // 캐시된 id가 죽었을 수 있다(주인이 드라이브에서 지웠거나 휴지통으로 옮김).
      // 캐시를 버리고 한 번 다시 찾아본 뒤, 그래도 없으면 "파일 없음"으로 취급한다.
      if (e instanceof StorageError && e.code === "NOT_FOUND") {
        forgetStateFile(clean);
        const retryId = await findStateFile(clean);
        if (!retryId) return null;
        text = await (
          await driveFetch(`${API}/files/${retryId}?alt=media`)
        ).text();
      } else {
        throw e;
      }
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new StorageError("UPSTREAM", `${clean}이 손상되었습니다`);
    }
  }

  async readStateVersioned<T>(
    name: string,
    hint?: { version: string; value: T },
  ): Promise<StateRead<T>> {
    const clean = assertValidName(name);
    let found = await locateStateFile(clean);
    if (!found) return { value: null, version: null };
    let result: StateRead<T>;
    const read = async ({
      id: fileId,
      etag: knownEtag,
    }: NonNullable<typeof found>): Promise<StateRead<T>> => {
      // Drive v3의 media 응답에는 ETag가 없다. v2 파일 메타데이터의 ETag를 먼저
      // 읽은 뒤 본문을 읽으면, 그 사이 쓰기가 끼어도 이후 If-Match가 안전하게 실패한다.
      const etag =
        knownEtag ??
        (
          (await (
            await driveFetch(`${V2_API}/files/${fileId}?fields=etag`)
          ).json()) as { etag?: string }
        ).etag;
      if (!etag) {
        throw new StorageError(
          "UPSTREAM",
          "구글 드라이브가 상태 파일 버전을 보내지 않았습니다",
        );
      }
      // 호출자가 이미 이 버전의 값을 들고 있으면 본문 다운로드를 생략한다.
      if (hint && hint.version === etag) {
        return { value: hint.value, version: etag };
      }
      const response = await driveFetch(`${API}/files/${fileId}?alt=media`);
      try {
        return {
          value: JSON.parse(await response.text()) as T,
          version: etag,
        };
      } catch {
        throw new StorageError("UPSTREAM", `${clean}이 손상되었습니다`);
      }
    };
    try {
      result = await read(found);
    } catch (e) {
      if (!(e instanceof StorageError) || e.code !== "NOT_FOUND") throw e;
      forgetStateFile(clean);
      found = await locateStateFile(clean);
      if (!found) return { value: null, version: null };
      result = await read(found);
    }
    return result;
  }

  async writeState(name: string, value: unknown): Promise<void> {
    const clean = assertValidName(name);
    const body = JSON.stringify(value, null, 2);
    const write = async (id: string) =>
      driveFetch(`${UPLOAD_API}/files/${id}?uploadType=media`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body,
      });

    let id = await findStateFile(clean);
    if (!id) {
      const created = await createStateFile(clean, body);
      if (created.created) return;
      id = created.id;
      await write(id);
      return;
    }
    try {
      await write(id);
    } catch (e) {
      if (e instanceof StorageError && e.code === "NOT_FOUND") {
        forgetStateFile(clean);
        const found = await findStateFile(clean);
        const created = found ? null : await createStateFile(clean, body);
        if (created?.created) return;
        const retryId = found ?? created!.id;
        await write(retryId);
        return;
      }
      throw e;
    }
  }

  async compareAndSwapState(
    name: string,
    value: unknown,
    expectedVersion: string | null,
  ): Promise<string | null> {
    const clean = assertValidName(name);
    const body = JSON.stringify(value, null, 2);
    let id = await findStateFile(clean);
    if (expectedVersion === null) {
      if (id) throw conflictError();
      const created = await createStateFile(clean, body);
      if (!created.created) throw conflictError();
      id = created.id;
      const metadata = await driveFetch(`${V2_API}/files/${id}?fields=etag`);
      return ((await metadata.json()) as { etag?: string }).etag ?? null;
    }
    if (!id) throw conflictError();
    try {
      // v3 업로드 엔드포인트는 If-Match를 조용히 무시한다(scripts/verify-ifmatch.mjs로
      // 실측). 조건부 쓰기가 실제로 집행되는 곳은 v2 업로드뿐이다.
      // 응답에서 새 ETag를 받아 돌려주면 호출자가 재읽기 없이 캐시를 이어간다.
      const res = await driveFetch(
        `${V2_UPLOAD_API}/files/${id}?uploadType=media&fields=etag`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json; charset=UTF-8",
            "If-Match": expectedVersion,
          },
          body,
        },
      );
      return ((await res.json()) as { etag?: string }).etag ?? null;
    } catch (e) {
      if (e instanceof StorageError && e.code === "NOT_FOUND") {
        forgetStateFile(clean);
        throw conflictError();
      }
      throw e;
    }
  }
}
