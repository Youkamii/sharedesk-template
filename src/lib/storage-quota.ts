import { randomUUID } from "node:crypto";
import {
  publicFolderAtFolderId,
  type PublicFolder,
} from "@/lib/public-folders";
import { getAdapter } from "@/lib/storage";
import { currentSpaceFolderId } from "@/lib/space-store";
import {
  StorageError,
  type Entry,
  type StateRead,
  type StorageUsage,
} from "@/lib/storage/types";
import { getDeskSettings, type DeskSettings } from "@/lib/users";

const FILE = "upload-reservations.json";
const MAX_RESERVATIONS = 500;
const PROXY_RESERVATION_TTL_MS = 60 * 60 * 1000;
const DIRECT_RESERVATION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 6;
const MAX_COMPLETED_UPLOADS = 1_000;

// 공개 폴더(#10)의 외부인 업로드가 쓰는 합성 userId 접두사. 예약 정산이
// userId 일치를 요구하므로 세션 없는 업로드에 이 규약을 쓴다.
export const PUBLIC_UPLOADER_PREFIX = "public:";
// 무세션 외부인이 예약만 쌓아 데스크 전역 자원(MAX_RESERVATIONS·예약
// 바이트)을 잠식하지 못하게, 공개 업로드는 폴더당 동시 예약을 좁게 묶는다.
const MAX_PUBLIC_RESERVATIONS_PER_FOLDER = 4;

export interface UploadReservation {
  id: string;
  userId: string;
  parentId: string;
  // 대상이 등록된 공개 폴더면 그 등록 id — 폴더별 상한 합산의 스코프다.
  // parentId 문자열 대조는 대소문자 무시 FS에서 같은 폴더를 가리키는 두
  // 표기를 서로 다른 폴더로 세므로(#10 리뷰), 합산은 이 값으로만 한다.
  publicFolderId: string | null;
  name: string;
  size: number;
  transport: "direct" | "proxy";
  claimedAt: string | null;
  expiresAt: string;
  // 예약을 만든 시각(#16 C-1). expiresAt은 하트비트로 늘어나 생성 시각을 알 수
  // 없다 — 직행 완료가 가리키는 파일이 이 예약 뒤에 생겼는지 가르는 데 쓴다.
  // 필드 도입 전 예약은 null.
  createdAt: string | null;
}

interface ReservationFile {
  version: 3;
  reservations: UploadReservation[];
  // fileId 필드에는 Entry.layoutKey(파일 identity)를 담는다 — local의 id는
  // 경로 기반이라, 삭제 후 같은 이름으로 다시 올리면 24시간 안에 id가
  // 겹쳐 새 업로드가 "이미 완료 처리"로 오인된다(#10 리뷰). identity는
  // 재생성 시 달라지므로 정확히 "같은 물리 파일의 이중 완료"만 막는다.
  completedUploads: Array<{ fileId: string; expiresAt: string }>;
}

// 예약 장부의 마지막 값(#42). 저장소는 버전만 확인해 그대로면 본문을 다시 보내지
// 않는다. 값이 옳은지는 늘 저장소의 버전이 정하므로 오래된 캐시도 안전하다.
const ledgers = new Map<string, { version: string; value: ReservationFile }>();

async function readLedger(): Promise<StateRead<ReservationFile>> {
  const key = currentSpaceFolderId() ?? "";
  const state = await getAdapter().readStateVersioned<ReservationFile>(
    FILE,
    ledgers.get(key),
  );
  if (state.version && state.value) {
    ledgers.set(key, { version: state.version, value: state.value });
  }
  return state;
}

// 다른 업로드와 장부가 겹쳤을 때 잠깐 어긋나게 쉰다 — 곧바로 다시 읽으면 또 겹친다.
function waitForLedger(attempt: number): Promise<void> {
  return new Promise((resolve) =>
    setTimeout(resolve, Math.random() * 150 * (attempt + 1)),
  );
}

// 끝내 겹쳤을 때. 파일이 잘못된 게 아니므로 CONFLICT(409)로 답하지 않는다 —
// 화면은 409를 영구 실패로 보고 이어받기 기록을 지운다.
const ledgerBusy = () =>
  new StorageError("UPSTREAM", "업로드가 몰려 처리하지 못했습니다. 다시 시도해 주세요");

