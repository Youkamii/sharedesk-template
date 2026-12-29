import { randomUUID } from "node:crypto";
import { parseLocale, type Locale } from "@/lib/i18n";
import { parseNickname } from "@/lib/nickname";
import { processShared } from "@/lib/process-shared";
import { USER_ROLES, resolveUserRole, type UserRole } from "@/lib/roles";
import { isValidSessionId } from "@/lib/session-token";
import { currentSpaceFolderId, runWithSpace } from "@/lib/space-store";
import { getAdapter } from "@/lib/storage";
import { StorageError } from "@/lib/storage/types";
import {
  CLI_SESSION_LABEL_PREFIX,
  MAX_CLI_SESSIONS,
  isCliSession,
} from "@/lib/cli-session";

export { CLI_SESSION_LABEL_PREFIX, MAX_CLI_SESSIONS, isCliSession };

// 사용자와 초대 명단은 저장소(.sharedesk/users.json)에 함께 둔다.
// 초대 소비와 사용자 승인이 같은 CAS 쓰기로 끝나야 한 코드가 정확히 한 번만 쓰인다.

const FILE = "users.json";
const CACHE_MS = 5_000;
const WRITE_RETRIES = 3;
export const MIN_INVITATION_DURATION_MINUTES = 5;
export const MAX_INVITATION_DURATION_MINUTES = 30 * 24 * 60;
export const DEFAULT_INVITATION_DURATION_MINUTES = 24 * 60;
export const LEGACY_INVITATION_DURATION_MINUTES = 7 * 24 * 60;
export const MAX_DEVICE_SESSIONS = 20;
export const MAX_DEVICE_LABEL_LENGTH = 80;
export const MAX_NICKNAME_HISTORY = 50;
const MAX_USER_AGENT_LENGTH = 512;

export type UserStatus = "pending" | "approved" | "blocked";
export type InvitationUsageMode = "once" | "unlimited";

export interface UserSession {
  id: string;
  createdAt: string;
  deviceLabel: string;
}

export interface NicknameHistoryEntry {
  nickname: string;
  at: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  status: UserStatus;
  // 파일 권한용 저장 역할. ADMIN_EMAILS 사용자의 세션 역할은 이 값보다 우선해
  // "admin"이 된다(auth.ts) — 저장값은 관리자 여부와 별개로 유지된다.
  role: UserRole;
  isAdmin: boolean;
  createdAt: string;
  invitationId: string | null;
  // 이 시각(ms) 이전에 발급된 세션은 무효 — 기기 분실 시 전부 끊는 용도.
  sessionsValidFrom: number;
  // 같은 초에 발급·철회가 겹쳐도 즉시 끊을 수 있도록 토큰과 맞춰 보는 값.
  sessionVersion: number;
  sessions: UserSession[];
  revokedSpaceSessions?: string[];
  // 데스크 표시용 이름. null이면 화면은 구글 이름(name)으로 폴백한다.
  nickname: string | null;
  // 닉 변경 기록 — 최신이 앞, 최대 MAX_NICKNAME_HISTORY개 유지.
  nicknameHistory: NicknameHistoryEntry[];
}

export interface Invitation {
  id: string;
  active: boolean;
  // 코드를 재발급하면 증가한다. 파생 코드의 값도 바뀌어 예전 코드는 즉시 무효다.
  tokenVersion: number;
  usageMode: InvitationUsageMode;
  usageCount: number;
  // 이 초대로 가입한 사용자가 받는 저장 역할.
  role: UserRole;
  durationMinutes: number;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  createdByUserId: string;
  createdByEmail: string;
  lastUsedAt: string | null;
  lastUsedByUserId: string | null;
  lastUsedByEmail: string | null;
}

export interface InvitationInput {
  expiresInMinutes?: number;
  usageMode: InvitationUsageMode;
  // 생략하면 "editor" — 역할 도입 전과 같은 권한이다.
  role?: UserRole;
}

export interface InvitationTokenRef {
  id: string;
  tokenVersion: number;
}

export type LoginFailureReason =
  | "invite_required"
  | "invite_invalid"
  | "invite_inactive"
  | "invite_used"
  | "invite_expired"
  | "blocked";

export type LoginResult =
  | { ok: true; user: User; session: UserSession; sessionToken?: string }
  | { ok: false; reason: LoginFailureReason };

interface LoginContext {
  userAgent?: string | null;
  issueSessionToken?: (
    userId: string,
    sessionVersion: number,
    sessionId: string,
  ) => Promise<string>;
}

export interface UserSessionReference {
  issuedAtSeconds: number;
  sessionVersion?: number;
  sessionId?: string;
}

export type InvitationCheck =
  | { ok: true; invitation: Invitation }
  | {
      ok: false;
      reason:
        | "invite_invalid"
        | "invite_inactive"
        | "invite_used"
        | "invite_expired";
    };

export type InvitationRedemptionResult =
  | { ok: true; user: User }
  | { ok: false; reason: LoginFailureReason };

// 데스크 전체에 적용되는 공유 설정. 언어는 관리자가 정하고, 개별 언어
// 허용을 켠 데스크에서만 참여자가 자기 언어를 고를 수 있다.
// autoUpdate를 켜면 켠 관리자 브라우저의 시간대가 저장되고, 저장소의
// 예약 워크플로가 그 시간대 자정에 키 없이 새 버전을 적용한다.
export interface DeskSettings {
  locale: Locale;
  allowMemberLocale: boolean;
  autoUpdate: boolean;
  autoUpdateTimezone: string | null;
  maxUploadBytes: number | null;
  deskStorageLimitBytes: number | null;
}

