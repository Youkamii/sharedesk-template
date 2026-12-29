"use client";

import { shareUrl, apiPath } from "@/lib/client/api-path";
import {
  Fragment,
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { translate, type Locale } from "@/lib/i18n";
import { guestDisplayName } from "@/lib/nickname";
import { formatSize, type MobileEntry } from "@/lib/client/mobile-listing";
import {
  formatDateTime,
  formatPixels,
  mediaFacts,
} from "@/lib/client/entry-info";
import {
  MENU_SORT_KEYS,
  pressSortKey,
  SORT_LABELS,
  sortedBy,
  type SortOrder,
} from "@/lib/client/entry-sort";
import { readListOrder, saveListOrder } from "@/lib/client/folder-view";
import type { EntryMedia } from "@/lib/storage/types";
import {
  formatTransferBytes,
  uploadWithProgress,
} from "@/lib/client/transfer";
import {
  createPendingUploadFlow,
  pendingUploadContext,
  type PendingUploadFlow,
} from "@/lib/client/pending-upload-flow";
import {
  createIndexedDbPendingUploadStore,
  matchPendingUpload,
  type PendingUpload,
} from "@/lib/client/pending-uploads";
import {
  createUploadQueue,
  proxyUploadPath,
  requestUploadSessions,
} from "@/lib/client/upload-queue";
import { createSerialQueue } from "@/lib/serial-queue";
import { NOTICE_DURATION_MS } from "@/lib/client/use-auto-dismiss-notice";
import { FOLDER_COLOR_IDS } from "@/lib/folder-color-ids";
import {
  downloadFileName,
  downloadOriginal,
  previewUrl,
} from "@/lib/client/file-activation";
import { batchMutationNotice } from "@/lib/client/batch-selection";
import { type Crumb, useMobileScreen } from "@/lib/client/mobile-screen";
import { createApiJson } from "@/lib/client/api-json";
import { errorMessage, isPassingFailure } from "@/lib/client/errors";
import { rememberFolder } from "@/lib/client/folder-memory";
import { keepListFresh } from "@/lib/client/list-polling";
import { runLimited } from "@/lib/client/run-limited";
import {
  formatVisitorDownloadStatus,
  useVisitorDownloads,
} from "@/lib/client/visitor-downloads";
import { previewKindOf } from "@/lib/preview";
import LogoutButton from "../LogoutButton";
import EntryThumbnail from "./EntryThumbnail";
import MobileImageViewer from "./MobileImageViewer";
import MobileTrash from "./MobileTrash";
import TrashCanIcon from "./TrashCanIcon";
import styles from "./mobile.module.css";

// 데스크탑과 같은 업로드 세션. drive 모드는 direct(브라우저 → 드라이브 직행),
// local 모드는 proxy(서버 경유)를 준다.
type UploadSession =
  | { mode: "direct"; url: string; reservationId?: string }
  | { mode: "proxy"; reservationId?: string };

// 데스크탑은 1280x720 논리 좌표를 화면 크기에 맞춰 축소한다. 좁은 화면에서는
// 그 배율이 0.3까지 떨어져 글자를 읽을 수 없으므로, 자유 배치 캔버스를 접고
// 세로 목록으로 바꾼다. 넓은 화면은 기존 데스크탑을 그대로 쓴다.

type Props = {
  locale: Locale;
  userEmail: string;
  rootId: string;
  allowUpload: boolean;
  allowEdit: boolean;
  adminHref: string | null;
  // 손님은 스페이스 선택(/spaces)에 갈 수 없어 로그아웃만 보인다(#14).
  isGuest?: boolean;
};

function rowButtons(list: HTMLElement | null) {
  return Array.from(
    list?.querySelectorAll<HTMLButtonElement>("button[data-row-id]") ?? [],
  );
}

function downloadPath(entryId: string): string {
  return apiPath(`/api/drive/download?id=${encodeURIComponent(entryId)}`);
}

// 검색 결과 한 줄 — 서버 StorageSearchResult의 부분집합(#15 A-3).
type SearchHit = {
  entry: MobileEntry;
  breadcrumbs: Crumb[];
  path: string;
};

// 색 이름은 사전 키(빨강·주황·…)와 같다 — 데스크톱 스와치와 동일 문구.
const FOLDER_COLOR_LABELS: Record<string, string> = {
  red: "빨강",
  orange: "주황",
  yellow: "노랑",
  green: "초록",
  blue: "파랑",
  indigo: "남색",
  violet: "보라",
};

export default function MobileFilesView({
  locale,
  userEmail,
  rootId,
  allowUpload,
  allowEdit,
  adminHref,
  isGuest = false,
}: Props) {
  const router = useRouter();
  // 어느 폴더에서 무엇을 열어 두었는지는 방문 기록이 정한다 — 뒤로가기가 하나씩 닫는다(#49).
  const { screen, open, replace, back, closerForNow } = useMobileScreen();
  const { trail, layer, search: searchMode } = screen;
  // 본 폴더의 마지막 목록. 다시 들어가면 이것부터 보여 주고 뒤에서 최신으로 바꾼다(#50).
  const [listings, setListings] = useState<ReadonlyMap<string, MobileEntry[]>>(
    new Map(),
  );
  const [failure, setFailure] = useState<{
    folderId: string;
    message: string;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [order, setOrder] = useState(readListOrder);
  const [notice, setNotice] = useState<{ text: string; kind: "info" | "error" } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  // 업로드 진행 표시(#14) — 폰에서는 지금 뭐가 올라가는 중인지 눈에 보여야
  // 한다. 진행 없이 조용하면 사용자는 실패인지 진행 중인지 알 길이 없다.
  const [progress, setProgress] = useState<{
    name: string;
    current: number;
    total: number;
    percent: number;
  } | null>(null);
  // 한 번 등록한 이탈 방지 핸들러에서도 현재 업로드 개수를 읽는다.
  const activeUploadCountRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resumeInputRef = useRef<HTMLInputElement>(null);
  const resumeUploadRef = useRef<PendingUpload | null>(null);
  const pendingUploadFlowRef = useRef<PendingUploadFlow | null>(null);
  // 업로드 준비와 완료 알림이 함께 쓰는 줄(#42).
  const [uploadLock] = useState(createSerialQueue);
  const [uploadQueue] = useState(() => createUploadQueue(uploadLock));
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [resumingUploadId, setResumingUploadId] = useState<string | null>(null);
  // 카메라 직결(#15 A-2). 갤러리 저장을 거치지 않고 찍자마자 올린다.
  const cameraInputRef = useRef<HTMLInputElement>(null);
  // 전체 검색(#15 A-3). 서버(search.ts)는 완성돼 있고 화면만 얹는다.
  const [searchQuery, setSearchQuery] = useState("");
  const [searchState, setSearchState] = useState<
    | { status: "loading"; query: string }
    | {
        status: "done";
        query: string;
        results: SearchHit[];
        truncated: boolean;
      }
    | { status: "error"; query: string }
    | null
  >(null);
  const searchSeqRef = useRef(0);
  // 롱프레스 액션 시트(#15 A-1). 폰에는 우클릭이 없다 — 길게 누르면
  // 파일 정리 동작이 올라온다.
  // moveUpTo: "상위 폴더로 이동"의 목적지. 목록에서는 탐색 경로 기준,
  // 검색 결과에서는 그 항목의 실제 breadcrumbs 기준 — 검색에서 trail을
  // 쓰면 보고 있지도 않던 폴더로 배송된다(red-review).
  const [sheet, setSheet] = useState<{
    entry: MobileEntry;
    moveUpTo: string | null;
  } | null>(null);
  const [sheetInfo, setSheetInfo] = useState<{
    uploadedBy: string | null;
    uploadedAt: string | null;
    uploadedByGuest: boolean;
    downloadCount: number | null;
    size: number | null;
    modifiedAt: string | null;
    createdAt: string | null;
    media: EntryMedia | null;
  } | null>(null);
  // 사진은 전체 화면으로 넘겨 본다(#44). 연 순간의 목록을 들고 있어 폴링에 흔들리지 않는다.
  const [viewer, setViewer] = useState<{
    images: MobileEntry[];
    startId: string;
  } | null>(null);
  // 사진 보기를 닫으면 마지막으로 본 사진의 줄로 돌아간다.
  const lastViewedIdRef = useRef<string | null>(null);
  // 여러 개 고르기(#49)
  const [pickedIds, setPickedIds] = useState<readonly string[]>([]);
  const downloads = useVisitorDownloads(downloadPath);
  const listRef = useRef<HTMLUListElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  // 모바일 채팅(#15 A-6). 열려 있는 동안만 4초 폴링 — 닫으면 왕복 0.
  const chatOpen = layer === "chat";
  const [chatMessages, setChatMessages] = useState<
    {
      id: string;
      name: string;
      text: string;
      createdAt: string;
      mine: boolean;
    }[]
  >([]);
  const [chatText, setChatText] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const chatCursorRef = useRef("");
  const chatLogRef = useRef<HTMLDivElement>(null);

  const t = useCallback(
    (text: string, vars?: Record<string, string | number>) =>
      translate(locale, text, vars),
    [locale],
  );

  // 401·403과 오류 문구는 데스크와 같은 규칙으로 다룬다.
  const mobileJson = useMemo(() => {
    const apiJson = createApiJson({
      translate: t,
      onUnauthorized: () => router.replace("/"),
      onForbidden: () => router.refresh(),
    });
    return <T,>(path: string, init?: RequestInit) =>
      apiJson<T>(apiPath(path), init);
  }, [router, t]);

  const currentId = trail.length > 0 ? trail[trail.length - 1].id : rootId;
  // 목록 항목의 "상위 폴더로 이동" 목적지 — 루트에서는 없음.
  const listMoveUpTo =
    trail.length > 0
      ? trail.length >= 2
        ? trail[trail.length - 2].id
        : rootId
      : null;
  const currentName =
    trail.length > 0 ? trail[trail.length - 1].name : t("공유 바탕화면");

  const known = listings.get(currentId);
  const error = failure?.folderId === currentId ? failure.message : null;
  const loading = !known && !error;
  const entries = useMemo(() => sortedBy(known ?? [], order), [known, order]);
  const selecting = layer === "select";
  const picked = selecting
    ? entries.filter((entry) => pickedIds.includes(entry.id))
    : [];
  const pickedFiles = picked.filter((entry) => !entry.isFolder);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (activeUploadCountRef.current <= 0) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  useEffect(() => {
    // 늦게 도착한 옛 응답이 새 폴더를 덮지 않게 한다.
    let alive = true;
    mobileJson<{ entries: MobileEntry[] }>(
      `/api/drive/list?folderId=${encodeURIComponent(currentId)}`,
      { cache: "no-store" },
    ).then(
      (body) => {
        if (!alive) return;
        setFailure(null);
        setListings((current) => {
          const next = new Map(current);
          rememberFolder(next, currentId, body.entries ?? []);
          return next;
        });
      },
      (error: unknown) => {
        if (!alive) return;
        // 잠깐 끊긴 것이면 보던 목록을 그대로 둔다. 사라졌거나 더는 볼 수 없는 폴더면 치운다.
        if (!isPassingFailure(error)) {
          setListings((current) => {
            const next = new Map(current);
            next.delete(currentId);
            return next;
          });
        }
        setFailure({
          folderId: currentId,
          message: t("목록을 불러오지 못했습니다"),
        });
      },
    );
    return () => {
      alive = false;
    };
  }, [currentId, mobileJson, reloadKey, t]);

  // 다른 사람이 올리거나 지운 것이 저절로 보이게 한다(#49).
  useEffect(() => keepListFresh(reload), [reload]);

  const wasViewingRef = useRef(false);
  useEffect(() => {
    const viewing = layer === "viewer";
    if (wasViewingRef.current && !viewing) {
      const row = rowButtons(listRef.current).find(
        (button) => button.dataset.rowId === lastViewedIdRef.current,
      );
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "nearest" });
    }
    wasViewingRef.current = viewing;
  }, [layer]);

  useEffect(() => {
    // 오류는 저절로 사라지지 않는다 — 폰에서는 화면을 안 보고 있는 사이에
    // 사라지면 실패한 줄도 모른다. 눌러서 닫는다.
    if (!notice || notice.kind === "error") return;
    const timer = setTimeout(
      () => setNotice(null),
      NOTICE_DURATION_MS.default,
    );
    return () => clearTimeout(timer);
  }, [notice]);

  function openEntry(entry: MobileEntry, siblings: MobileEntry[]) {
    if (entry.isFolder) {
      open({
        trail: [...trail, { id: entry.id, name: entry.name }],
        fromParent: true,
      });
      return;
    }
    if (previewKindOf(entry) === "image") {
      lastViewedIdRef.current = entry.id;
      setViewer({
        images: siblings.filter((item) => previewKindOf(item) === "image"),
        startId: entry.id,
      });
      open({ layer: "viewer" });
      return;
    }
    // 나머지는 창을 띄우는 대신 브라우저에 맡긴다 — PDF는 바로 열리고 그 밖은 내려받는다.
    window.open(previewUrl(entry), "_blank", "noopener,noreferrer");
  }

  // 원본을 묻지 않고 바로 받는다(#48).
  function download(entry: MobileEntry) {
    downloadOriginal(entry);
    setNotice({
      text: t("‘{name}’ 내려받기를 시작했습니다", { name: entry.name }),
      kind: "info",
    });
  }

  // 목록에서 위아래 키로 줄을 옮긴다. 여는 것은 버튼의 Enter가 한다.
  function moveRowFocus(event: ReactKeyboardEvent<HTMLUListElement>) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const rows = rowButtons(listRef.current);
    const current = rows.findIndex((row) =>
      row.parentElement?.contains(document.activeElement),
    );
    if (current < 0) return;
    event.preventDefault();
    rows[current + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
  }

  // 상위 폴더에서 들어왔으면 되감는다. 검색으로 건너왔으면 지금 화면을 상위 폴더로 바꾼다 —
  // 기록을 쌓으면 최상위에서 뒤로가기가 하위 폴더로 도로 들어간다.
  function goUp() {
    if (screen.fromParent) back();
    else replace({ trail: trail.slice(0, -1) });
  }

  // 검색은 제출 시 1회 — 폰에서 타이핑마다 전체 트리를 훑게 하면 서버의
  // 탐색 예산만 태운다.
  async function runSearch(rawQuery: string) {
    const query = rawQuery.trim();
    if (!query) return;
    const seq = ++searchSeqRef.current;
    setSearchState({ status: "loading", query });
    try {
      const response = await fetch(
        apiPath(
          `/api/drive/search?query=${encodeURIComponent(query)}&folderId=${encodeURIComponent(rootId)}`,
        ),
        { cache: "no-store" },
      );
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) throw new Error("search");
      const body = (await response.json()) as {
        results?: SearchHit[];
        truncated?: boolean;
      };
      if (searchSeqRef.current !== seq) return; // 늦은 응답은 버린다
      setSearchState({
        status: "done",
        query,
        results: body.results ?? [],
        truncated: body.truncated === true,
      });
    } catch {
      if (searchSeqRef.current !== seq) return;
      setSearchState({ status: "error", query });
    }
  }

  function openSearch() {
    searchSeqRef.current += 1;
    setSearchQuery("");
    setSearchState(null);
    open({ search: true });
  }

  // 서버 breadcrumbs의 첫 칸은 루트(ShareDesk)다 — trail은 루트를 뺀다.
  function goToCrumbs(crumbs: Crumb[]) {
    replace({ trail: crumbs.slice(1), search: false, fromParent: false });
  }

  // 길게 누르면(500ms) 시트, 움직이면 취소. 안드로이드는 롱프레스가
  // contextmenu로도 오므로 함께 받는다. 발동 직후의 click은 삼킨다.
  function longPressProps(entry: MobileEntry, moveUpTo: string | null) {
    const cancel = () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };
    if (selecting) return {};
    return {
      onPointerDown: () => {
        suppressClickRef.current = false;
        cancel();
        longPressTimerRef.current = window.setTimeout(() => {
          longPressTimerRef.current = null;
          suppressClickRef.current = true;
          openSheet(entry, moveUpTo);
        }, 500);
      },
      onPointerUp: cancel,
      onPointerMove: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      onContextMenu: (event: { preventDefault(): void }) => {
        event.preventDefault();
        // 안드로이드는 길게 누르면 타이머와 이 이벤트가 둘 다 온다 — 한 번만 연다.
        if (suppressClickRef.current) return;
        cancel();
        suppressClickRef.current = true;
        openSheet(entry, moveUpTo);
      },
    };
  }

  function consumeLongPress(): boolean {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  }

  // 고르면 목록으로 돌아가 맨 위부터 보여 준다.
  function chooseOrder(next: SortOrder) {
    setOrder(next);
    saveListOrder(next);
    listRef.current?.scrollTo(0, 0);
    back();
  }

  // 크기와 함께, 정렬 기준에 맞는 날짜를 보인다. 폴더는 날짜로 정렬할 때만(#58).
  function rowMeta(entry: MobileEntry): string {
    const { key } = order;
    if (entry.isFolder && key !== "modified" && key !== "created") return "";
    return [
      formatSize(entry.size),
      key === "taken" ? formatPixels(entry.media ?? {}) : "",
      formatDateTime(
        key === "created"
          ? entry.createdAt
          : key === "taken"
            ? entry.media?.takenAt
            : entry.modifiedAt,
      ),
    ]
      .filter(Boolean)
      .join(" · ");
  }

  function openSheet(entry: MobileEntry, moveUpTo: string | null) {
    setNotice(null);
    setSheetInfo(null);
    setSheet({ entry, moveUpTo });
    open({ layer: "sheet" });
  }

  function togglePicked(entry: MobileEntry) {
    setPickedIds((current) =>
      current.includes(entry.id)
        ? current.filter((id) => id !== entry.id)
        : [...current, entry.id],
    );
  }

  function downloadPicked() {
    if (pickedFiles.length === 1) {
      download(pickedFiles[0]);
    } else {
      downloads.enqueue(
        pickedFiles.map((entry) => ({
          id: entry.id,
          name: downloadFileName(entry),
          size: entry.size,
        })),
      );
    }
    back();
  }

  // 고른 것 전부를 옮기거나 지운다. 실패한 것이 있으면 몇 개인지 알린다.
  function changePicked(
    action: "move" | "trash",
    work: (entry: MobileEntry) => Promise<unknown>,
  ) {
    const targets = picked;
    void sheetRun(async (close) => {
      const results = await runLimited(targets, (entry) =>
        work(entry).then(
          () => true,
          () => false,
        ),
      );
      const succeeded = results.filter(Boolean).length;
      close();
      setNotice({
        text: batchMutationNotice(action, targets.length, succeeded, true, t),
        kind: succeeded === targets.length ? "info" : "error",
      });
      reload();
    });
  }

  function trashPicked() {
    const question = t("선택한 {count}개를 삭제할까요?", {
      count: picked.length,
    });
    if (!window.confirm(question)) return;
    changePicked("trash", (entry) => trashOne(entry));
  }

  async function sheetRun(work: (close: () => void) => Promise<void>) {
    const close = closerForNow();
    setBusy(true);
    try {
      await work(close);
    } catch (error) {
      setNotice({
        text:
          t(errorMessage(error, "요청에 실패했습니다")),
        kind: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  function sheetRename(entry: MobileEntry) {
    const name = window.prompt(t("새 이름"), entry.name)?.trim();
    if (!name || name === entry.name) return;
    void sheetRun(async (close) => {
      await mobileJson("/api/drive/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // 서버는 낙관적 잠금(expectedVersion)을 요구한다 — 목록 응답의
        // version을 그대로 넘긴다.
        body: JSON.stringify({
          id: entry.id,
          name,
          expectedVersion: entry.version,
        }),
      });
      close();
      setNotice({ text: t("이름을 바꿨습니다"), kind: "info" });
      reload();
    });
  }

  function trashOne(entry: MobileEntry) {
    return mobileJson("/api/drive/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: entry.id }),
    });
  }

  function sheetTrash(entry: MobileEntry) {
    if (!window.confirm(`${entry.name} — ${t("휴지통에 넣을까요?")}`)) return;
    void sheetRun(async (close) => {
      await trashOne(entry);
      close();
      setNotice({
        text: t("‘{name}’을 휴지통에 넣었습니다", { name: entry.name }),
        kind: "info",
      });
      reload();
    });
  }

  // 이동은 폴더 픽커 대신 "상위 폴더로"만 — 폰에서 가장 흔한 정리 동선이고
  // 목록 응답의 version(낙관적 잠금)만으로 끝난다. 목적지는 시트를 열 때
  // 항목의 문맥(목록=trail, 검색=breadcrumbs)에서 이미 계산돼 있다.
  function moveOne(entry: MobileEntry, targetFolderId: string) {
    return mobileJson("/api/drive/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: entry.id,
        targetFolderId,
        expectedVersion: entry.version,
      }),
    });
  }

  function sheetMoveUp(entry: MobileEntry, targetFolderId: string) {
    void sheetRun(async (close) => {
      await moveOne(entry, targetFolderId);
      close();
      setNotice({ text: t("상위 폴더로 옮겼습니다"), kind: "info" });
      reload();
      // 검색 결과가 떠 있으면 그 목록도 낡았다 — 같은 검색어로 갱신.
      if (searchState?.status === "done") void runSearch(searchState.query);
    });
  }

  function sheetQuickLink(entry: MobileEntry) {
    void sheetRun(async (close) => {
      const body = await mobileJson<{ link?: { linkId?: string } }>(
        "/api/drive/share-link",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: entry.id, expiresInHours: 1 }),
        },
      );
      if (!body.link?.linkId) throw new Error(t("공유 링크를 만들지 못했습니다"));
      const url = shareUrl(body.link.linkId);
      close();
      try {
        await navigator.clipboard.writeText(url);
        setNotice({
          text: t("1시간 공유 링크를 만들어 복사했습니다."),
          kind: "info",
        });
      } catch {
        setNotice({ text: url, kind: "info" });
      }
    });
  }

  function sheetColor(entry: MobileEntry, color: string | null) {
    void sheetRun(async (close) => {
      await mobileJson("/api/desktop/folder-color", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: entry.id, color }),
      });
      close();
      reload();
    });
  }

  const loadChat = useCallback(async (initial: boolean) => {
    try {
      const after = initial ? "" : chatCursorRef.current;
      const response = await fetch(
        apiPath(`/api/chat${after ? `?after=${encodeURIComponent(after)}` : ""}`),
        { cache: "no-store" },
      );
      if (!response.ok) return;
      const body = (await response.json()) as {
        messages?: {
          id: string;
          name: string;
          text: string;
          createdAt: string;
          mine: boolean;
        }[];
        cursor?: string;
      };
      if (typeof body.cursor === "string" && body.cursor) {
        chatCursorRef.current = body.cursor;
      }
      const incoming = body.messages ?? [];
      if (initial) {
        setChatMessages(incoming);
        return;
      }
      if (incoming.length === 0) return;
      setChatMessages((current) => {
        const seen = new Set(current.map((message) => message.id));
        return [
          ...current,
          ...incoming.filter((message) => !seen.has(message.id)),
        ];
      });
    } catch {
      // 폴링 실패는 조용히 — 다음 틱에 다시 붙는다.
    }
  }, []);

  useEffect(() => {
    if (!chatOpen) return;
    chatCursorRef.current = "";
    void loadChat(true);
    const timer = window.setInterval(() => void loadChat(false), 4_000);
    return () => window.clearInterval(timer);
  }, [chatOpen, loadChat]);

  useEffect(() => {
    // 새 메시지가 붙으면 바닥으로 (DOM 스크롤만 — 상태 변경 없음).
    const log = chatLogRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [chatMessages]);

  // 접속 표시는 이 컴포넌트가 직접 보내지 않는다 — FilesView는 훅을 전부
  // 돌린 뒤에 모바일 분기로 갈라지므로, 데스크톱 presence 하트비트(tabId·
  // transfers를 갖춘 정식 본문)가 폰에서도 이미 돌고 있다. 여기서 어설픈
  // 핑을 더 보내면 서버 검증(tabId·transfers 필수)에 걸려 400만 쌓는다
  // (red-review — 처음 넣었던 빈 본문 핑이 정확히 그 꼴이었다).

  async function sendChat() {
    const text = chatText.trim();
    if (!text || chatBusy) return;
    setChatBusy(true);
    try {
      await mobileJson("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      setChatText("");
      await loadChat(false);
    } catch (error) {
      setNotice({
        text:
          t(errorMessage(error, "요청에 실패했습니다")),
        kind: "error",
      });
    } finally {
      setChatBusy(false);
    }
  }

  function sheetProperties(entry: MobileEntry) {
    void sheetRun(async () => {
      const data = await mobileJson<{
        entry: {
          size: number | null;
          modifiedAt: string | null;
          createdAt: string | null;
          media: EntryMedia | null;
        };
        uploadedBy: string | null;
        uploadedAt: string | null;
        uploadedByGuest: boolean;
        downloadCount: number | null;
      }>(`/api/drive/properties?id=${encodeURIComponent(entry.id)}`, {
        cache: "no-store",
      });
      setSheetInfo({
        uploadedBy: data.uploadedBy,
        uploadedAt: data.uploadedAt,
        uploadedByGuest: data.uploadedByGuest,
        downloadCount: data.downloadCount,
        size: data.entry.size,
        modifiedAt: data.entry.modifiedAt,
        createdAt: data.entry.createdAt,
        media: data.entry.media,
      });
    });
  }

  async function createFolder() {
    const name = window.prompt(t("새 폴더 이름"));
    if (!name?.trim()) return;
    setBusy(true);
    try {
      const response = await fetch(apiPath("/api/drive/mkdir"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), parentId: currentId }),
      });
      if (!response.ok) throw new Error("mkdir");
      setNotice({ text: t("폴더를 만들었습니다."), kind: "info" });
      reload();
    } catch {
      setNotice({ text: t("폴더를 만들지 못했습니다"), kind: "error" });
    } finally {
      setBusy(false);
    }
  }

  const uploadSessionJson = useCallback(async <T,>(path: string, body: unknown): Promise<T> => {
    const response = await fetch(apiPath(path), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.status === 401) {
      router.replace("/");
      throw Object.assign(new Error(t("세션이 만료되었습니다")), { status: response.status });
    }
    const parsed = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    if (!response.ok) {
      const error = new Error(
        typeof parsed?.error === "string"
          ? t(parsed.error)
          : t("업로드에 실패했습니다"),
      );
      throw Object.assign(error, { status: response.status });
    }
    return parsed as T;
  }, [router, t]);
  const uploadSessionJsonRef = useRef(uploadSessionJson);

  useEffect(() => {
    uploadSessionJsonRef.current = uploadSessionJson;
    // 렌더 중에는 만들지 않고 브라우저에 마운트된 뒤 저장소를 준비한다.
    const flow = pendingUploadFlowRef.current ??= createPendingUploadFlow({
      store: createIndexedDbPendingUploadStore(),
      post: (path, body) => uploadSessionJsonRef.current(path, body),
      onRecordsChange: setPendingUploads,
      completionLock: uploadLock,
    });
    flow.setContext(pendingUploadContext(window.location.pathname, userEmail));
    let alive = true;
    void (async () => {
      try {
        const records = await flow.load();
        if (alive) setPendingUploads(records);
      } catch (error) {
        if (!alive) return;
        setNotice({
          text: error instanceof Error ? error.message : t("업로드 기록을 불러오지 못했습니다"),
          kind: "error",
        });
      }
    })();
    return () => {
      alive = false;
    };
  }, [t, uploadLock, uploadSessionJson, userEmail]);

  async function discardPendingUpload(record: PendingUpload) {
    if (resumingUploadId === record.id) return;
    try {
      await pendingUploadFlowRef.current!.remove(record.id);
    } catch (error) {
      setNotice({
        text: error instanceof Error ? error.message : t("업로드 기록을 지우지 못했습니다"),
        kind: "error",
      });
    }
  }

  async function resumePendingUpload(record: PendingUpload, file: File) {
    if (!allowUpload || busy) return;
    const flow = pendingUploadFlowRef.current!;
    if (!flow.isTrusted(record)) {
      await flow.remove(record.id).catch(() => undefined);
      return;
    }
    const updateProgress = (sent: number, total: number) => {
      setProgress({
        name: record.name,
        current: 1,
        total: 1,
        percent: total > 0 ? Math.min(100, Math.round((sent / total) * 100)) : 0,
      });
    };
    setBusy(true);
    setNotice(null);
    setResumingUploadId(record.id);
    activeUploadCountRef.current += 1;
    updateProgress(record.uploadedBytes, record.size);
    try {
      const resumable = await flow.checkReservation(record);
      if (resumable === "reservation-expired") {
        setNotice({
          text: t("업로드 예약이 만료되어 처음부터 다시 올려야 합니다 · {name}", {
            name: record.name,
          }),
          kind: "error",
        });
        return;
      }
      await flow.resume(record, file, updateProgress);
      setNotice({
        text: t("{name} 업로드를 이어받아 완료했습니다", { name: record.name }),
        kind: "info",
      });
      reload();
    } catch (error) {
      setNotice({
        text: error instanceof Error ? t(error.message) : t("업로드에 실패했습니다"),
        kind: "error",
      });
    } finally {
      activeUploadCountRef.current -= 1;
      setResumingUploadId(null);
      setProgress(null);
      setBusy(false);
    }
  }

  // 데스크탑(FilesView)과 같은 경로로 올린다. 예전에는 파일 전체를 앱 서버로
  // POST했는데, 드라이브 모드에서 그건 어댑터가 "API를 직접 호출하는
  // 클라이언트를 위한 폴백"이라고 못박은 길이다. 서버리스 배포에서는 요청
  // 본문 상한에 걸려 큰 사진이 그대로 실패한다 — 폰 사진이 딱 그 크기다.
  async function uploadOne(
    file: File,
    session: UploadSession,
    onProgress: (sent: number, total: number) => void,
    options: { resumable: boolean; onTransferred: () => void },
  ) {
    const mimeType = file.type || "application/octet-stream";
    if (session.mode === "direct") {
      const flow = pendingUploadFlowRef.current!;
      const record = flow.createRecord({
        sessionUrl: session.url,
        reservationId: session.reservationId ?? null,
        parentId: currentId,
        file,
      });
      return flow.uploadDirect(record, file, onProgress, {
        persist: options.resumable,
        onTransferred: options.onTransferred,
      });
    }
    const uploaded = await uploadWithProgress(
      proxyUploadPath(currentId, file.name, session.reservationId),
      "POST",
      file,
      mimeType,
      onProgress,
    );
    if (uploaded.status === 401) {
      router.replace("/");
      throw new Error(t("세션이 만료되었습니다"));
    }
    if (uploaded.status < 200 || uploaded.status >= 300) {
      const body = JSON.parse(uploaded.responseText || "null") as {
        error?: string;
      } | null;
      throw new Error(
        typeof body?.error === "string"
          ? t(body.error)
          : t("업로드에 실패했습니다"),
      );
    }
  }

  async function uploadFiles(files: FileList, options = { resumable: true }) {
    setBusy(true);
    setNotice(null);
    // 서버가 알려 준 이유를 그대로 보여준다. 예전에는 실패 개수만 세서
    // "왜 안 되는지"를 화면에서 알 수 없었다.
    const failures: string[] = [];
    const targets = Array.from(files, (file) => ({
      id: crypto.randomUUID(),
      file,
      parentId: currentId,
    }));
    // 동시에 여러 개를 보내므로 진행률은 묶음 전체의 바이트로 센다(#42).
    const totalBytes = targets.reduce((sum, { file }) => sum + file.size, 0);
    const sentBytes = new Map<string, number>();
    let finished = 0;
    const showProgress = (name: string) => {
      const sent = [...sentBytes.values()].reduce((sum, bytes) => sum + bytes, 0);
      setProgress({
        name,
        current: Math.min(finished + 1, targets.length),
        total: targets.length,
        percent: totalBytes > 0
          ? Math.min(100, Math.floor((sent / totalBytes) * 100))
          : 0,
      });
    };
    showProgress(targets[0]?.file.name ?? "");
    activeUploadCountRef.current += 1;
    try {
      const outcomes = await uploadQueue.add(targets, {
        prepare: (group) => requestUploadSessions(uploadSessionJson, group),
        send: async ({ id, file }, session, release) => {
          let counted = false;
          const countFinished = () => {
            if (counted) return;
            counted = true;
            finished += 1;
            sentBytes.set(id, file.size);
            showProgress(file.name);
          };
          try {
            await uploadOne(file, session, (sent) => {
              sentBytes.set(id, sent);
              showProgress(file.name);
            }, {
              ...options,
              onTransferred: () => {
                countFinished();
                release();
                // 나머지를 기다리지 않고 보여 준다. 앞선 읽기는 새 읽기가 대신한다.
                reload();
              },
            });
          } finally {
            countFinished();
          }
        },
      });
      for (const outcome of outcomes) {
        if (outcome.ok) continue;
        failures.push(
          `${outcome.target.file.name}: ${
            outcome.error instanceof Error ? t(outcome.error.message) : t("실패")
          }`,
        );
      }
    } finally {
      activeUploadCountRef.current -= 1;
    }
    setProgress(null);
    setBusy(false);
    setNotice(
      failures.length === 0
        ? { text: t("올렸습니다."), kind: "info" }
        : {
            text: t("올리지 못했습니다 · {failures}", {
              failures: failures.join(" / "),
            }),
            kind: "error",
          },
    );
    reload();
  }

  return (
    <main className={styles.screen}>
      <header className={styles.bar}>
        {selecting ? (
          <>
            <button
              type="button"
              className={styles.backButton}
              onClick={back}
              aria-label={t("고르기 끝내기")}
            >
              ✕
            </button>
            <strong className={styles.title}>
              {t("{count}개 선택", { count: picked.length })}
            </strong>
            <button
              type="button"
              className={styles.logoutButton}
              aria-pressed={
                entries.length > 0 && picked.length === entries.length
              }
              onClick={() =>
                setPickedIds(
                  picked.length === entries.length
                    ? []
                    : entries.map((entry) => entry.id),
                )
              }
            >
              {t("모두")}
            </button>
          </>
        ) : searchMode ? (
          <>
            <button
              type="button"
              className={styles.backButton}
              onClick={back}
              aria-label={t("검색 닫기")}
            >
              ✕
            </button>
            <form
              className={styles.searchForm}
              onSubmit={(event) => {
                event.preventDefault();
                void runSearch(searchQuery);
              }}
            >
              <input
                type="search"
                value={searchQuery}
                placeholder={t("파일 검색")}
                aria-label={t("전체 파일 검색어")}
                spellCheck={false}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
              <button type="submit">{t("검색")}</button>
            </form>
          </>
        ) : (
          <>
            {trail.length > 0 ? (
              <button
                type="button"
                className={styles.backButton}
                onClick={goUp}
                aria-label={t("뒤로")}
              >
                ◀
              </button>
            ) : (
              <span className={styles.brandMark} aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
            )}
            <strong className={styles.title}>{currentName}</strong>
            <button
              type="button"
              className={styles.searchToggle}
              onClick={openSearch}
              aria-label={t("전체 파일 검색")}
            >
              ⌕
            </button>
            {/* 채팅은 승인 참여자 전용 — 손님(키 입장)은 서버가 403이라
                버튼째 감춘다. */}
            {!isGuest && (
              <button
                type="button"
                className={styles.chatToggle}
                onClick={() => open({ layer: "chat" })}
                aria-label={t("채팅")}
              >
                ✉
              </button>
            )}
            {adminHref && (
              <a href={adminHref} className={styles.logoutButton}>
                {t("관리자")}
              </a>
            )}
            {/* 목록 화면에는 작업표시줄이 없다. 나갈 길을 상단에 둔다 — 데스크
                밖으로 나가는 문은 스페이스 선택 하나(로그아웃은 그 화면에),
                손님만 로그아웃 직행이다(#14). */}
            {isGuest ? (
              <LogoutButton locale={locale} className={styles.logoutButton} />
            ) : (
              <a href="/spaces" className={styles.logoutButton}>
                {t("나가기")}
              </a>
            )}
          </>
        )}
      </header>

      {notice && (
        <p
          className={styles.snack}
          data-kind={notice.kind}
          role={notice.kind === "error" ? "alert" : "status"}
          onClick={() => setNotice(null)}
        >
          {notice.text}
          {notice.kind === "error" && (
            <span className={styles.noticeDismiss}>
              {t("(눌러서 닫기)")}
            </span>
          )}
        </p>
      )}
      {error && !known && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {error && known && !notice && (
        <p className={styles.snack} data-kind="stale" role="status">
          {t("연결이 끊겨 마지막으로 본 목록입니다")}
        </p>
      )}

      {pendingUploads.length > 0 && (
        <section
          className={`${styles.notice} ${styles.resumeBanner}`}
          aria-label={t("이어받을 업로드 {count}개", { count: pendingUploads.length })}
        >
          <strong>{t("이어받을 업로드 {count}개", { count: pendingUploads.length })}</strong>
          <ul className={styles.resumeList}>
            {pendingUploads.map((record) => {
              const uploading = resumingUploadId === record.id;
              return (
                <li key={record.id} className={styles.resumeRow} aria-busy={uploading}>
                  <div className={styles.rowText}>
                    <span className={styles.rowName} title={record.name}>{record.name}</span>
                    <span className={styles.rowMeta}>
                      {formatTransferBytes(record.uploadedBytes)} / {formatTransferBytes(record.size)}
                    </span>
                  </div>
                  <div className={styles.resumeActions}>
                    <button
                      type="button"
                      disabled={!allowUpload || busy}
                      onClick={() => {
                        resumeUploadRef.current = record;
                        resumeInputRef.current?.click();
                      }}
                    >
                      {t("파일 다시 선택")}
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => void discardPendingUpload(record)}
                    >
                      {t("버리기")}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {known && !(searchMode && searchState) && (
        <div className={styles.sortBar}>
          <span>{t("{count}개 항목", { count: entries.length })}</span>
          <button
            type="button"
            aria-label={`${t("정렬")}: ${t(SORT_LABELS[order.key])}, ${t(
              order.descending ? "내림차순" : "오름차순",
            )}`}
            disabled={selecting}
            onClick={() => open({ layer: "sort" })}
          >
            {t(SORT_LABELS[order.key])} {order.descending ? "▼" : "▲"}
          </button>
        </div>
      )}

      <ul className={styles.list} ref={listRef} onKeyDown={moveRowFocus}>
        {searchMode && searchState ? (
          searchState.status === "loading" ? (
            <li className={styles.empty} role="status">
              {t("찾는 중")}
            </li>
          ) : searchState.status === "error" ? (
            <li className={styles.empty}>{t("검색하지 못했어요")}</li>
          ) : searchState.results.length === 0 ? (
            <li className={styles.empty}>{t("검색 결과가 없습니다")}</li>
          ) : (
            <>
              {searchState.truncated && (
                <li className={styles.empty}>
                  {t("일부 결과만 표시했습니다")}
                </li>
              )}
              {searchState.results.map((hit) => (
                <li key={hit.entry.id} className={styles.resultItem}>
                  <button
                    type="button"
                    className={styles.row}
                    data-row-id={hit.entry.id}
                    {...longPressProps(
                      hit.entry,
                      // 검색 히트의 실제 위치 기준: 마지막 칸이 부모,
                      // 그 앞 칸이 "상위" 목적지다. 루트 직속이면 없음.
                      hit.breadcrumbs.length >= 2
                        ? hit.breadcrumbs[hit.breadcrumbs.length - 2].id
                        : null,
                    )}
                    onClick={() => {
                      if (consumeLongPress()) return;
                      if (hit.entry.isFolder) {
                        goToCrumbs([
                          ...hit.breadcrumbs,
                          { id: hit.entry.id, name: hit.entry.name },
                        ]);
                      } else {
                        openEntry(
                          hit.entry,
                          searchState.results.map((item) => item.entry),
                        );
                      }
                    }}
                  >
                    <span className={styles.rowIcon} aria-hidden="true">
                      <EntryThumbnail entry={hit.entry} size={28} />
                    </span>
                    <span className={styles.rowText}>
                      <span className={styles.rowName}>{hit.entry.name}</span>
                      <span className={styles.rowMeta}>{hit.path}</span>
                    </span>
                  </button>
                  {!hit.entry.isFolder && (
                    <button
                      type="button"
                      className={`${styles.locButton} ${styles.rowDownload}`}
                      aria-label={t("{name} 원본 내려받기", {
                        name: hit.entry.name,
                      })}
                      onClick={() => download(hit.entry)}
                    >
                      ↓
                    </button>
                  )}
                  {/* 파일을 열지 않고 담긴 폴더로 가는 두 번째 손잡이. */}
                  <button
                    type="button"
                    className={styles.locButton}
                    aria-label={t("원래 위치 열기")}
                    onClick={() => goToCrumbs(hit.breadcrumbs)}
                  >
                    ▶
                  </button>
                </li>
              ))}
            </>
          )
        ) : loading ? (
          <li className={styles.empty} role="status">
            {t("불러오는 중입니다…")}
          </li>
        ) : entries.length === 0 ? (
          <li className={styles.empty}>{t("이 폴더는 비어 있습니다.")}</li>
        ) : (
          entries.map((entry) => (
            <li key={entry.id} className={styles.resultItem}>
              <button
                type="button"
                className={`${styles.row} ${
                  picked.includes(entry) ? styles.rowPicked : ""
                }`}
                data-row-id={entry.id}
                aria-pressed={selecting ? picked.includes(entry) : undefined}
                {...longPressProps(entry, listMoveUpTo)}
                onClick={() => {
                  if (selecting) {
                    togglePicked(entry);
                    return;
                  }
                  if (consumeLongPress()) return;
                  openEntry(entry, entries);
                }}
              >
                {selecting && (
                  <span
                    className={styles.rowCheck}
                    data-checked={picked.includes(entry)}
                    aria-hidden="true"
                  />
                )}
                <span className={styles.rowIcon} aria-hidden="true">
                  <EntryThumbnail entry={entry} size={28} />
                </span>
                <span className={styles.rowText}>
                  <span className={styles.rowName}>{entry.name}</span>
                  {rowMeta(entry) && (
                    <span className={styles.rowMeta}>{rowMeta(entry)}</span>
                  )}
                </span>
                {entry.isFolder && !selecting && (
                  <span className={styles.rowChevron} aria-hidden="true">
                    ▶
                  </span>
                )}
              </button>
              {/* 원본 받기와 메뉴는 길게 누르지 않아도 바로 누를 수 있게 내놓는다(#48·#49). */}
              {!selecting && !entry.isFolder && (
                <button
                  type="button"
                  className={`${styles.locButton} ${styles.rowDownload}`}
                  aria-label={t("{name} 원본 내려받기", { name: entry.name })}
                  onClick={() => download(entry)}
                >
                  ↓
                </button>
              )}
              {!selecting && (
                <button
                  type="button"
                  className={`${styles.locButton} ${styles.rowMenu}`}
                  aria-label={t("{name} 메뉴", { name: entry.name })}
                  onClick={() => openSheet(entry, listMoveUpTo)}
                >
                  ···
                </button>
              )}
            </li>
          ))
        )}
        {allowEdit &&
          trail.length === 0 &&
          !loading &&
          !selecting &&
          !(searchMode && searchState) && (
            <li>
              <button
                type="button"
                className={styles.row}
                data-row-id="trash"
                onClick={() => open({ layer: "trash" })}
              >
                <span className={styles.rowIcon} aria-hidden="true">
                  <TrashCanIcon />
                </span>
                <span className={styles.rowText}>
                  <span className={styles.rowName}>{t("휴지통")}</span>
                </span>
                <span className={styles.rowChevron} aria-hidden="true">
                  ▶
                </span>
              </button>
            </li>
          )}
      </ul>

      {layer === "viewer" && viewer && (
        <MobileImageViewer
          images={viewer.images}
          startId={viewer.startId}
          t={t}
          onShow={(id) => {
            lastViewedIdRef.current = id;
          }}
          onDownload={download}
          onClose={back}
        />
      )}

      {layer === "sort" && (
        <div
          className={styles.sheetBackdrop}
          role="presentation"
          onClick={back}
        >
          <div
            className={styles.sheet}
            role="menu"
            aria-label={t("정렬")}
            onClick={(event) => event.stopPropagation()}
          >
            <strong className={styles.sheetTitle}>{t("정렬")}</strong>
            <div className={styles.sortChoices}>
              {MENU_SORT_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  role="menuitemradio"
                  aria-checked={order.key === key}
                  onClick={() => chooseOrder(pressSortKey(order, key))}
                >
                  {t(SORT_LABELS[key])}
                </button>
              ))}
            </div>
            <div className={styles.sortChoices}>
              {[false, true].map((descending) => (
                <button
                  key={String(descending)}
                  type="button"
                  role="menuitemradio"
                  aria-checked={order.descending === descending}
                  onClick={() => chooseOrder({ ...order, descending })}
                >
                  {descending ? `▼ ${t("내림차순")}` : `▲ ${t("오름차순")}`}
                </button>
              ))}
            </div>
            <button type="button" onClick={back}>
              {t("닫기")}
            </button>
          </div>
        </div>
      )}

      {layer === "trash" && (
        <MobileTrash
          t={t}
          request={mobileJson}
          onClose={back}
          onRestored={reload}
          onNotice={(text, kind) => setNotice({ text, kind })}
        />
      )}

      {chatOpen && (
        <div
          className={styles.sheetBackdrop}
          role="presentation"
          onClick={back}
        >
          <div
            className={styles.chatSheet}
            role="dialog"
            aria-label={t("채팅")}
            onClick={(event) => event.stopPropagation()}
          >
            <div className={styles.chatHead}>
              <strong>{t("채팅")}</strong>
              <button
                type="button"
                aria-label={t("닫기")}
                onClick={back}
              >
                ✕
              </button>
            </div>
            <div className={styles.chatLog} ref={chatLogRef}>
              {chatMessages.length === 0 ? (
                <p className={styles.chatEmpty}>
                  {t("아직 메시지가 없습니다")}
                </p>
              ) : (
                chatMessages.map((message) => (
                  <div
                    key={message.id}
                    className={styles.chatMsg}
                    data-mine={message.mine ? "true" : undefined}
                  >
                    {!message.mine && (
                      <span className={styles.chatName}>{message.name}</span>
                    )}
                    <span className={styles.chatBubble}>{message.text}</span>
                  </div>
                ))
              )}
            </div>
            <form
              className={styles.chatForm}
              onSubmit={(event) => {
                event.preventDefault();
                void sendChat();
              }}
            >
              <input
                value={chatText}
                maxLength={2000}
                placeholder={t("메시지 입력")}
                aria-label={t("메시지 입력")}
                spellCheck={false}
                onChange={(event) => setChatText(event.target.value)}
              />
              <button type="submit" disabled={chatBusy || !chatText.trim()}>
                {t("보내기")}
              </button>
            </form>
          </div>
        </div>
      )}

      {layer === "sheet" && sheet && (
        <div
          className={styles.sheetBackdrop}
          role="presentation"
          // 길게 눌러 열면 손을 뗄 때 click이 이 위로 온다. 새로 누른 것이 아니면 흘려보낸다 —
          // 메뉴가 바로 닫히거나 손가락 밑의 항목이 눌리지 않게.
          onPointerDownCapture={() => {
            suppressClickRef.current = false;
          }}
          onClickCapture={(event) => {
            if (!consumeLongPress()) return;
            event.preventDefault();
            event.stopPropagation();
          }}
          onClick={back}
        >
          <div
            className={styles.sheet}
            role="menu"
            aria-label={t("{name} 메뉴", { name: sheet.entry.name })}
            onClick={(event) => event.stopPropagation()}
          >
            <strong className={styles.sheetTitle}>{sheet.entry.name}</strong>
            {sheetInfo ? (
              <dl className={styles.sheetProps}>
                <dt>{t("올린 사람")}</dt>
                <dd>
                  {/* 공개 폴더 방문자는 "손님 · 이름"(#17 B-4) — 멤버 이름과 섞이지 않게. */}
                  {sheetInfo.uploadedByGuest
                    ? guestDisplayName(sheetInfo.uploadedBy, t)
                    : (sheetInfo.uploadedBy ?? t("기록 없음"))}
                  {sheetInfo.uploadedAt
                    ? ` · ${new Date(sheetInfo.uploadedAt).toLocaleString()}`
                    : ""}
                </dd>
                {!sheet.entry.isFolder && (
                  <>
                    <dt>{t("크기")}</dt>
                    <dd>{formatSize(sheetInfo.size)}</dd>
                  </>
                )}
                <dt>{t("마지막 수정")}</dt>
                <dd>
                  {sheetInfo.modifiedAt
                    ? new Date(sheetInfo.modifiedAt).toLocaleString()
                    : "—"}
                </dd>
                {!sheetInfo.uploadedAt && sheetInfo.createdAt && (
                  <>
                    <dt>{t("올린 날짜")}</dt>
                    <dd>{new Date(sheetInfo.createdAt).toLocaleString()}</dd>
                  </>
                )}
                {mediaFacts(sheetInfo.media).map(([label, value]) => (
                  <Fragment key={label}>
                    <dt>{t(label)}</dt>
                    <dd>{value}</dd>
                  </Fragment>
                ))}
                {sheetInfo.downloadCount !== null && (
                  <>
                    <dt>{t("내려받기")}</dt>
                    <dd>{t("{count}번", { count: sheetInfo.downloadCount })}</dd>
                  </>
                )}
              </dl>
            ) : (
              <>
                {!sheet.entry.isFolder && (
                  <button
                    type="button"
                    onClick={() => {
                      download(sheet.entry);
                      back();
                    }}
                  >
                    {t("원본 내려받기")}
                  </button>
                )}
                {!searchMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setPickedIds([sheet.entry.id]);
                      replace({ layer: "select" });
                    }}
                  >
                    {t("여러 개 고르기")}
                  </button>
                )}
                {/* 권한이 없으면 눌러도 거부되는 것은 아예 보이지 않는다(#49). */}
                {allowEdit && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => sheetRename(sheet.entry)}
                  >
                    {t("이름 바꾸기")}
                  </button>
                )}
                {allowEdit && sheet.moveUpTo && sheet.entry.version && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => sheetMoveUp(sheet.entry, sheet.moveUpTo!)}
                  >
                    {t("상위 폴더로 이동")}
                  </button>
                )}
                {allowEdit && !sheet.entry.isFolder && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => sheetQuickLink(sheet.entry)}
                  >
                    {t("1시간 빠른 공유")}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => sheetProperties(sheet.entry)}
                >
                  {t("속성")}
                </button>
                {sheet.entry.isFolder && allowUpload && (
                  <div
                    className={styles.sheetSwatches}
                    role="group"
                    aria-label={t("폴더 색")}
                  >
                    <button
                      type="button"
                      className={styles.sheetSwatch}
                      data-color="default"
                      title={t("기본")}
                      aria-label={t("기본")}
                      disabled={busy}
                      onClick={() => sheetColor(sheet.entry, null)}
                    />
                    {FOLDER_COLOR_IDS.map((colorId) => (
                      <button
                        key={colorId}
                        type="button"
                        className={styles.sheetSwatch}
                        data-color={colorId}
                        title={t(FOLDER_COLOR_LABELS[colorId])}
                        aria-label={t(FOLDER_COLOR_LABELS[colorId])}
                        disabled={busy}
                        onClick={() => sheetColor(sheet.entry, colorId)}
                      />
                    ))}
                  </div>
                )}
                {allowEdit && (
                  <button
                    type="button"
                    className={styles.sheetDanger}
                    disabled={busy}
                    onClick={() => sheetTrash(sheet.entry)}
                  >
                    {t("휴지통에 넣기")}
                  </button>
                )}
              </>
            )}
            <button type="button" onClick={back}>
              {t("닫기")}
            </button>
          </div>
        </div>
      )}

      {progress && (
        <div className={styles.uploadProgress} role="status">
          <span className={styles.uploadProgressName}>
            {t("올리는 중 {current}/{total}", {
              current: progress.current,
              total: progress.total,
            })}
            {" · "}
            {progress.name}
          </span>
          <progress max={100} value={progress.percent} />
          <span className={styles.uploadPercent}>{progress.percent}%</span>
        </div>
      )}

      {downloads.summary.total > 0 && (
        <div className={styles.uploadProgress} role="status">
          {formatVisitorDownloadStatus(downloads.summary, t)}
        </div>
      )}

      {selecting && (
        <nav className={styles.dock} aria-label={t("고른 것에 할 일")}>
          <button
            type="button"
            disabled={busy || pickedFiles.length === 0}
            onClick={downloadPicked}
          >
            {t("다운로드")}
          </button>
          {allowEdit && listMoveUpTo && (
            <button
              type="button"
              disabled={busy || picked.length === 0}
              onClick={() =>
                changePicked("move", (entry) => moveOne(entry, listMoveUpTo))
              }
            >
              {t("상위 폴더로")}
            </button>
          )}
          {allowEdit && (
            <button
              type="button"
              disabled={busy || picked.length === 0}
              onClick={trashPicked}
            >
              {t("휴지통")}
            </button>
          )}
        </nav>
      )}

      {allowUpload && !selecting && (
        <nav className={styles.dock}>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
          >
            <span aria-hidden="true">⬆</span>
            {t("올리기")}
          </button>
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            disabled={busy}
          >
            <span aria-hidden="true">◉</span>
            {t("사진 찍기")}
          </button>
          <button type="button" onClick={createFolder} disabled={busy}>
            <span aria-hidden="true">＋</span>
            {t("새 폴더")}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className={styles.hiddenInput}
            onChange={(event) => {
              if (event.target.files?.length) {
                void uploadFiles(event.target.files);
              }
              event.target.value = "";
            }}
          />
          <input
            ref={resumeInputRef}
            type="file"
            className={styles.hiddenInput}
            onChange={(event) => {
              const file = event.target.files?.[0];
              const record = resumeUploadRef.current;
              event.target.value = "";
              resumeUploadRef.current = null;
              if (!file || !record) return;
              if (!matchPendingUpload([record], file)) {
                setNotice({
                  text: t("선택한 파일이 이어받을 업로드와 다릅니다 · {name}", {
                    name: record.name,
                  }),
                  kind: "error",
                });
                return;
              }
              void resumePendingUpload(record, file);
            }}
          />
          {/* capture는 폰에서 카메라를 바로 연다. 카메라가 없는 환경은
              브라우저가 알아서 파일 선택으로 폴백한다. 업로드는 위와 같은
              직행 경로(uploadFiles → uploadOne)라 크기 상한이 없다. */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className={styles.hiddenInput}
            onChange={(event) => {
              if (event.target.files?.length) {
                void uploadFiles(event.target.files, { resumable: false });
              }
              event.target.value = "";
            }}
          />
        </nav>
      )}
    </main>
  );
}