async function writeLedger(
  value: ReservationFile,
  expectedVersion: string | null,
): Promise<void> {
  const version = await getAdapter().compareAndSwapState(
    FILE,
    value,
    expectedVersion,
  );
  if (version) ledgers.set(currentSpaceFolderId() ?? "", { version, value });
}

export interface StorageStatus extends StorageUsage {
  maxUploadBytes: number | null;
  deskStorageLimitBytes: number | null;
  reservedBytes: number;
}

function normalize(value: unknown, now = Date.now()): ReservationFile {
  const raw = value as {
    reservations?: unknown;
    completedUploads?: unknown;
  } | null;
  const reservations = Array.isArray(raw?.reservations)
    ? raw.reservations
        .filter((item): item is UploadReservation => {
          const entry = item as UploadReservation | null;
          return (
            !!entry &&
            typeof entry.id === "string" &&
            typeof entry.userId === "string" &&
            typeof entry.parentId === "string" &&
            // 필드 도입 전 예약(undefined)도 유효 — null로 정규화한다.
            (entry.publicFolderId == null ||
              typeof entry.publicFolderId === "string") &&
            typeof entry.name === "string" &&
            Number.isSafeInteger(entry.size) &&
            entry.size >= 0 &&
            (entry.transport === "direct" || entry.transport === "proxy") &&
            (entry.claimedAt === null ||
              (typeof entry.claimedAt === "string" &&
                Number.isFinite(Date.parse(entry.claimedAt)))) &&
            typeof entry.expiresAt === "string" &&
            Date.parse(entry.expiresAt) > now
          );
        })
        .map((entry) => ({
          ...entry,
          publicFolderId: entry.publicFolderId ?? null,
          createdAt:
            typeof entry.createdAt === "string" &&
            Number.isFinite(Date.parse(entry.createdAt))
              ? entry.createdAt
              : null,
        }))
        .slice(0, MAX_RESERVATIONS)
    : [];
  const completedUploads = Array.isArray(raw?.completedUploads)
    ? raw.completedUploads
        .filter((item): item is { fileId: string; expiresAt: string } => {
          const completed = item as {
            fileId?: unknown;
            expiresAt?: unknown;
          } | null;
          return (
            !!completed &&
            typeof completed.fileId === "string" &&
            completed.fileId.length > 0 &&
            typeof completed.expiresAt === "string" &&
            Date.parse(completed.expiresAt) > now
          );
        })
        .slice(-MAX_COMPLETED_UPLOADS)
    : [];
  return { version: 3, reservations, completedUploads };
}

function reservationTtl(transport: UploadReservation["transport"]): number {
  return transport === "direct"
    ? DIRECT_RESERVATION_TTL_MS
    : PROXY_RESERVATION_TTL_MS;
}

// 공개 폴더의 폴더별 상한 판정. 초과 사유 문구를 돌려주고, 통과면 null.
// reserveUpload의 CAS 루프 안에서 시도마다 호출된다.
async function publicFolderLimitError(
  listChildren: () => Promise<Entry[]>,
  folder: PublicFolder,
  reservations: UploadReservation[],
  input: { userId: string },
  size: number,
): Promise<string | null> {
  // 합산 스코프는 등록 id — parentId 문자열이 아니라 폴더 실체 기준이라
  // 대소문자 변형 id로 들어온 동시 예약도 같은 폴더로 합산된다.
  const parentReservations = reservations.filter(
    (reservation) => reservation.publicFolderId === folder.id,
  );
  // 무세션 외부인은 폴더당 동시 예약을 좁게 묶는다 — 큰 size를 선언만
  // 하고 본문을 흘리지 않는 방식으로 데스크 전역 예약 자원을 잠식하는
  // 것을 막는다. 멤버 업로드는 세션 userId라 이 상한을 받지 않는다.
  if (input.userId.startsWith(PUBLIC_UPLOADER_PREFIX)) {
    const publicActive = parentReservations.filter((reservation) =>
      reservation.userId.startsWith(PUBLIC_UPLOADER_PREFIX),
    ).length;
    if (publicActive >= MAX_PUBLIC_RESERVATIONS_PER_FOLDER) {
      return "공개 폴더에 진행 중인 업로드가 많습니다. 잠시 후 다시 시도해 주세요";
    }
  }
  if (folder.maxFiles === null && folder.maxTotalBytes === null) return null;
  const children = await listChildren();
  if (folder.maxFiles !== null) {
    const usedFiles = children.filter((child) => !child.isFolder).length;
    if (usedFiles + parentReservations.length + 1 > folder.maxFiles) {
      return "공개 폴더의 파일 개수 한도를 넘었습니다";
    }
  }
  if (folder.maxTotalBytes !== null) {
    const usedBytes = children.reduce(
      (total, child) => total + (child.size ?? 0),
      0,
    );
    const reservedBytes = parentReservations.reduce(
      (total, reservation) => total + reservation.size,
      0,
    );
    if (usedBytes + reservedBytes + size > folder.maxTotalBytes) {
      return "공개 폴더의 저장 용량 한도를 넘었습니다";
    }
  }
  return null;
}