export const MIN_STORAGE_LIMIT_BYTES = 1024 * 1024;
export const MAX_STORAGE_LIMIT_BYTES = Number.MAX_SAFE_INTEGER;

// null은 제한 없음, undefined는 잘못된 입력이다. API와 저장 파일 정규화가
// 같은 범위를 쓰도록 한 곳에서 판정한다.
export function parseOptionalByteLimit(
  value: unknown,
): number | null | undefined {
  if (value === null) return null;
  return Number.isSafeInteger(value) &&
    (value as number) >= MIN_STORAGE_LIMIT_BYTES &&
    (value as number) <= MAX_STORAGE_LIMIT_BYTES
    ? (value as number)
    : undefined;
}

// npm run setup이 설치 때 고른 데스크 기본 언어. 값이 없거나 잘못되면 영어.
function defaultDeskLocale(): Locale {
  return parseLocale(process.env.SHAREDESK_DEFAULT_LOCALE) ?? "en";
}

export function defaultDeskSettings(): DeskSettings {
  return {
    locale: defaultDeskLocale(),
    allowMemberLocale: false,
    autoUpdate: false,
    autoUpdateTimezone: null,
    maxUploadBytes: null,
    deskStorageLimitBytes: null,
  };
}

// IANA 시간대 이름인지 검증한다. Intl이 허용하는 "+05:30" 같은 오프셋
// 문자열은 자정 계산의 기준이 흔들리므로 지역/도시 형태(또는 UTC)만 받는다.
const TIMEZONE_SHAPE = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/;

export function parseTimezone(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 64) {
    return null;
  }
  if (value !== "UTC" && !TIMEZONE_SHAPE.test(value)) return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return value;
  } catch {
    return null;
  }
}

interface UserFile {
  version: 2;
  rev: number;
  users: User[];
  invitations: Invitation[];
  deskSettings: DeskSettings;
}

interface LoadedFile {
  data: UserFile;
  storageVersion: string | null;
}

// 멀티 데스크(#12): 명단 캐시·힌트·쓰기 직렬화 체인을 스페이스별로 가른다.
// 전역 하나로 두면 A 스페이스에서 읽은 명단이 CACHE_MS 안에 B나 기본 데스크
// 조회에 그대로 반환돼 남의 명단이 새고, 쓰기 체인이 뒤섞인다.
interface UsersCacheBundle {
  cache:
    | { data: UserFile; storageVersion: string | null; at: number; gen: number }
    | null;
  stateHint: { version: string; value: UserFile } | null;
  generation: number;
  writeChain: Promise<unknown>;
}

const cacheBundles = processShared(
  "users",
  () => new Map<string, UsersCacheBundle>(),
);

function usersCache(): UsersCacheBundle {
  const key = currentSpaceFolderId() ?? "";
  let bundle = cacheBundles.get(key);
  if (!bundle) {
    bundle = {
      cache: null,
      stateHint: null,
      generation: 0,
      writeChain: Promise.resolve(),
    };
    cacheBundles.set(key, bundle);
  }
  return bundle;
}

function emptyFile(): UserFile {
  return {
    version: 2,
    rev: 0,
    users: [],
    invitations: [],
    deskSettings: defaultDeskSettings(),
  };
}

function isoOrEpoch(value: unknown): string {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? value
    : new Date(0).toISOString();
}

function storedDurationMinutes(value: unknown): number | null {
  return Number.isSafeInteger(value) &&
    (value as number) >= MIN_INVITATION_DURATION_MINUTES &&
    (value as number) <= MAX_INVITATION_DURATION_MINUTES
    ? (value as number)
    : null;
}

function expiresAtFrom(start: string, durationMinutes: number): string {
  return new Date(Date.parse(start) + durationMinutes * 60_000).toISOString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanStoredDeviceLabel(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const label = value.trim();
  if (
    !label ||
    label.length > MAX_DEVICE_LABEL_LENGTH ||
    /[\u0000-\u001f\u007f]/.test(label)
  ) {
    return null;
  }
  return label;
}

export function deviceLabelFromUserAgent(
  userAgent: string | null | undefined,
): string {
  const clean = (userAgent ?? "")
    .slice(0, MAX_USER_AGENT_LENGTH)
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const browser = /\bEdg(?:A|iOS)?\//.test(clean)
    ? "Edge"
    : /\b(?:Firefox|FxiOS)\//.test(clean)
      ? "Firefox"
      : /\b(?:Chrome|CriOS)\//.test(clean)
        ? "Chrome"
        : /\bSafari\//.test(clean) && /\bVersion\//.test(clean)
          ? "Safari"
          : "";
  const platform = /Windows NT/.test(clean)
    ? "Windows"
    : /Android/.test(clean)
      ? "Android"
      : /(?:iPhone|iPad|iPod)/.test(clean)
        ? "iPhone/iPad"
        : /CrOS/.test(clean)
          ? "ChromeOS"
          : /Mac OS X/.test(clean)
            ? "macOS"
            : /Linux/.test(clean)
              ? "Linux"
              : "";
  const recognized = [browser, platform].filter(Boolean).join(" · ");
  if (recognized) return recognized;
  return clean.slice(0, MAX_DEVICE_LABEL_LENGTH).trim() || "알 수 없는 기기";
}

function normalizeSessions(value: unknown): UserSession[] {
  if (!Array.isArray(value)) return [];
  const byId = new Map<string, UserSession>();
  for (const raw of value) {
    if (!isRecord(raw) || !isValidSessionId(raw.id)) continue;
    if (
      typeof raw.createdAt !== "string" ||
      raw.createdAt.length > 40 ||
      !Number.isFinite(Date.parse(raw.createdAt))
    ) {
      continue;
    }
    const deviceLabel = cleanStoredDeviceLabel(raw.deviceLabel);
    if (!deviceLabel) continue;
    const session = {
      id: raw.id,
      createdAt: new Date(raw.createdAt).toISOString(),
      deviceLabel,
    };
    const previous = byId.get(session.id);
    if (!previous || previous.createdAt < session.createdAt) {
      byId.set(session.id, session);
    }
  }
  return [...byId.values()]
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .slice(-MAX_DEVICE_SESSIONS);
}

function appendSession(user: User, session: UserSession): void {
  user.sessions = normalizeSessions([...user.sessions, session]);
}

// 저장된 닉 변경 기록을 정리한다. 닉 규칙에 어긋나거나 시각이 깨진 항목은
// 버리고, 상한을 넘긴 파일도 읽는 시점에 앞(최신)에서 MAX_NICKNAME_HISTORY개로
// 자른다 — 기록은 항상 최신이 앞이라는 저장 규약을 전제한다.
function normalizeNicknameHistory(value: unknown): NicknameHistoryEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: NicknameHistoryEntry[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) continue;
    const nickname = parseNickname(raw.nickname);
    if (nickname === null) continue;
    if (
      typeof raw.at !== "string" ||
      raw.at.length > 40 ||
      !Number.isFinite(Date.parse(raw.at))
    ) {
      continue;
    }
    entries.push({ nickname, at: new Date(raw.at).toISOString() });
    if (entries.length >= MAX_NICKNAME_HISTORY) break;
  }
  return entries;
}