function validateSize(
  size: unknown,
  settings: DeskSettings,
  enforceMaxUpload: boolean,
): number {
  if (!Number.isSafeInteger(size) || (size as number) < 0) {
    throw new StorageError("BAD_ID", "파일 크기를 확인해 주세요");
  }
  const bytes = size as number;
  if (
    enforceMaxUpload &&
    settings.maxUploadBytes !== null &&
    bytes > settings.maxUploadBytes
  ) {
    throw new StorageError(
      "CONFLICT",
      "한 번에 올릴 수 있는 파일 크기를 넘었습니다",
    );
  }
  return bytes;
}

async function readUsage(measure = true) {
  const state = await readLedger();
  const usedBytes = measure
    ? (await getAdapter().getStorageUsage()).deskUsedBytes
    : 0;
  return { state, usedBytes };
}

export type UploadReserveResult =
  | { ok: true; id: string | null }
  | { ok: false; error: StorageError };

export async function reserveUpload(input: {
  userId: string;
  parentId: string;
  name: string;
  size: unknown;
  transport: UploadReservation["transport"];
  enforceMaxUpload?: boolean;
}): Promise<string | null> {
  const [result] = await reserveUploads({ ...input, files: [input] });
  if (!result.ok) throw result.error;
  return result.id;
}

/**
 * 여러 파일을 장부 쓰기 한 번으로 예약한다(#42). 파일마다 따로 예약하면 상태 읽기·
 * 용량 집계·쓰기를 파일 수만큼 되풀이한다. 한도에 걸린 파일만 거부하고 나머지는
 * 예약하며, 결과는 files와 같은 순서다.
 */