// v1 users.json을 그대로 읽어 v2 형태로 올린다. 실제 파일은 다음 변경 때 CAS로 저장된다.
function normalize(raw: unknown): UserFile {
  const file = raw as Partial<UserFile> | null;
  if (!file || !Array.isArray(file.users)) return emptyFile();
  const users = file.users
    .filter((u): u is User => !!u && typeof u.id === "string")
    .map((u) => ({
      id: u.id,
      email: typeof u.email === "string" ? normalizeEmail(u.email) : "",
      name: typeof u.name === "string" ? u.name : "",
      status: (u.status === "approved" || u.status === "blocked"
        ? u.status
        : "pending") as UserStatus,
      // 역할 도입 전 파일에는 role이 없다 — 기존 사용자는 editor로 읽는다.
      role: resolveUserRole(u.role),
      isAdmin: u.isAdmin === true,
      createdAt: isoOrEpoch(u.createdAt),
      invitationId:
        typeof u.invitationId === "string" ? u.invitationId : null,
      sessionsValidFrom:
        typeof u.sessionsValidFrom === "number" && u.sessionsValidFrom >= 0
          ? u.sessionsValidFrom
          : 0,
      sessionVersion:
        Number.isSafeInteger(u.sessionVersion) && u.sessionVersion >= 0
          ? u.sessionVersion
          : 0,
      sessions: normalizeSessions(u.sessions),
      ...(Array.isArray(u.revokedSpaceSessions) ? {
        revokedSpaceSessions: u.revokedSpaceSessions.filter(isValidSessionId),
      } : {}),
      // 닉 도입 전 파일에는 없다 — 없거나 규칙에 어긋나는 값은 null로 읽는다.
      nickname: parseNickname(u.nickname),
      nicknameHistory: normalizeNicknameHistory(u.nicknameHistory),
    }));
  const rawInvitations = Array.isArray(file.invitations)
    ? file.invitations
    : [];
  const invitations = rawInvitations
    .filter(
      (invitation): invitation is Invitation =>
        !!invitation && typeof invitation.id === "string",
    )
    .map((invitation) => {
      const updatedAt = isoOrEpoch(invitation.updatedAt);
      const legacyUsage = invitation as Invitation & {
        usedAt?: unknown;
        usedByUserId?: unknown;
        usedByEmail?: unknown;
      };
      const legacyRecipientBound =
        typeof (invitation as { recipientName?: unknown }).recipientName ===
          "string" ||
        typeof (invitation as { email?: unknown }).email === "string" ||
        typeof (invitation as { note?: unknown }).note === "string";
      const storedTokenVersion =
        Number.isSafeInteger(invitation.tokenVersion) &&
        invitation.tokenVersion >= 1
          ? invitation.tokenVersion
          : 1;
      const tokenVersion = legacyRecipientBound
        ? storedTokenVersion === Number.MAX_SAFE_INTEGER
          ? 1
          : storedTokenVersion + 1
        : storedTokenVersion;
      const durationMinutes =
        storedDurationMinutes(invitation.durationMinutes) ??
        LEGACY_INVITATION_DURATION_MINUTES;
      const hasStoredDuration =
        storedDurationMinutes(invitation.durationMinutes) !== null;
      const expiresAt =
        hasStoredDuration &&
        typeof invitation.expiresAt === "string" &&
        Number.isFinite(Date.parse(invitation.expiresAt))
          ? new Date(invitation.expiresAt).toISOString()
          : expiresAtFrom(updatedAt, durationMinutes);
      const usageMode: InvitationUsageMode =
        invitation.usageMode === "unlimited" ? "unlimited" : "once";
      const lastUsedAtSource =
        typeof invitation.lastUsedAt === "string"
          ? invitation.lastUsedAt
          : legacyUsage.usedAt;
      const lastUsedAt =
        typeof lastUsedAtSource === "string"
          ? isoOrEpoch(lastUsedAtSource)
          : null;
      const storedUsageCount =
        Number.isSafeInteger(invitation.usageCount) &&
        invitation.usageCount >= 0
          ? invitation.usageCount
          : 0;
      const usageCount = Math.max(storedUsageCount, lastUsedAt ? 1 : 0);
      return {
        id: invitation.id,
        // 예전 이메일 전용 코드를 같은 값의 범용 코드로 넓히지 않는다.
        // 관리자가 다시 활성화하거나 회전하면 새 버전의 범용 코드가 표시된다.
        active: invitation.active === true && !legacyRecipientBound,
        tokenVersion,
        usageMode,
        usageCount,
        role: resolveUserRole(invitation.role),
        durationMinutes,
        expiresAt,
        createdAt: isoOrEpoch(invitation.createdAt),
        updatedAt,
        createdByUserId:
          typeof invitation.createdByUserId === "string"
            ? invitation.createdByUserId
            : "",
        createdByEmail:
          typeof invitation.createdByEmail === "string"
            ? normalizeEmail(invitation.createdByEmail)
            : "",
        lastUsedAt,
        lastUsedByUserId:
          typeof invitation.lastUsedByUserId === "string"
            ? invitation.lastUsedByUserId
            : typeof legacyUsage.usedByUserId === "string"
              ? legacyUsage.usedByUserId
              : null,
        lastUsedByEmail:
          typeof invitation.lastUsedByEmail === "string"
            ? normalizeEmail(invitation.lastUsedByEmail)
            : typeof legacyUsage.usedByEmail === "string"
              ? normalizeEmail(legacyUsage.usedByEmail)
              : null,
      };
    });
  const rawSettings = (
    file as {
      deskSettings?: {
        locale?: unknown;
        allowMemberLocale?: unknown;
        autoUpdate?: unknown;
        autoUpdateTimezone?: unknown;
        maxUploadBytes?: unknown;
        deskStorageLimitBytes?: unknown;
      };
    }
  ).deskSettings;
  const autoUpdateTimezone = parseTimezone(rawSettings?.autoUpdateTimezone);
  return {
    version: 2,
    rev: typeof file.rev === "number" ? file.rev : 0,
    users,
    invitations,
    // 설정 도입 전 파일에는 deskSettings가 없다 — 기본은 설치 때 고른 언어
    // (SHAREDESK_DEFAULT_LOCALE, 없으면 영어)·개별 언어 비허용. setup이 만드는
    // users.json에는 deskSettings가 없으므로 여기 기본값이 실제 첫 언어가 된다.
    deskSettings: {
      locale: parseLocale(rawSettings?.locale) ?? defaultDeskLocale(),
      allowMemberLocale: rawSettings?.allowMemberLocale === true,
      // 시간대 없이 자동 업데이트만 켜진 상태는 만들지 않는다.
      autoUpdate: rawSettings?.autoUpdate === true && autoUpdateTimezone !== null,
      autoUpdateTimezone,
      maxUploadBytes:
        parseOptionalByteLimit(rawSettings?.maxUploadBytes) ?? null,
      deskStorageLimitBytes:
        parseOptionalByteLimit(rawSettings?.deskStorageLimitBytes) ?? null,
    },
  };
}

async function loadState(force = false): Promise<LoadedFile> {
  const bundle = usersCache();
  if (!force && bundle.cache && Date.now() - bundle.cache.at < CACHE_MS) {
    return {
      data: bundle.cache.data,
      storageVersion: bundle.cache.storageVersion,
    };
  }
  const myGen = ++bundle.generation;
  const state = await getAdapter().readStateVersioned<UserFile>(
    FILE,
    bundle.stateHint ?? undefined,
  );
  const data = normalize(state.value);
  if (state.version) bundle.stateHint = { version: state.version, value: data };
  else bundle.stateHint = null;
  if (!bundle.cache || myGen > bundle.cache.gen) {
    bundle.cache = {
      data,
      storageVersion: state.version,
      at: Date.now(),
      gen: myGen,
    };
  }
  return { data, storageVersion: state.version };
}

async function load(force = false): Promise<UserFile> {
  return (await loadState(force)).data;
}

// 인스턴스 안에서는 직렬화하고, 인스턴스 사이는 저장소 CAS로 조정한다.
// 쓰기 체인·캐시는 스페이스별 번들에 있다 — 다른 스페이스의 쓰기와 뒤섞이지
// 않는다. run 안에서는 스페이스 문맥이 바뀔 수 있으므로 시작 시점의 번들을
// 잡아 그 체인에 잇는다.
async function mutate<T>(
  fn: (file: UserFile) => T | Promise<T>,
  shouldWrite: (result: T) => boolean = () => true,
): Promise<T> {
  const bundle = usersCache();
  const run = bundle.writeChain.then(async () => {
    for (let attempt = 0; attempt <= WRITE_RETRIES; attempt++) {
      const before = await loadState(true);
      const draft = JSON.parse(JSON.stringify(before.data)) as UserFile;
      const result = await fn(draft);
      if (!shouldWrite(result)) return result;
      draft.version = 2;
      draft.rev = before.data.rev + 1;
      try {
        const newVersion = await getAdapter().compareAndSwapState(
          FILE,
          draft,
          before.storageVersion,
        );
        bundle.stateHint = newVersion
          ? { version: newVersion, value: draft }
          : null;
        bundle.cache = {
          data: draft,
          storageVersion: newVersion,
          at: Date.now(),
          gen: ++bundle.generation,
        };
        return result;
      } catch (error) {
        bundle.cache = null;
        bundle.stateHint = null;
        if (
          error instanceof StorageError &&
          error.code === "CONFLICT" &&
          attempt < WRITE_RETRIES
        ) {
          continue;
        }
        throw error;
      }
    }
    throw new StorageError("CONFLICT", "사용자 명단이 계속 변경되고 있습니다");
  });
  bundle.writeChain = run.catch(() => undefined);
  return run;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => normalizeEmail(email))
    .filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  const target = normalizeEmail(email);
  return target.length > 0 && adminEmails().includes(target);
}