export async function reserveUploads(input: {
  userId: string;
  files: Array<{ parentId: string; name: string; size: unknown }>;
  transport: UploadReservation["transport"];
  enforceMaxUpload?: boolean;
}): Promise<UploadReserveResult[]> {
  // 공개 폴더(#10)의 폴더별 상한은 여기서 무조건 집행한다 — 외부인 공개
  // 라우트든 멤버의 기존 업로드 라우트든 같은 parentId면 같은 계약이다.
  // (drive/content의 .txt 증가분 예약은 parentId가 파일 id라 여기 걸리지
  // 않는다 — 총 용량 판정은 그 라우트가 목적 폴더를 찾아 직접 한다.)
  const parentIds = [...new Set(input.files.map((file) => file.parentId))];
  // 장부를 쓰던 데스크면 설정을 읽는 동안 장부와 사용량도 미리 읽는다. 장부 버전을
  // 사용량보다 먼저 읽는 순서는 같아서, 그 사이의 변화는 아래 CAS가 걸러 낸다.
  let early = ledgers.has(currentSpaceFolderId() ?? "") ? readUsage() : null;
  early?.catch(() => undefined);
  const [settings, folders] = await Promise.all([
    getDeskSettings({ fresh: true }),
    Promise.all(parentIds.map((id) => publicFolderAtFolderId(id))),
  ]);
  const publicFolders = new Map(
    parentIds.map((id, index) => [id, folders[index]] as const),
  );

  const results: UploadReserveResult[] = input.files.map(() => ({
    ok: true,
    id: null,
  }));
  const wanted: Array<{
    index: number;
    parentId: string;
    name: string;
    size: number;
    publicFolder: PublicFolder | null;
  }> = [];
  input.files.forEach((file, index) => {
    const publicFolder = publicFolders.get(file.parentId) ?? null;
    try {
      const size = validateSize(
        file.size,
        settings,
        input.enforceMaxUpload !== false,
      );
      if (
        publicFolder?.maxFileBytes != null &&
        size > publicFolder.maxFileBytes
      ) {
        throw new StorageError(
          "CONFLICT",
          "공개 폴더의 파일 크기 한도를 넘었습니다",
        );
      }
      // 데스크 한도도 폴더 상한도 없으면 예약할 것이 없다. 공개 폴더는 상한이
      // 전부 비어 있어도 예약을 만들어 동시 업로드 남용(아래 폴더당 상한)을
      // 계속 추적한다.
      if (settings.deskStorageLimitBytes === null && !publicFolder) return;
      wanted.push({
        index,
        parentId: file.parentId,
        // 저장 어댑터(assertUserName)는 이름을 trim해 저장한다 — 예약에도 같은
        // 형태를 담아야 완료 검사(entry.name 대조)가 앞뒤 공백 때문에 저장 성공
        // 후 409를 내는 일이 없다(#10 리뷰).
        name: file.name.trim(),
        size,
        publicFolder,
      });
    } catch (error) {
      if (!(error instanceof StorageError)) throw error;
      results[index] = { ok: false, error };
    }
  });
  if (wanted.length === 0) return results;

  const adapter = getAdapter();
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    // 예약 장부를 먼저 읽고 실제 사용량을 확인한 뒤 그 버전으로 CAS한다.
    // 사이에 다른 업로드가 예약을 끝내면 CAS가 충돌해 새 사용량부터 다시 읽는다.
    const { state, usedBytes } = await (early ??
      readUsage(settings.deskStorageLimitBytes !== null));
    early = null;
    const file = normalize(state.value);
    // 폴더 사용량은 매 시도마다 다시 실측한다(직계 합산 — 평평 유지
    // 전제). 데스크 전역 판정과 같은 원자성: 다른 업로드가 예약을
    // 끝내면 장부 CAS가 충돌해 새 실측부터 다시 읽는다. upload 완료와
    // finish 사이의 한순간은 파일·예약이 이중으로 세어질 수 있는데,
    // 상한을 넘겨 통과시키는 방향이 아니라 일시적으로 더 엄격해지는
    // 방향이라 그대로 둔다.
    const children = new Map<string, Promise<Entry[]>>();
    const listChildren = (parentId: string) => {
      const known = children.get(parentId);
      if (known) return known;
      const listing = adapter.list(parentId);
      children.set(parentId, listing);
      return listing;
    };
    // 앞 파일의 예약을 더해 가며 판정한다 — 묶음 전체가 한도를 넘지 못한다.
    const reservations = [...file.reservations];
    const attemptResults = new Map<number, UploadReserveResult>();
    let rejectedAny = false;
    for (const item of wanted) {
      let rejected: string | null = null;
      if (settings.deskStorageLimitBytes !== null) {
        const reservedBytes = reservations.reduce(
          (total, reservation) => total + reservation.size,
          0,
        );
        if (
          usedBytes + reservedBytes + item.size >
          settings.deskStorageLimitBytes
        ) {
          rejected = "이 데스크에 남은 저장 용량이 부족합니다";
        }
      }
      if (!rejected && item.publicFolder) {
        rejected = await publicFolderLimitError(
          () => listChildren(item.parentId),
          item.publicFolder,
          reservations,
          input,
          item.size,
        );
      }
      if (!rejected && reservations.length >= MAX_RESERVATIONS) {
        rejected = "진행 중인 업로드가 너무 많습니다. 잠시 후 다시 시도해 주세요";
      }
      if (rejected) {
        rejectedAny = true;
        attemptResults.set(item.index, {
          ok: false,
          error: new StorageError("CONFLICT", rejected),
        });
        continue;
      }
      const id = randomUUID();
      reservations.push({
        id,
        userId: input.userId,
        parentId: item.parentId,
        publicFolderId: item.publicFolder?.id ?? null,
        name: item.name,
        size: item.size,
        transport: input.transport,
        claimedAt: null,
        expiresAt: new Date(
          Date.now() + reservationTtl(input.transport),
        ).toISOString(),
        createdAt: new Date().toISOString(),
      });
      attemptResults.set(item.index, { ok: true, id });
    }
    // 거부는 판정하는 동안 장부가 그대로였을 때만 확정한다.
    if (rejectedAny && (await readLedger()).version !== state.version) {
      await waitForLedger(attempt);
      continue;
    }
    if (reservations.length > file.reservations.length) {
      try {
        await writeLedger(
          { version: 3, reservations, completedUploads: file.completedUploads },
          state.version,
        );
      } catch (error) {
        if (!(error instanceof StorageError) || error.code !== "CONFLICT") {
          throw error;
        }
        await waitForLedger(attempt);
        continue;
      }
    }
    for (const [index, result] of attemptResults) results[index] = result;
    return results;
  }
  throw ledgerBusy();
}

export async function claimUploadReservation(
  id: string,
  userId: string,
  expected: {
    parentId: string;
    name: string;
    size: number;
    transport: UploadReservation["transport"];
  },
): Promise<UploadReservation | null> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const state = await readLedger();
    const file = normalize(state.value);
    const reservation = file.reservations.find(
      (item) => item.id === id && item.userId === userId,
    );
    if (
      !reservation ||
      reservation.claimedAt !== null ||
      reservation.parentId !== expected.parentId ||
      // 예약 저장 시점에 trim했으므로 대조도 같은 형태로.
      reservation.name !== expected.name.trim() ||
      reservation.size !== expected.size ||
      reservation.transport !== expected.transport
    ) {
      return null;
    }
    const claimed: UploadReservation = {
      ...reservation,
      claimedAt: new Date().toISOString(),
      expiresAt: new Date(
        Date.now() + reservationTtl(reservation.transport),
      ).toISOString(),
    };
    try {
      await writeLedger(
        {
          version: 3,
          reservations: file.reservations.map((item) =>
            item.id === id ? claimed : item,
          ),
          completedUploads: file.completedUploads,
        } satisfies ReservationFile,
        state.version,
      );
      return claimed;
    } catch (error) {
      if (!(error instanceof StorageError) || error.code !== "CONFLICT") {
        throw error;
      }
    }
  }
  throw new StorageError("CONFLICT", "업로드 예약을 다시 시도해 주세요");
}

export async function renewUploadReservation(
  id: string,
  userId: string,
): Promise<boolean> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const state = await readLedger();
    const file = normalize(state.value);
    const reservation = file.reservations.find(
      (item) =>
        item.id === id &&
        item.userId === userId &&
        item.transport === "direct" &&
        item.claimedAt === null,
    );
    if (!reservation) return false;
    try {
      await writeLedger(
        {
          version: 3,
          reservations: file.reservations.map((item) =>
            item.id === id
              ? {
                  ...item,
                  expiresAt: new Date(
                    Date.now() + DIRECT_RESERVATION_TTL_MS,
                  ).toISOString(),
                }
              : item,
          ),
          completedUploads: file.completedUploads,
        } satisfies ReservationFile,
        state.version,
      );
      return true;
    } catch (error) {
      if (!(error instanceof StorageError) || error.code !== "CONFLICT") {
        throw error;
      }
    }
  }
  throw new StorageError("CONFLICT", "업로드 예약 갱신을 다시 시도해 주세요");
}

export async function getUploadReservations(
  ids: string[],
  userId: string,
): Promise<Map<string, UploadReservation>> {
  const wanted = new Set(ids.filter(Boolean));
  if (wanted.size === 0) return new Map();
  return new Map(
    normalize((await readLedger()).value)
      .reservations.filter(
        (reservation) =>
          wanted.has(reservation.id) && reservation.userId === userId,
      )
      .map((reservation) => [reservation.id, reservation]),
  );
}

export async function finishUploadReservation(
  id: string | null,
  userId: string,
  entry?: Entry,
  options: { ignoreEntryName?: boolean } = {},
): Promise<boolean> {
  if (!id) return true;
  const [result] = await finishUploadReservations([{ id, entry }], userId, options);
  if (result instanceof StorageError) throw result;
  return result;
}

/**
 * 여러 예약을 장부 쓰기 한 번으로 마친다(#42). 결과는 items와 같은 순서 —
 * true 완료, false 예약 없음, StorageError 파일이 예약과 맞지 않음.
 * unclaimedOnly: 다른 요청이 이미 선점한 예약은 없는 것으로 본다.
 */