function nowFloorSecond(): number {
  return Math.floor(Date.now() / 1000) * 1000;
}

function nextSessionVersion(current: number): number {
  if (!Number.isSafeInteger(current) || current < 0) return 1;
  if (current === Number.MAX_SAFE_INTEGER) {
    throw new Error("세션 버전을 더 이상 올릴 수 없습니다");
  }
  return current + 1;
}

function cleanInvitationDuration(value: number | undefined): number {
  const duration = value ?? DEFAULT_INVITATION_DURATION_MINUTES;
  if (
    !Number.isSafeInteger(duration) ||
    duration < MIN_INVITATION_DURATION_MINUTES ||
    duration > MAX_INVITATION_DURATION_MINUTES
  ) {
    throw new Error(
      `초대 기간은 ${MIN_INVITATION_DURATION_MINUTES}분부터 ${MAX_INVITATION_DURATION_MINUTES}분까지의 정수여야 합니다`,
    );
  }
  return duration;
}

export function isInvitationExpired(
  invitation: Pick<Invitation, "expiresAt">,
  now = Date.now(),
): boolean {
  const expiresAt = Date.parse(invitation.expiresAt);
  return !Number.isFinite(expiresAt) || expiresAt <= now;
}

function invitationFailureReason(
  invitation: Invitation,
): Extract<
  LoginFailureReason,
  "invite_inactive" | "invite_used" | "invite_expired"
> | null {
  if (invitation.usageMode === "once" && invitation.usageCount > 0) {
    return "invite_used";
  }
  if (isInvitationExpired(invitation)) return "invite_expired";
  if (!invitation.active) return "invite_inactive";
  return null;
}

export async function listUsers(): Promise<User[]> {
  return (await load()).users;
}

export async function findUserById(
  id: string,
  opts?: { fresh?: boolean },
): Promise<User | null> {
  return (await load(opts?.fresh)).users.find((user) => user.id === id) ?? null;
}

export async function listInvitations(opts?: {
  fresh?: boolean;
}): Promise<Invitation[]> {
  return [...(await load(opts?.fresh)).invitations].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

export async function findInvitation(
  ref: InvitationTokenRef,
  opts?: { fresh?: boolean },
): Promise<InvitationCheck> {
  const invitation = (await load(opts?.fresh)).invitations.find(
    (item) => item.id === ref.id && item.tokenVersion === ref.tokenVersion,
  );
  if (!invitation) return { ok: false, reason: "invite_invalid" };
  const reason = invitationFailureReason(invitation);
  if (reason) return { ok: false, reason };
  return { ok: true, invitation };
}

export async function createInvitation(
  input: InvitationInput,
  creator: { userId: string; email: string },
): Promise<Invitation> {
  const now = new Date(Date.now()).toISOString();
  const durationMinutes = cleanInvitationDuration(input.expiresInMinutes);
  if (input.usageMode !== "once" && input.usageMode !== "unlimited") {
    throw new Error("초대 사용 방식을 확인해 주세요");
  }
  if (input.role !== undefined && !USER_ROLES.includes(input.role)) {
    throw new Error("역할 값을 확인해 주세요");
  }
  const invitation: Invitation = {
    id: randomUUID(),
    active: true,
    tokenVersion: 1,
    usageMode: input.usageMode,
    usageCount: 0,
    role: input.role ?? "editor",
    durationMinutes,
    expiresAt: expiresAtFrom(now, durationMinutes),
    createdAt: now,
    updatedAt: now,
    createdByUserId: creator.userId,
    createdByEmail: normalizeEmail(creator.email),
    lastUsedAt: null,
    lastUsedByUserId: null,
    lastUsedByEmail: null,
  };
  return mutate((file) => {
    file.invitations.push(invitation);
    return invitation;
  });
}

export async function setInvitationActive(
  id: string,
  active: boolean,
): Promise<Invitation | null> {
  return mutate((file) => {
    const invitation = file.invitations.find((item) => item.id === id);
    if (!invitation) return null;
    if (
      invitation.usageMode === "once" &&
      invitation.usageCount > 0 &&
      active
    ) {
      throw new Error("사용 완료 초대는 다시 활성화할 수 없습니다");
    }
    invitation.active = active;
    invitation.updatedAt = new Date().toISOString();
    return invitation;
  });
}

export async function rotateInvitation(id: string): Promise<Invitation | null> {
  return mutate((file) => {
    const invitation = file.invitations.find((item) => item.id === id);
    if (!invitation) return null;
    if (invitation.usageMode === "once" && invitation.usageCount > 0) {
      throw new Error("사용 완료 초대는 새 초대로 다시 만들어 주세요");
    }
    const now = new Date(Date.now()).toISOString();
    invitation.tokenVersion += 1;
    invitation.active = true;
    invitation.updatedAt = now;
    invitation.expiresAt = expiresAtFrom(now, invitation.durationMinutes);
    return invitation;
  });
}

function upsertProfile(
  file: UserFile,
  profile: { id: string; email: string; name: string },
  status: "approved" | "pending",
  invitationId: string | null,
): User {
  const email = normalizeEmail(profile.email);
  const admin = isAdminEmail(email);
  let user = file.users.find((item) => item.id === profile.id);
  if (!user) {
    user = {
      id: profile.id,
      email,
      name: profile.name || email,
      status,
      role: "editor",
      isAdmin: admin,
      createdAt: new Date().toISOString(),
      invitationId,
      sessionsValidFrom: nowFloorSecond(),
      sessionVersion: 0,
      sessions: [],
      nickname: null,
      nicknameHistory: [],
    };
    file.users.push(user);
    return user;
  }
  user.email = email;
  user.name = profile.name || user.name;
  user.isAdmin = admin;
  user.status = status;
  if (!user.invitationId && invitationId) user.invitationId = invitationId;
  return user;
}

export async function loginWithGoogle(
  profile: { id: string; email: string; name: string },
  context?: LoginContext,
): Promise<LoginResult> {
  const email = normalizeEmail(profile.email);
  const session: UserSession = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    deviceLabel: deviceLabelFromUserAgent(context?.userAgent),
  };
  return mutate(async (file) => {
    const completeLogin = async (user: User): Promise<LoginResult> => {
      appendSession(user, session);
      if (!context?.issueSessionToken) {
        return { ok: true, user, session };
      }
      const sessionToken = await context.issueSessionToken(
        user.id,
        user.sessionVersion,
        session.id,
      );
      return { ok: true, user, session, sessionToken };
    };
    const existing = file.users.find((user) => user.id === profile.id);
    if (existing?.status === "blocked") {
      return { ok: false, reason: "blocked" } as const;
    }

    if (isAdminEmail(email) || existing?.status === "approved") {
      const user = upsertProfile(
        file,
        profile,
        "approved",
        existing?.invitationId ?? null,
      );
      return completeLogin(user);
    }

    const user = upsertProfile(file, profile, "pending", null);
    return completeLogin(user);
  });
}