export async function finishUploadReservations(
  items: Array<{ id: string; entry?: Entry }>,
  userId: string,
  options: { ignoreEntryName?: boolean; unclaimedOnly?: boolean } = {},
): Promise<Array<boolean | StorageError>> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const state = await readLedger();
    const file = normalize(state.value);
    let { reservations, completedUploads } = file;
    const results = items.map(({ id, entry }): boolean | StorageError => {
      const reservation = reservations.find(
        (item) =>
          item.id === id &&
          item.userId === userId &&
          (options.unclaimedOnly !== true || item.claimedAt === null),
      );
      if (!reservation) return false;
      if (entry) {
        if (
          entry.isFolder ||
          entry.size === null ||
          entry.size !== reservation.size ||
          (options.ignoreEntryName !== true && entry.name !== reservation.name)
        ) {
          return new StorageError(
            "CONFLICT",
            "업로드된 파일 정보가 일치하지 않습니다",
          );
        }
        if (
          completedUploads.some(
            (completed) => completed.fileId === entry.layoutKey,
          )
        ) {
          return new StorageError(
            "CONFLICT",
            "이미 완료 처리한 업로드 파일입니다",
          );
        }
        completedUploads = [
          ...completedUploads,
          {
            // 경로 기반 id가 아니라 파일 identity — 같은 이름으로 다시
            // 올린 새 파일이 옛 완료 기록에 걸리지 않는다.
            fileId: entry.layoutKey,
            expiresAt: new Date(
              Date.now() + DIRECT_RESERVATION_TTL_MS,
            ).toISOString(),
          },
        ].slice(-MAX_COMPLETED_UPLOADS);
      }
      reservations = reservations.filter((item) => item.id !== id);
      return true;
    });
    if (!results.includes(true)) return results;
    try {
      await writeLedger(
        { version: 3, reservations, completedUploads },
        state.version,
      );
      return results;
    } catch (error) {
      if (!(error instanceof StorageError) || error.code !== "CONFLICT") throw error;
      await waitForLedger(attempt);
    }
  }
  throw ledgerBusy();
}

export async function getStorageStatus(fresh = false): Promise<StorageStatus> {
  const [settings, usage, reservationState] = await Promise.all([
    getDeskSettings({ fresh }),
    getAdapter().getStorageUsage(),
    getAdapter().readState<ReservationFile>(FILE),
  ]);
  const reservedBytes = normalize(reservationState).reservations.reduce(
    (total, reservation) => total + reservation.size,
    0,
  );
  return {
    ...usage,
    maxUploadBytes: settings.maxUploadBytes,
    deskStorageLimitBytes: settings.deskStorageLimitBytes,
    reservedBytes,
  };
}

export function parseUploadContentLength(value: string | null): number {
  if (value === null || !/^\d+$/.test(value)) {
    throw new StorageError("BAD_ID", "파일 크기를 확인해 주세요");
  }
  const size = Number(value);
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new StorageError("BAD_ID", "파일 크기를 확인해 주세요");
  }
  return size;
}

// 프록시 업로드는 Content-Length만 예약하고 더 큰 chunked 본문을 흘리면
// 용량 제한을 우회할 수 있다. 저장소에 전달되는 스트림 자체를 선언 크기에 묶는다.
export function exactSizeUploadStream(
  body: ReadableStream<Uint8Array>,
  expectedSize: number,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let received = 0;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    reader.releaseLock();
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const chunk = await reader.read();
        if (chunk.done) {
          release();
          if (received !== expectedSize) {
            controller.error(
              new StorageError("CONFLICT", "업로드된 파일 크기가 일치하지 않습니다"),
            );
          } else {
            controller.close();
          }
          return;
        }
        received += chunk.value.byteLength;
        if (received > expectedSize) {
          await reader.cancel("upload size mismatch").catch(() => undefined);
          release();
          controller.error(
            new StorageError("CONFLICT", "업로드된 파일 크기가 일치하지 않습니다"),
          );
          return;
        }
        controller.enqueue(chunk.value);
      } catch (error) {
        release();
        controller.error(error);
      }
    },
    async cancel(reason) {
      await reader.cancel(reason).catch(() => undefined);
      release();
    },
  });
}

export function uploadLimitError(
  size: unknown,
  settings: Pick<DeskSettings, "maxUploadBytes">,
): string | null {
  if (!Number.isSafeInteger(size) || (size as number) < 0) {
    return "파일 크기를 확인해 주세요";
  }
  return settings.maxUploadBytes !== null &&
    (size as number) > settings.maxUploadBytes
    ? "한 번에 올릴 수 있는 파일 크기를 넘었습니다"
    : null;
}