function userSessionReferenceIsCurrent(
  user: User,
  reference: UserSessionReference,
): boolean {
  if (
    !Number.isFinite(reference.issuedAtSeconds) ||
    (reference.sessionVersion === undefined && user.sessionVersion !== 0) ||
    (reference.sessionVersion !== undefined &&
      reference.sessionVersion !== user.sessionVersion) ||
    reference.issuedAtSeconds * 1000 < user.sessionsValidFrom
  ) {
    return false;
  }
  if (reference.sessionId === undefined) return true;
  return user.sessions.some((session) => session.id === reference.sessionId);
}

export async function redeemInvitationForUser(
  userId: string,
  ref: InvitationTokenRef,
  sessionReference?: UserSessionReference,
  spaceIdentity?: Pick<User, "id" | "email" | "name">,
): Promise<InvitationRedemptionResult> {
  return mutate<InvitationRedemptionResult>((file) => {
    let user = file.users.find((item) => item.id === userId);
    if (!user && spaceIdentity && spaceIdentity.id === userId) {
      user = newSpaceMember(spaceIdentity, "viewer");
      user.status = "pending";
      file.users.push(user);
    }
    if (!user) return { ok: false, reason: "invite_required" } as const;
    if (user.status === "blocked") {
      return { ok: false, reason: "blocked" } as const;
    }
    if (user.status !== "pending") {
      return { ok: false, reason: "invite_required" } as const;
    }
    if (
      sessionReference &&
      !userSessionReferenceIsCurrent(user, sessionReference)
    ) {
      return { ok: false, reason: "invite_required" } as const;
    }

    const invitation = file.invitations.find(
      (item) =>
        item.id === ref.id && item.tokenVersion === ref.tokenVersion,
    );
    if (!invitation) {
      return { ok: false, reason: "invite_invalid" } as const;
    }
    const reason = invitationFailureReason(invitation);
    if (reason) return { ok: false, reason } as const;

    const now = new Date(Date.now()).toISOString();
    if (invitation.usageMode === "once") invitation.active = false;
    invitation.usageCount += 1;
    invitation.lastUsedAt = now;
    invitation.lastUsedByUserId = user.id;
    invitation.lastUsedByEmail = user.email;
    invitation.updatedAt = now;
    user.status = "approved";
    // 초대에 지정된 역할이 가입자의 저장 역할이 된다.
    user.role = invitation.role;
    if (!user.invitationId) user.invitationId = invitation.id;
    return { ok: true, user } as const;
  }, (result) => result.ok);
}

export async function setStatus(
  id: string,
  status: UserStatus,
): Promise<User | null> {
  return mutate((file) => {
    const user = file.users.find((item) => item.id === id);
    if (!user) return null;
    if (isAdminEmail(user.email) && status !== "approved") {
      throw new Error("관리자 계정은 차단할 수 없습니다");
    }
    user.status = status;
    if (status !== "approved") {
      user.sessionsValidFrom = nowFloorSecond();
      user.sessionVersion = nextSessionVersion(user.sessionVersion);
      user.sessions = [];
    }
    return user;
  });
}

export async function getDeskSettings(opts?: {
  fresh?: boolean;
}): Promise<DeskSettings> {
  const { data } = await loadState(opts?.fresh === true);
  return { ...data.deskSettings };
}

// 화면 언어 결정용. 스토리지 장애가 로그인 화면까지 500으로 번지면 안
// 되므로, 읽기에 실패하면 기본 설정으로 그린다 (관리자 설정 API는
// 원인 파악을 위해 오류를 그대로 내는 getDeskSettings를 쓴다).
export async function getDeskSettingsOrDefault(): Promise<DeskSettings> {
  try {
    return await getDeskSettings();
  } catch (error) {
    console.error("[desk-settings]", error);
    return defaultDeskSettings();
  }
}

export async function setDeskSettings(
  patch: Partial<DeskSettings>,
): Promise<DeskSettings> {
  if (patch.locale !== undefined && parseLocale(patch.locale) === null) {
    throw new Error("언어 값을 확인해 주세요");
  }
  if (
    patch.autoUpdateTimezone !== undefined &&
    patch.autoUpdateTimezone !== null &&
    parseTimezone(patch.autoUpdateTimezone) === null
  ) {
    throw new Error("시간대 값을 확인해 주세요");
  }
  for (const value of [patch.maxUploadBytes, patch.deskStorageLimitBytes]) {
    if (value !== undefined && parseOptionalByteLimit(value) === undefined) {
      throw new Error("용량 제한 값을 확인해 주세요");
    }
  }
  const updated = await mutate((file) => {
    if (patch.locale !== undefined) {
      file.deskSettings.locale = patch.locale;
    }
    if (patch.allowMemberLocale !== undefined) {
      file.deskSettings.allowMemberLocale = patch.allowMemberLocale === true;
    }
    if (patch.autoUpdateTimezone !== undefined) {
      file.deskSettings.autoUpdateTimezone = patch.autoUpdateTimezone;
    }
    if (patch.autoUpdate !== undefined) {
      file.deskSettings.autoUpdate =
        patch.autoUpdate === true &&
        file.deskSettings.autoUpdateTimezone !== null;
    }
    if (patch.maxUploadBytes !== undefined) {
      file.deskSettings.maxUploadBytes = patch.maxUploadBytes;
    }
    if (patch.deskStorageLimitBytes !== undefined) {
      file.deskSettings.deskStorageLimitBytes = patch.deskStorageLimitBytes;
    }
    if (
      file.deskSettings.maxUploadBytes !== null &&
      file.deskSettings.deskStorageLimitBytes !== null &&
      file.deskSettings.maxUploadBytes > file.deskSettings.deskStorageLimitBytes
    ) {
      throw new StorageError(
        "BAD_ID",
        "한 번 업로드 제한은 데스크 전체 제한보다 클 수 없습니다",
      );
    }
    // 끄면 시간대도 지워 다음 켜기에서 그 브라우저 기준으로 다시 잡는다.
    if (patch.autoUpdate === false) {
      file.deskSettings.autoUpdateTimezone = null;
    }
    return { ...file.deskSettings };
  });
  return updated;
}

export async function setUserRole(
  id: string,
  role: UserRole,
): Promise<User | null> {
  if (!USER_ROLES.includes(role)) {
    throw new Error("역할 값을 확인해 주세요");
  }
  return mutate((file) => {
    const user = file.users.find((item) => item.id === id);
    if (!user) return null;
    // 관리자 이메일 계정도 저장값은 바꿀 수 있다 — 세션 역할은 어차피
    // ADMIN_EMAILS가 우선하므로(auth.ts) 실권한은 변하지 않는다.
    user.role = role;
    return user;
  });
}

// 본인 닉 변경(관리자 강제 변경도 같은 함수를 쓰면 된다). 값이 실제로 바뀔
// 때만 기록을 앞(최신)에 쌓고 CAS로 저장한다 — 같은 값 재설정은 기록을 만들지
// 않고 쓰기도 생략한다. 대상 사용자가 없으면 null.
export async function setUserNickname(
  id: string,
  nickname: string,
): Promise<User | null> {
  const parsed = parseNickname(nickname);
  if (parsed === null) {
    throw new Error("닉네임 형식을 확인해 주세요");
  }
  const result = await mutate<{ user: User | null; changed: boolean }>(
    (file) => {
      const user = file.users.find((item) => item.id === id);
      if (!user) return { user: null, changed: false };
      if (user.nickname === parsed) return { user, changed: false };
      user.nickname = parsed;
      user.nicknameHistory = [
        { nickname: parsed, at: new Date().toISOString() },
        ...user.nicknameHistory,
      ].slice(0, MAX_NICKNAME_HISTORY);
      return { user, changed: true };
    },
    (outcome) => outcome.changed,
  );
  return result.user;
}

export async function revokeSessions(id: string): Promise<User | null> {
  return mutate((file) => {
    const user = file.users.find((item) => item.id === id);
    if (!user) return null;
    if (isAdminEmail(user.email)) {
      throw new Error("관리자 계정의 세션은 끊을 수 없습니다");
    }
    user.sessionsValidFrom = nowFloorSecond();
    user.sessionVersion = nextSessionVersion(user.sessionVersion);
    user.sessions = [];
    return user;
  });
}

export async function revokeDeviceSession(
  id: string,
  sessionId: string,
): Promise<{ user: User; revoked: boolean } | null> {
  if (!isValidSessionId(sessionId)) {
    throw new Error("올바르지 않은 세션 ID입니다");
  }
  return mutate((file) => {
    const user = file.users.find((item) => item.id === id);
    if (!user) return null;
    // 관리자의 브라우저 로그인은 다른 관리자가 끊을 수 없지만, CLI 토큰(#34)은
    // 파일로 복제되는 자격증명이라 끊을 길이 있어야 한다 — 그 세션만 허용.
    const target = user.sessions.find((session) => session.id === sessionId);
    if (isAdminEmail(user.email) && !(target && isCliSession(target))) {
      throw new Error("관리자 계정의 세션은 끊을 수 없습니다");
    }
    const sessions = user.sessions.filter((session) => session.id !== sessionId);
    if (sessions.length === user.sessions.length) {
      return { user, revoked: false };
    }
    user.sessions = sessions;
    return { user, revoked: true };
  });
}

// CLI 토큰(#34) — 브라우저 로그인과 같은 기기 세션을 하나 더 붙인다. 토큰
// 서명은 호출자(auth.ts createUserSession)가 하고, 여기서는 명단에 세션만
// 남긴다. 그래서 관리자 화면의 기기 세션 끊기·전체 끊기가 그대로 CLI 토큰도
// 무효화한다. 승인된 멤버만 — 손님(접속 키)은 명단에 없어 호출 자체가 없다.
// 라벨 접두로 CLI 세션을 알아본다: 관리자 계정도 이 세션만은 끊을 수 있고
// (revokeDeviceSession), 한 사람당 MAX_CLI_SESSIONS개까지만 — 그 이상 만들면
// 기기 세션 상한(MAX_DEVICE_SESSIONS)에 밀려 자기 브라우저 로그인이 조용히
// 끊기기 때문이다.
export async function issueUserSession(
  id: string,
  deviceLabel: string,
  allowPendingMember = false,
): Promise<
  { user: User; session: UserSession } | { error: "limit" } | null
> {
  const label = cleanStoredDeviceLabel(deviceLabel);
  if (!label) throw new Error("올바르지 않은 기기 이름입니다");
  return mutate(
    (file) => {
      const user = file.users.find((item) => item.id === id);
      if (!user || (user.status !== "approved" && !(allowPendingMember && user.status === "pending"))) return null;
      if (
        label.startsWith(CLI_SESSION_LABEL_PREFIX) &&
        user.sessions.filter(isCliSession).length >= MAX_CLI_SESSIONS
      ) {
        return { error: "limit" as const };
      }
      const session: UserSession = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      deviceLabel: label,
    };
      appendSession(user, session);
      return { user, session };
    },
    (result) => result !== null && !("error" in result),
  );
}

export async function removeUser(id: string): Promise<boolean> {
  return mutate((file) => {
    const index = file.users.findIndex((user) => user.id === id);
    if (index < 0) return false;
    const email = file.users[index].email;
    if (isAdminEmail(email)) {
      throw new Error("관리자 계정은 삭제할 수 없습니다");
    }
    file.users.splice(index, 1);
    return true;
  });
}

// 화면·접속 인원에 보일 표시 이름(#13). 닉네임의 진실 원천은 기본 데스크
// 명단이므로 어느 스페이스 문맥에서 불러도 기본 문맥에서 읽는다 — 닉이
// 없으면 구글 이름(세션 name)으로 폴백. 손님은 명단에 없어 언제나 세션 name.
export async function resolveDisplayName(session: {
  userId: string;
  name: string;
  isGuest: boolean;
}): Promise<string> {
  if (session.isGuest) return session.name;
  const user = await runWithSpace(null, () => findUserById(session.userId));
  return user?.nickname ?? session.name;
}

// 멀티 데스크(#12): 스페이스 명단에 멤버를 넣거나 역할을 바꾼다. 반드시 그
// 스페이스 문맥에서 부른다. 정체·세션 유효성은 기본 데스크가 진실 원천이라
// (space-context.resolveSpaceSession), 여기 레코드는 멤버십과 역할만 뜻한다 —
// 세션 필드는 기본값으로 두고 아무도 읽지 않는다.
function newSpaceMember(member: Pick<User, "id" | "email" | "name">, role: UserRole): User {
  return {
    id: member.id,
    email: member.email,
    name: member.name,
    status: "approved",
    role,
    isAdmin: false,
    createdAt: new Date().toISOString(),
    invitationId: null,
    sessionsValidFrom: 0,
    sessionVersion: 0,
    sessions: [],
    nickname: null,
    nicknameHistory: [],
  };
}

export async function upsertSpaceMember(
  member: { id: string; email: string; name: string },
  role: UserRole,
): Promise<User> {
  return mutate((file) => {
    const existing = file.users.find((user) => user.id === member.id);
    if (existing) {
      existing.role = role;
      existing.status = "approved";
      existing.email = member.email;
      existing.name = member.name;
      return existing;
    }
    const created = newSpaceMember(member, role);
    file.users.push(created);
    return created;
  });
}

// 로그인 기기는 설치 명단에 있다. 이 명단에는 이 데스크에서 끊은 기기만 둔다.
export async function revokeSpaceSessions(account: User, sessionId?: string) {
  return mutate((file) => {
    const admin = isAdminEmail(account.email);
    const device = account.sessions.find(item => item.id === sessionId);
    if (admin && !(device && isCliSession(device))) {
      throw new Error("관리자 계정의 세션은 끊을 수 없습니다");
    }
    let member = file.users.find(item => item.id === account.id);
    if (!member && admin) {
      member = newSpaceMember(account, "viewer");
      file.users.push(member);
    }
    if (!member) return null;
    const activeIds = account.sessions.map(item => item.id);
    const denied = new Set(member.revokedSpaceSessions);
    if (sessionId && (!device || denied.has(sessionId))) return { user: member, revoked: false };
    for (const id of activeIds) {
      if (!sessionId || id === sessionId) denied.add(id);
    }
    member.revokedSpaceSessions = activeIds.filter(id => denied.has(id));
    if (!sessionId) member.sessionsValidFrom = nowFloorSecond();
    return { user: member, revoked: true };
  });
}
