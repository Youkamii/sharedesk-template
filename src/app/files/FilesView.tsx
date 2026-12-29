"use client";

import { shareUrl, apiPath, spaceSlugFromPathname } from "@/lib/client/api-path";
import type {
  CSSProperties,
  Dispatch,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  SetStateAction,
} from "react";
import {
  Fragment,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import {
  classifyMoveFailure,
  confirmedMoveEntries,
  dragTerminalAction,
  foldersAwaitingIdle,
  isDragPointer,
  needsDetachedFolderRefresh,
  shouldRetryFolderReconciliation,
  windowsContainingFolder,
} from "@/lib/client/file-move";
import {
  batchMutationNotice,
  removeSelectedLayoutKeys,
  selectLayoutsInRectangle,
  type BatchSelection,
  type SelectionRect,
} from "@/lib/client/batch-selection";
import {
  isDesktopArrowKey,
  moveDesktopKeyboardSelection,
  rangeDesktopSelection,
  reconcileDesktopKeyboardSelection,
  shouldIgnoreDesktopSelectionKeydown,
  toggleDesktopSelectionKey,
  type DesktopArrowKey,
  type DesktopKeyboardSelectionState,
  type DesktopSelectableIcon,
} from "@/lib/client/desktop-keyboard-selection";
import {
  downloadFileName,
  downloadOriginal,
  fileActivationAction,
  previewUrl,
} from "@/lib/client/file-activation";
import {
  LARGE_DOWNLOAD_BYTES,
  DOWNLOAD_CONCURRENCY,
  downloadPercent,
  downloadQueueSummary,
  newDownloadItem,
  nextDownloadStarts,
  parseContentLength,
  patchDownloadItem,
  pruneFinishedDownloads,
  retryDownloadItem,
  startDownloads,
  type DownloadItem,
} from "@/lib/client/download-queue";
import {
  folderImagePreviewEntries,
  nearbyFolderImages,
  nextPreviewKey,
  previewRows,
} from "@/lib/client/folder-side-preview";
import {
  detailColumns,
  formatDateTime,
  kindLabel,
  mediaFacts,
} from "@/lib/client/entry-info";
import {
  pressSortKey,
  SORT_LABELS,
  sortedBy,
} from "@/lib/client/entry-sort";
import {
  arrangeIcons,
  arrangeRows,
  columnsWidth,
  readFolderViews,
  saveFolderView,
  SHARED_VIEW,
  shownOrder,
  withOrder,
  type Arrangement,
  type EntryBox,
  type FolderView,
} from "@/lib/client/folder-view";
import {
  collectDroppedTree,
  droppedDirectoryEntries,
  folderPathKey,
  isFolderExistsConflict,
  matchExistingFolder,
  planFolderUpload,
  resolveUploadTargets,
} from "@/lib/client/folder-upload";
import {
  gridColumnsFor,
  gridSpot,
  ICON_HEIGHT,
  ICON_INSET_X,
  ICON_INSET_Y,
  ICON_WIDTH,
  snapToGrid,
  type Spot,
} from "@/lib/client/icon-grid";
import {
  movesTo,
  undoableIn,
  undoOf,
  unchangedSince,
  type SharedMove,
} from "@/lib/client/shared-layout";
import {
  groupLayoutMigrationTargets,
  migrateEntryLayoutKey,
  migrateLayoutKey,
  migrateLayoutKeys,
  type LayoutMigrationTarget,
} from "@/lib/client/layout-key-migration";
import { previewDiscardReason } from "@/lib/client/preview-draft";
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
import { uploadResponseBody } from "@/lib/client/upload-entry";
import {
  createUploadQueue,
  proxyUploadPath,
  requestUploadSessions,
  uploadIsActive,
  uploadSummary,
  type UploadItem,
} from "@/lib/client/upload-queue";
import { createSerialQueue } from "@/lib/serial-queue";
import {
  moveRootDesktopGroup,
  normalizeRootDesktopLayout,
  ROOT_DESKTOP_BASE_BOUNDS,
  rootDesktopBoundsForViewport,
  rootDesktopGrid,
  type RootDesktopCorrection,
} from "@/lib/client/root-desktop-layout";
import { useAutoDismissNotice } from "@/lib/client/use-auto-dismiss-notice";
import {
  badgeFolders,
  clearNewBadgeStores,
  countNewEntries,
  entryTime,
  folderSeenAt,
  foldersDueForCount,
  isNewEntry,
  markFolderSeen,
  newBadgeStorageKey,
  newBadgeText,
  observeList,
  openNewBadgeStore,
  ownUploadIndex,
  pruneBadgeCache,
  rememberOwnUpload,
  ROOT_SEEN_DELAY_MS,
  settleOwnUploads,
  type NewBadgeState,
  type NewBadgeStore,
} from "@/lib/client/new-badges";
import { createApiJson, readBody } from "@/lib/client/api-json";
import {
  errorMessage,
  isAbortError,
  isPassingFailure,
} from "@/lib/client/errors";
import {
  normalizePresenceSnapshot,
  presenceTabId,
} from "@/lib/client/presence-tab";
import {
  formatTransferBytes,
  transferProgressText,
  type TransferProgress,
  uploadWithProgress,
} from "@/lib/client/transfer";
import {
  nextUpdateRunState,
  UPDATE_RUN_POLL_MS,
  type UpdateRunInfo,
  type UpdateRunState,
} from "@/lib/client/update-run";
import {
  isEditableTextPreview,
  previewKindOf,
  type PreviewKind,
} from "@/lib/preview";
import {
  docUrl,
  LOCALE_BCP47,
  translate,
  type Locale,
} from "@/lib/i18n";
import { MAX_LAYOUT_UPDATES } from "@/lib/layout-batch-size";
import { guestDisplayName } from "@/lib/nickname";
import type { RecentActor } from "@/lib/recent-files";
import type { EntryMedia } from "@/lib/storage/types";
import {
  FOLDER_COLOR_IDS,
  type FolderColorId,
} from "@/lib/folder-color-ids";
import {
  filterEntriesByLabel,
  labelColorsInUse,
  nextLabelFilter,
} from "@/lib/client/label-filter";
import { canEdit, canUpload, type SessionRole } from "@/lib/roles";
import { widgetDownloadTarget } from "@/lib/widget-download";
import LanguageMenu from "../LanguageToggle";
import EntryThumbnail from "./EntryThumbnail";
import SidePreviewImage from "./SidePreviewImage";
import SidePreviewResizer from "./SidePreviewResizer";
import AnimatedWallpaper from "./AnimatedWallpaper";
import {
  saveWallpaperChoice,
  takeLegacyWallpaperChoice,
} from "@/lib/client/wallpaper-choice";
import {
  WALLPAPERS,
  wallpaperById,
  wallpaperThumb,
  type WallpaperId,
} from "@/lib/wallpapers";
import { rememberFolder } from "@/lib/client/folder-memory";
import { keepListFresh } from "@/lib/client/list-polling";
import { runLimited } from "@/lib/client/run-limited";
import type { ResizeEdge, WindowRect } from "@/lib/client/window-resize";
import {
  openingSize,
  readWindowSizes,
  saveWindowSize,
  type PlacedWindowKind,
  type WindowSizes,
} from "@/lib/client/window-sizes";
import {
  ResizeEdges,
  trackWindowDrag,
  windowSizeStyle,
} from "./window-frame";
import { DetailCells, DetailsHeader, detailTemplate } from "./DetailRows";
import ViewMenu, { SubMenu, type SharedLayoutActions } from "./ViewMenu";
import PixelFileIcon from "./PixelFileIcon";
import TrashCanIcon from "./TrashCanIcon";
import UploadPanel from "./UploadPanel";
import ShareDialog from "./ShareDialog";
import ShareLinkDialog from "./ShareLinkDialog";
import CliTokenDialog from "./CliTokenDialog";
import QuickLinkWindow from "./QuickLinkWindow";
import DeskImportWindow from "./DeskImportWindow";
import MobileFilesView from "./MobileFilesView";
import ShareLinksWindow from "./ShareLinksWindow";
import RecentFilesWindow from "./RecentFilesWindow";
import ChatPanel from "./ChatPanel";
import type { ShareLink } from "@/lib/share-links";
import styles from "./desktop.module.css";
import {
  fitLogicalRect,
  folderAddress,
  logicalClientCoordinate,
  logicalPointerDelta,
  logicalViewportFor,
  MOBILE_LAYOUT_MAX_WIDTH,
  nextNotepadName,
  reconcileSavedDraft,
  renamedCrumbsFromEntries,
  uiScaleForViewport,
  windowRoom,
  TASK_BAR,
  TOP_BAR,
} from "./ui-scale";

type Entry = {
  id: string;
  layoutKey: string;
  name: string;
  isFolder: boolean;
  size: number | null;
  modifiedAt: string | null;
  createdAt?: string;
  mimeType: string | null;
  media?: EntryMedia;
  version: string | null;
};

type UploadSession =
  | { mode: "direct"; url: string; reservationId?: string }
  | { mode: "proxy"; reservationId?: string };

type Placement = { x: number; y: number; version: number };

type LayoutSnapshot = {
  folderIdentity: string | null;
  revision: number;
  positions: Record<string, Placement>;
};

type FolderData = LayoutSnapshot & {
  entries: Entry[];
  loading: boolean;
  error: string | null;
  layoutError: string | null;
  // 마지막 확인에 실패해 지금 목록이 낡았을 수 있다.
  stale?: boolean;
  // 올린 사람(layoutKey마다). 자세히 보기(#57)일 때만 받는다.
  uploaders?: Readonly<Record<string, RecentActor>>;
};

type Crumb = { id: string; name: string };

type TrashEntry = Entry & { version: string; trashedAt: string | null };

type PreviewWindowState = {
  instanceId: number;
  entry: Entry;
  // 방향키로 넘길 목록이 있는 자리(바탕화면이나 폴더 창). 검색 결과처럼 자리가 없으면 null.
  scopeId: string | null;
  kind: PreviewKind;
  x: number;
  y: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
  text: string | null;
  originalText: string | null;
  textLoading: boolean;
  textError: string | null;
  textSaveError: string | null;
  textReadOnlyReason: string | null;
  textSaving: boolean;
  textConflict: boolean;
};

type FolderNoteWindowState = {
  instanceId: number;
  folderId: string;
  folderName: string;
  path: Crumb[];
  x: number;
  y: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
  content: string;
  originalContent: string;
  version: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  conflict: boolean;
};

type DragGhostState = {
  entry: Entry;
  count: number;
  clientX: number;
  clientY: number;
};

type SelectionRectangleState = SelectionRect & {
  scopeId: string;
};

type InternalDropTarget =
  | { kind: "folder"; folderId: string; highlightKey: string }
  | { kind: "trash"; highlightKey: "trash" };

type AddressState = {
  value: string;
  busy: boolean;
  error: string | null;
};

type PresenceMember = {
  name: string;
  isSelf: boolean;
  transfers: Array<TransferProgress & { updatedAt: number }>;
};

type PresenceState = {
  count: number;
  members: PresenceMember[];
  loading: boolean;
  error: string | null;
  open: boolean;
};

type UpdateStatusResponse = {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  repository: string | null;
  workflowUrl: string | null;
  configured: boolean;
  canDispatch: boolean; // 저장소 + 토큰 모두 유효 → 원클릭 실행 가능
  // 원본 저장소에 별을 남겼는지. 토큰이 없어 확인할 수 없으면 null.
  starred: boolean | null;
  run: UpdateRunInfo | null;
  error?: string;
};

type UpdatePanelState = {
  loading: boolean;
  status: UpdateStatusResponse | null;
  loadError: string | null;
};

type TrashWindowState = {
  x: number;
  y: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
  entries: TrashEntry[];
  loading: boolean;
  error: string | null;
  busyId: string | null;
  confirmId: string | null; // 완전삭제 2단계 확인 대상 ("__empty__"는 비우기)
};

type SearchResult = {
  entry: Entry;
  parentId: string;
  breadcrumbs: Crumb[];
  path: string;
};

type SearchWindowState = {
  instanceId: number;
  query: string;
  scopeFolderId: string;
  scopePath: Crumb[];
  x: number;
  y: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
  results: SearchResult[];
  loading: boolean;
  error: string | null;
  truncated: boolean;
  explored: number;
};

type DeskWindow = {
  id: string;
  path: Crumb[];
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
  sidePreviewLayoutKey: string | null;
  view: FolderView;
  // 이 창에서 본 폴더들의 보는 방법. 되돌아가면 보던 대로 보인다.
  seenViews: Readonly<Record<string, FolderView>>;
  // 라벨 필터(#16 C-7) — 이 창·이 폴더에서만. 폴더를 옮기면(같은 폴더로 돌아와도) 비운다.
  labelFilter: FolderColorId | null;
  // NEW 점의 기준(#16 C-2) — 이 창이 지금 폴더의 목록을 처음 받은 순간의 확인 기준.
  // 아직 목록을 못 받았으면 null(폴더를 옮기면 다시 null).
  newBaseline: { at: number | null } | null;
  restoreRect?: { x: number; y: number; width: number; height: number };
  data: FolderData;
};

type ContextMenuState = {
  x: number;
  y: number;
  scopeId: string;
  entry?: Entry;
  searchResult?: SearchResult;
  opener: HTMLElement | null;
  // 다중 선택 상태에서 연 항목 메뉴만 "선택한 N개 다운로드" 줄을 얹는다(0이면 없음).
  batchDownload?: number;
  // 도구 줄의 "보기·정렬" 단추로 열었다.
  viewOnly?: boolean;
};

type SharedFolder = { folderId: string; folderIdentity: string };

// 함께 쓰는 자리를 한꺼번에 바꾼 뒤 되돌릴 자리(#56). 창이 아니라 폴더에 묶여 있어, 창을 닫거나
// 다른 폴더로 간 뒤에도 되돌릴 수 있다.
type LayoutUndo = SharedFolder & {
  notice: string;
  moves: readonly SharedMove[];
};

type ScopedRequest = {
  generation: number;
  controller: AbortController;
};

type LayoutSaveNode = {
  scopeId: string;
  folderId: string;
  folderIdentity: string;
  generation: number;
  entry: Entry;
  controller: AbortController | null;
  next: { x: number; y: number } | null;
  inFlight: boolean;
  baseVersion: number;
  expectedRevision?: number;
  rootCorrectionToken?: string;
};

type DialogState =
  | { kind: "create"; scopeId: string; value: string }
  | { kind: "rename"; scopeId: string; entry: Entry; value: string }
  | { kind: "delete"; scopeId: string; entries: Entry[] };

// 항목 속성(#14) — 일반 데스크의 "속성"과 같은 자리.
type EntryDownloadRecord = {
  at: string;
  by: string;
  viaPublicLink?: boolean;
};

type EntryProperties = {
  entry: {
    id: string;
    name: string;
    isFolder: boolean;
    size: number | null;
    modifiedAt: string | null;
    mimeType: string | null;
    createdAt: string | null;
    media: EntryMedia | null;
  };
  uploadedBy: string | null;
  uploadedAt: string | null;
  // 공개 폴더 방문자가 올렸으면 true(#17 B-4) — "손님 · 이름"으로 보인다.
  uploadedByGuest: boolean;
  // 관리자가 아니면 null — 화면에서 줄 자체를 감춘다.
  downloadCount: number | null;
  downloads: EntryDownloadRecord[] | null;
  // 공유 링크로 받아 간 횟수·마지막 시각(#17 B-7) — downloads 목록과 따로
  // 센다. 관리자가 아니면 null.
  linkDownloadCount: number | null;
  lastLinkDownloadAt: string | null;
};

type PropertiesState = {
  entry: Entry;
  // 현 폴더의 상대 주소를 절대 주소로 취급해 만든 값.
  address: string;
  loading: boolean;
  data: EntryProperties | null;
  error: string | null;
};

type UtilityWindowState = {
  minimized: boolean;
  maximized: boolean;
  z: number;
};

const DIALOG_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

// 별을 남기는 원본 저장소. 서버가 알려 주지 않을 때 쓰는 기본 주소다.
const STAR_PAGE_URL = "https://github.com/Youkamii/sharedesk-template";

// 데스크톱 위젯 내려받기(#27). 사이드바는 손잡이 클릭 뒤에만 그려져 서버 HTML에 없으므로
// 서버(navigator 없음 또는 Node.js UA)와 브라우저의 값이 달라도 hydration과 무관하다.
const WIDGET_DOWNLOAD = widgetDownloadTarget(
  typeof navigator === "undefined" ? undefined : navigator.userAgent,
);

const ROOT_ID = "root";
const ROOT_SCOPE = "desktop";
// 창을 "뒤로 보내기"할 때의 z — 모든 창(zRef는 20부터) 뒤, 휴지통(z-index 10) 앞.
const BACK_WINDOW_Z = 11;
const DOWNLOAD_FIRST_STORAGE_KEY = "sharedesk.download-first";
const SIDE_PREVIEW_WIDTH_STORAGE_KEY = "sharedesk.side-preview-width";
// 옆 미리보기에서 작은 그림을 미리 받아 둘 앞뒤 장수.
const SIDE_PREVIEW_NEARBY = 8;
const SNAP_TO_GRID_STORAGE_KEY = "sharedesk.snap-to-grid";
// 창 좌우 테두리. 창 안의 너비를 재기 전에 쓴다.
const WINDOW_BORDERS = 4;
// 이 안에 다시 누르면 더블클릭이다.
const DOUBLE_CLICK_MS = 500;
// 줄이 창을 꽉 채워도 빈 곳을 누르거나 끌어 고를 수 있게 남기는 자리.
const DETAILS_FREE_HEIGHT = 44;
const VIEW_MENU_WIDTH = 252;
const VIEW_MENU_HEIGHT = 372;
const UNDO_NOTICE_MS = 12_000;
const REMEMBERED_UNDOS = 10;
const PLANE_MIN_HEIGHT = 220;
const MAX_LOGICAL_COORDINATE = 1_000_000;

// 폴더 색 스와치의 표시 이름(#14) — i18n 키.
const FOLDER_COLOR_LABELS: Record<FolderColorId, string> = {
  red: "빨강",
  orange: "주황",
  yellow: "노랑",
  green: "초록",
  blue: "파랑",
  indigo: "남색",
  violet: "보라",
};
const ROOT_DESKTOP_CORRECTION_RETRY_MS = 1_500;
const LAYOUT_POLL_MS = 5_000;
const PRESENCE_HEARTBEAT_MS = 30_000;
const DETACHED_LIST_SCOPE_PREFIX = "detached-folder:";
const TEXT_EDIT_LIMIT = 1024 * 1024;
// 역할 4단계(#80): 편집 권한이 없는 역할에게 편집 화면을 읽기 전용으로 보여 줄 때의 사유.
const ROLE_READONLY_REASON = "저장 권한이 없어 읽기 전용입니다.";

// 다시 읽기에 실패했을 때. 보던 목록이 있으면 잠깐의 실패로 치우지 않고, 구석에 작게 알린 뒤
// 다음 확인에서 다시 읽는다(#50).
function folderAfterFailure(
  current: FolderData,
  error: unknown,
  fallback: string,
): FolderData {
  return current.entries.length > 0 && isPassingFailure(error)
    ? { ...current, loading: false, stale: true }
    : { ...current, loading: false, error: errorMessage(error, fallback) };
}

function blankFolder(loading = true): FolderData {
  return {
    entries: [],
    folderIdentity: null,
    positions: {},
    revision: 0,
    loading,
    error: null,
    layoutError: null,
  };
}

function mergeFolderData(current: FolderData, incoming: FolderData): FolderData {
  if (
    current.folderIdentity &&
    incoming.folderIdentity &&
    current.folderIdentity !== incoming.folderIdentity
  ) {
    return incoming;
  }
  const merged = {
    ...incoming,
    uploaders: incoming.uploaders ?? current.uploaders,
  };
  if (incoming.revision >= current.revision) return merged;
  return {
    ...merged,
    revision: current.revision,
    positions: current.positions,
  };
}

function sortedEntries(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) =>
    a.isFolder === b.isFolder
      ? a.name.localeCompare(b.name, "ko")
      : a.isFolder
        ? -1
        : 1,
  );
}

function subscribeViewport(listener: () => void) {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
}

function viewportSnapshot() {
  return `${window.innerWidth}:${window.innerHeight}`;
}

function useViewport() {
  const snapshot = useSyncExternalStore(
    subscribeViewport,
    viewportSnapshot,
    () => "1280:720",
  );
  const [width, height] = snapshot.split(":").map(Number);
  return { width, height };
}


function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

// 보는 방법을 기억하는 이름. 바탕화면과 루트 폴더의 id는 어느 스페이스에서나 같아 스페이스를 붙인다.
function viewKey(spaceSlug: string | null, folderId: string) {
  return folderId === ROOT_ID || folderId === ROOT_SCOPE
    ? `${spaceSlug ?? ""}/${folderId}`
    : folderId;
}

function detachedListScope(folderId: string) {
  return `${DETACHED_LIST_SCOPE_PREFIX}${folderId}`;
}

function defaultPlacement(index: number): Placement {
  return { ...gridSpot(index), version: 0 };
}

function beginScopedRequest(
  requests: Map<string, ScopedRequest>,
  scopeId: string,
) {
  const previous = requests.get(scopeId);
  previous?.controller.abort();
  const request = {
    generation: (previous?.generation ?? 0) + 1,
    controller: new AbortController(),
  };
  requests.set(scopeId, request);
  return request;
}

function cancelScopedRequest(
  requests: Map<string, ScopedRequest>,
  scopeId: string,
) {
  requests.get(scopeId)?.controller.abort();
  requests.delete(scopeId);
}

function finishScopedRequest(
  requests: Map<string, ScopedRequest>,
  scopeId: string,
  request: ScopedRequest,
) {
  if (requests.get(scopeId) === request) requests.delete(scopeId);
}

function abortAllRequests(requests: Map<string, ScopedRequest>) {
  for (const request of requests.values()) request.controller.abort();
  requests.clear();
}

function formatSize(bytes: number | null) {
  if (bytes === null) return "폴더";
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function formatDate(iso: string | null, dateLocale: string) {
  if (!iso) return "수정일 없음";
  return new Date(iso).toLocaleString(dateLocale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

// 서버가 준 저장소 주소는 링크로 그대로 열리므로 GitHub 주소만 신뢰한다.
function resolveStarPageUrl(value: unknown): string {
  return typeof value === "string" && value.startsWith("https://github.com/")
    ? value
    : STAR_PAGE_URL;
}

function isEditableTextEntry(entry: Entry) {
  return isEditableTextPreview(entry);
}

function canOpenPreviewInNewTab(entry: Entry) {
  return previewKindOf(entry) !== null && !isEditableTextEntry(entry);
}

function entryOpenLabel(
  entry: Entry,
  folderLabel: string,
  unsupportedLabel: string,
) {
  if (entry.isFolder) return folderLabel;
  if (isEditableTextEntry(entry)) return "메모장으로 편집";
  return previewKindOf(entry) ? "ShareDesk에서 열기" : unsupportedLabel;
}

function searchContextMenuHeight(entry: Entry, allowEdit: boolean) {
  const shareHeight = allowEdit ? 80 : 0;
  if (entry.isFolder) return 105 + shareHeight;
  return (canOpenPreviewInNewTab(entry) ? 183 : 148) + shareHeight;
}

// 우클릭 메뉴의 색 스와치 줄(폴더 색 #14·파일 라벨 색 #16 C-7) — .colorSwatchRow 위아래 6px + 16px 칸.
const COLOR_SWATCH_ROW_HEIGHT = 28;

function itemContextMenuHeight(
  entry: Entry,
  isAdmin: boolean,
  hasParent: boolean,
  allowEdit: boolean,
  // 다중 선택 일괄 다운로드 줄이 붙으면 그만큼 메뉴가 길어진다.
  batchDownload = 0,
  // 색 스와치 줄은 올릴 수 있는 역할(upload)이면 파일·폴더 모두에 붙는다.
  colorRow = false,
) {
  // 편집 권한이 없으면 열기·새 탭·다운로드만 남는다 (구분선·편집 그룹 제거).
  const fullHeight = allowEdit
    ? (isAdmin ? 250 : 205) + (hasParent ? 45 : 0)
    : 125;
  // 빠른 1시간 공유와 링크 관리 두 줄은 파일·폴더 모두에 붙는다.
  const shareLinkHeight = allowEdit ? 70 : 0;
  const batchHeight =
    (batchDownload > 1 ? 35 : 0) +
    shareLinkHeight +
    (colorRow ? COLOR_SWATCH_ROW_HEIGHT : 0);
  if (!previewKindOf(entry)) return fullHeight - 70 + batchHeight;
  return (
    (canOpenPreviewInNewTab(entry) ? fullHeight : fullHeight - 35) + batchHeight
  );
}

function desktopContextMenuHeight(allowUpload: boolean, allowEdit: boolean) {
  // 새 폴더·파일 업로드와 구분선은 업로드 권한, 새 메모장(내용 저장이 필요)은
  // 편집 권한이 있을 때만 나온다. 배경 선택은 관리자 설정으로 옮겨 여기 없다.
  return allowUpload ? (allowEdit ? 239 : 204) : 124;
}

function previewTextReadOnlyReason(
  preview: PreviewWindowState,
  allowEdit: boolean,
) {
  if (!allowEdit) return ROLE_READONLY_REASON;
  if (preview.textReadOnlyReason) return preview.textReadOnlyReason;
  if (!isEditableTextEntry(preview.entry)) {
    return ".txt 파일만 여기에서 편집할 수 있습니다.";
  }
  if (!preview.entry.version) {
    return "최신 버전 정보를 확인할 수 없어 읽기 전용입니다. 새로고침 후 다시 열어 주세요.";
  }
  return null;
}

function MenuButton({
  children,
  onClick,
  danger = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`${styles.menuItem} ${danger ? styles.menuDanger : ""}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export default function FilesView({
  userName,
  userEmail,
  isAdmin,
  isGuest,
  role,
  canSendFeedback,
  locale,
  allowMemberLocale,
  initialNickname = null,
  spaceSlug,
  publicFolderIds = [],
  initialFolderColors = {},
  initialWallpaperId = null,
}: {
  userName: string;
  userEmail: string;
  isAdmin: boolean;
  isGuest: boolean;
  role: SessionRole;
  canSendFeedback: boolean;
  locale: Locale;
  allowMemberLocale: boolean;
  // 데스크 표시용 닉네임(#13). 기본 데스크 명단이 진실 원천이고, null이면
  // 입장 때 정하라는 다이얼로그를 연다. 손님은 항상 null.
  initialNickname?: string | null;
  // 공개 폴더로 등록된 폴더 id들(#14) — 아이콘에 공유 배지를 얹는다.
  // 등록은 항상 루트라 루트 스코프에서만 대조하면 된다.
  publicFolderIds?: string[];
  // 폴더 색 맵(layoutKey → 색, #14). SSR 시드 후 변경은 로컬로 갱신한다.
  initialFolderColors?: Record<string, FolderColorId>;
  // 이 브라우저가 고른 배경(쿠키, #50) — 첫 화면부터 그 그림 하나만 받는다.
  initialWallpaperId?: string | null;
  spaceSlug: string | null;
}) {
  const router = useRouter();
  const adminHref = isAdmin ? (spaceSlug ? `/${spaceSlug}/admin` : "/admin") : null;
  // 언어는 쿠키 → 서버 재렌더로 바뀌므로 ref로 최신 값을 잡아 두면
  // useCallback 안에서도 항상 현재 언어로 번역된다.
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const t = useCallback(
    (text: string, vars?: Record<string, string | number>) =>
      translate(localeRef.current, text, vars),
    [],
  );
  const dateLocale = LOCALE_BCP47[locale];
  const updateGuideUrl = docUrl("UPDATE", locale);
  const widgetGuideUrl = docUrl("WIDGET", locale);
  // 역할 4단계(#80): 권한이 없는 조작 UI는 조용히 숨긴다(비활성보다 숨김).
  // 게스트는 서버가 viewer로 내려 주므로 별도 게스트 분기가 필요 없다.
  const allowUpload = canUpload(role);
  const allowEdit = canEdit(role);
  const viewport = useViewport();
  // 좁은 화면은 목록 화면(MobileFilesView)이 대신한다.
  const narrow =
    viewport.width > 0 && viewport.width < MOBILE_LAYOUT_MAX_WIDTH;
  const uiScale = uiScaleForViewport(viewport.width, viewport.height);
  const logicalViewport = logicalViewportFor(
    viewport.width,
    viewport.height,
    uiScale,
  );
  const rootCanvasRef = useRef<HTMLDivElement>(null);
  const windowCanvasRefs = useRef(new Map<string, HTMLDivElement>());
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const shareDialogOpenerRef = useRef<HTMLElement | null>(null);
  const shareLinkOpenerRef = useRef<HTMLElement | null>(null);
  const propertiesOpenerRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const dialogOpenerRef = useRef<HTMLElement | null>(null);
  const feedbackDialogRef = useRef<HTMLElement>(null);
  const feedbackDialogOpenerRef = useRef<HTMLElement | null>(null);
  const feedbackRequestIdRef = useRef<string | null>(null);
  const previewRef = useRef<HTMLElement>(null);
  const previewOpenerRef = useRef<{
    element: HTMLElement;
    scopeId: string;
    entryId: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resumeInputRef = useRef<HTMLInputElement>(null);
  const resumeUploadRef = useRef<PendingUpload | null>(null);
  const pendingUploadFlowRef = useRef<PendingUploadFlow | null>(null);
  const uploadScopeRef = useRef(ROOT_SCOPE);
  const rootDataRef = useRef<FolderData>(blankFolder());
  // 본 폴더의 마지막 목록(#50). 다시 열면 이것부터 보여 주고 뒤에서 최신으로 바꾼다.
  const rememberedFoldersRef = useRef(new Map<string, FolderData>());
  const windowsRef = useRef<DeskWindow[]>([]);
  const listRequestsRef = useRef(new Map<string, ScopedRequest>());
  const layoutRequestsRef = useRef(new Map<string, ScopedRequest>());
  const addressRequestsRef = useRef(new Map<string, ScopedRequest>());
  const previewInstanceRef = useRef(0);
  const previewLoadControllerRef = useRef<AbortController | null>(null);
  const previewSaveControllerRef = useRef<AbortController | null>(null);
  const previewWindowRef = useRef<PreviewWindowState | null>(null);
  const folderNoteInstanceRef = useRef(0);
  const folderNoteLoadControllerRef = useRef<AbortController | null>(null);
  const folderNoteSaveControllerRef = useRef<AbortController | null>(null);
  const folderNoteWindowRef = useRef<FolderNoteWindowState | null>(null);
  const searchInstanceRef = useRef(0);
  const searchControllerRef = useRef<AbortController | null>(null);
  const updateDialogRef = useRef<HTMLElement>(null);
  const updateDialogOpenerRef = useRef<HTMLElement | null>(null);
  const starConsentDialogRef = useRef<HTMLElement>(null);
  const starConsentOpenerRef = useRef<HTMLElement | null>(null);
  const updateControllerRef = useRef<AbortController | null>(null);
  const updateRequestIdRef = useRef(0);
  // 원클릭 실행 전용 — 패널 닫기(closeUpdatePanel)가 위 ref를 abort해도 진행 폴링은 살아야 한다.
  const updateRunControllerRef = useRef<AbortController | null>(null);
  const updateRunRequestIdRef = useRef(0);
  const updateRunRef = useRef<UpdateRunState | null>(null);
  const presenceControllerRef = useRef<AbortController | null>(null);
  const presenceReadControllerRef = useRef<AbortController | null>(null);
  const presenceRequestIdRef = useRef(0);
  const presenceReadRequestIdRef = useRef(0);
  const activeTransfersRef = useRef(new Map<string, TransferProgress>());
  // 동시 다운로드 목록(#103) — 화면 갱신용 state와 별개로, 큐 계산은 항상
  // 최신 값이 필요하므로 ref를 단일 진실 원천으로 두고 state는 거울로 쓴다.
  const downloadItemsRef = useRef<DownloadItem[]>([]);
  const transferStartedAtRef = useRef(new Map<string, number>());
  const transferRemovalTimersRef = useRef(new Map<string, number>());
  const presenceReportTimerRef = useRef<number | null>(null);
  const folderMutationVersionsRef = useRef(new Map<string, number>());
  const pendingFolderMutationsRef = useRef(new Map<string, number>());
  const folderIdleWaitersRef = useRef(
    new Map<string, Set<() => void>>(),
  );
  const foldersNeedingRefreshRef = useRef(new Set<string>());
  const savingPositionKeysRef = useRef(new Set<string>());
  const movingEntryIdsRef = useRef(new Set<string>());
  // 아이콘별 저장 큐 — 저장 중에도 자유롭게 다시 끌 수 있고, 항상 최신 좌표
  // 하나만 전송한다. 서버 왕복(구글 업로드 ~2초)이 체감되지 않게 하는 장치.
  const saveQueueRef = useRef(new Map<string, LayoutSaveNode>());
  const layoutSaveGenerationsRef = useRef(new Map<string, number>());
  const invalidateLayoutSavesForIdentityChangeRef = useRef<
    (
      scopeId: string,
      currentIdentity: string | null,
      incomingIdentity: string | null,
    ) => void
  >(() => undefined);
  const applySnapshotRef = useRef<
    (scopeId: string, folderId: string, snapshot: LayoutSnapshot) => void
  >(() => undefined);
  const draggingKeysRef = useRef(new Set<string>());
  const zRef = useRef(20);
  const windowIdRef = useRef(0);
  const suppressedClickRef = useRef(new Set<string>());
  const suppressedCanvasClickRef = useRef(new Set<string>());
  const keyboardSelectionRef = useRef<{
    scopeId: string;
    state: DesktopKeyboardSelectionState;
  } | null>(null);
  const transientPositionsRef = useRef<Record<string, Placement>>({});
  const rootDesktopCorrectionAttemptRef = useRef("");
  const rootDesktopCorrectionRetryRef = useRef<{
    token: string;
    timer: number | null;
    retried: boolean;
  }>({ token: "", timer: null, retried: false });
  const queueRootDesktopCorrectionsRef = useRef<
    (
      corrections: RootDesktopCorrection[],
      expectedRevision: number,
      correctionToken: string,
    ) => boolean
  >(() => false);

  const [rootData, setRootData] = useState<FolderData>(() => blankFolder());
  const [deskWindows, setDeskWindows] = useState<DeskWindow[]>([]);
  const [selected, setSelected] = useState<BatchSelection>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  // 바탕화면을 보는 방법(#56). 폴더 창의 것은 창마다 DeskWindow.view에 있다.
  const [desktopView, setDesktopView] = useState<FolderView>(SHARED_VIEW);
  const desktopViewRef = useRef(desktopView);
  const [snapDrops, setSnapDrops] = useState(false);
  // 최근 것부터.
  const [layoutUndos, setLayoutUndos] = useState<readonly LayoutUndo[]>([]);
  // 정렬한 아이콘이 한 줄에 몇 개 들어가는지(창 id마다).
  const [iconColumns, setIconColumns] = useState<
    Readonly<Record<string, number>>
  >({});
  const iconColumnsRef = useRef(iconColumns);
  // 함께 쓰는 자리를 한꺼번에 저장하고 있는 폴더들.
  const sharedSavesRef = useRef(new Set<string>());
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [shareEntry, setShareEntry] = useState<Entry | null>(null);
  // 외부 공유 링크 창의 대상 파일 (관리자·수정 가능 역할 전용).
  const [shareLinkEntry, setShareLinkEntry] = useState<Entry | null>(null);
  // CLI 연결 창(#34) — 사이드바에서 연다. 손님은 토큰을 만들 수 없어 항목이 없다.
  const [cliTokenOpen, setCliTokenOpen] = useState(false);
  const [properties, setProperties] = useState<PropertiesState | null>(null);
  const [quickLinkWindow, setQuickLinkWindow] =
    useState<UtilityWindowState | null>(null);
  const [shareLinksWindow, setShareLinksWindow] =
    useState<UtilityWindowState | null>(null);
  const [shareLinksRevision, setShareLinksRevision] = useState(0);
  // 다른 데스크의 공유 링크를 받아 이 데스크로 복사하는 창.
  const [deskImportWindow, setDeskImportWindow] =
    useState<UtilityWindowState | null>(null);
  // 최근 파일 창(#16 C-1) — 사이드바에서 연다. 최소화하면 그리지 않아 60초 갱신도 멈춘다.
  const [recentWindow, setRecentWindow] =
    useState<UtilityWindowState | null>(null);
  // 채팅은 작업표시줄의 독립 기능이다. 처음부터 최소화 상태로 살아 있어야
  // 창을 열기 전 도착한 새 메시지도 낮은 빈도의 폴링으로 알릴 수 있다.
  const [chatWindow, setChatWindow] = useState({ minimized: true, z: 0 });
  const [chatUnread, setChatUnread] = useState(0);
  // 상단 바 새로고침 단추(#33) — 목록·배지·접속자는 직접 다시 읽고, 자기
  // 폴링을 가진 채팅·최근 파일 창에는 tick을 올려 즉시 읽게 한다.
  const [refreshTick, setRefreshTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  // 우측 가장자리 사이드바(#11) — 링크·데스크 임포트·공개 폴더 입장.
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [publicFolders, setPublicFolders] = useState<
    { id: string; name: string; url: string }[]
  >([]);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const sidebarHandleRef = useRef<HTMLButtonElement | null>(null);

  // 안 본 새 파일 NEW 배지(#16 C-2) — 규칙과 시각은 src/lib/client/new-badges.ts(서버 시각만
  // 쓴다). 기록은 이 브라우저 localStorage에만. 화면의 점은 그 자리를 처음 연 순간의 기준으로
  // 그리고(창마다의 기준은 DeskWindow.newBaseline), 저장값은 목록을 받을 때마다 오른다.
  const newBadgeStoreRef = useRef<NewBadgeStore | null>(null);
  const [newBadges, setNewBadges] = useState<NewBadgeState | null>(null);
  // 바탕화면 점의 기준 — 이 탭에서 바탕화면 목록을 처음 받은 순간의 확인 기준(탭 동안 고정).
  const [rootNewBaseline, setRootNewBaseline] = useState<{
    at: number | null;
  } | null>(null);
  const rootNewBaselineRef = useRef(rootNewBaseline);
  rootNewBaselineRef.current = rootNewBaseline;
  // 바탕화면에 10초 머물렀는가 — 그 뒤부터 목록을 받을 때마다 루트 확인 기준을 올린다.
  const [rootDwelled, setRootDwelled] = useState(false);
  const rootDwelledRef = useRef(rootDwelled);
  rootDwelledRef.current = rootDwelled;
  // 폴더 아이콘 배지용 하위 목록 — 폴더 id → 바로 아래 항목과 센 회차의 시각(주기 계산용).
  const [badgeChildren, setBadgeChildren] = useState<
    Record<string, { entries: Entry[]; fetchedAt: number }>
  >({});
  const badgeChildrenRef = useRef(badgeChildren);
  badgeChildrenRef.current = badgeChildren;
  // 30초 목록 확인이 배지 세기를 함께 부른다(아래에서 채운다).
  const refreshFolderBadgesRef = useRef<() => Promise<void>>(async () => {});
  const newBadgesReady = newBadges !== null;
  const ownUploads = useMemo(() => ownUploadIndex(newBadges), [newBadges]);

  const updateNewBadges = useCallback(
    (change: (state: NewBadgeState) => NewBadgeState) => {
      const store = newBadgeStoreRef.current;
      if (store) setNewBadges(store.update(change));
    },
    [],
  );

  // 폴더 색·공유 배지(#14).
  const [folderColors, setFolderColors] =
    useState<Record<string, FolderColorId>>(initialFolderColors);
  const publicFolderIdSet = useMemo(
    () => new Set(publicFolderIds),
    [publicFolderIds],
  );

  // 폴더 창 라벨 필터(#16 C-7) — 창마다 따로인 화면 상태라 DeskWindow.labelFilter에 둔다.
  // 창을 닫으면 함께 사라지고, 창이 다른 폴더로 가면(같은 폴더로 돌아와도) 비운다.
  function windowVisibleEntries(item: DeskWindow): Entry[] {
    return filterEntriesByLabel(
      item.data.entries,
      folderColors,
      item.labelFilter,
    ) as Entry[];
  }

  function pressLabelFilter(windowId: string, pressed: FolderColorId | null) {
    setSelected((current) => (current?.scopeId === windowId ? null : current));
    setDeskWindows((current) =>
      current.map((item) => {
        if (item.id !== windowId) return item;
        const labelFilter = nextLabelFilter(item.labelFilter, pressed);
        // 걸러져 숨는 항목을 옆에서 미리 보던 중이면 미리보기를 닫는다.
        const keepPreview =
          item.sidePreviewLayoutKey !== null &&
          filterEntriesByLabel(item.data.entries, folderColors, labelFilter).some(
            (entry) => entry.layoutKey === item.sidePreviewLayoutKey,
          );
        return {
          ...item,
          labelFilter,
          sidePreviewLayoutKey: keepPreview ? item.sidePreviewLayoutKey : null,
        };
      }),
    );
  }

  // 폴더 색(#14)과 파일 라벨 색(#16 C-7)은 같은 저장소·같은 권한(upload)을 쓴다.
  async function applyFolderColor(entry: Entry, color: FolderColorId | null) {
    setContextMenu(null);
    try {
      const body = await apiJson<{ colors: Record<string, FolderColorId> }>(
        apiPath("/api/desktop/folder-color"),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: entry.id, color }),
        },
      );
      setFolderColors(body.colors);
    } catch (error) {
      setNotice(
        errorMessage(
          error,
          entry.isFolder
            ? t("폴더 색을 저장하지 못했습니다")
            : t("라벨 색을 저장하지 못했습니다"),
        ),
      );
    }
  }

  // 열 때마다 입장 가능한 공개 폴더 목록을 새로 받는다(등록·기간 변화 반영).
  useEffect(() => {
    if (!sidebarOpen) return;
    let alive = true;
    void (async () => {
      try {
        const response = await fetch(apiPath("/api/public-folders"), {
          cache: "no-store",
        });
        const body = (await response.json().catch(() => null)) as {
          folders?: { id: string; name: string; url: string }[];
        } | null;
        if (!alive || !response.ok) return;
        setPublicFolders(Array.isArray(body?.folders) ? body.folders : []);
      } catch {
        // 목록 실패는 조용히 무시 — 사이드바의 다른 항목은 그대로 쓸 수 있다.
      }
    })();
    return () => {
      alive = false;
    };
  }, [sidebarOpen]);

  // Escape·바깥 클릭으로 닫기.
  useEffect(() => {
    if (!sidebarOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setSidebarOpen(false);
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (sidebarRef.current?.contains(target)) return;
      if (sidebarHandleRef.current?.contains(target)) return;
      setSidebarOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [sidebarOpen]);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackDraft, setFeedbackDraft] = useState({
    subject: "",
    message: "",
  });
  // 닉네임(#13): 접속 인원·우측 하단에 보이는 표시 이름. 없으면 입장 때 묻는다.
  const [nickname, setNickname] = useState<string | null>(initialNickname);
  const [nicknameOpen, setNicknameOpen] = useState(
    () => !isGuest && initialNickname === null,
  );
  // 이름 클릭은 "바꾸시겠습니까?" 확인부터(#14). 입장 때 처음 정하는
  // 자동 오픈은 확인 없이 바로 입력이다.
  const [nicknameStage, setNicknameStage] = useState<"confirm" | "edit">(() =>
    initialNickname === null ? "edit" : "confirm",
  );
  const [nicknameDraft, setNicknameDraft] = useState(initialNickname ?? "");
  const [nicknameBusy, setNicknameBusy] = useState(false);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [notice, setNotice] = useAutoDismissNotice();
  const [dragOverScope, setDragOverScope] = useState<string | null>(null);
  const [activeTransfers, setActiveTransfers] = useState<TransferProgress[]>([]);
  const [downloadItems, setDownloadItems] = useState<DownloadItem[]>([]);
  const [downloadPanelOpen, setDownloadPanelOpen] = useState(false);
  // 업로드 준비와 완료 알림이 함께 쓰는 줄(#42).
  const [uploadLock] = useState(createSerialQueue);
  const [uploadQueue] = useState(() => createUploadQueue(uploadLock));
  const [uploadItems, setUploadItems] = useState<UploadItem[]>([]);
  const uploadItemsRef = useRef<UploadItem[]>([]);
  const [uploadPanelOpen, setUploadPanelOpen] = useState(false);
  const uploadRefreshRef = useRef<{ folders: Set<string>; timer: number | null }>({
    folders: new Set(),
    timer: null,
  });
  const transferPaintTimerRef = useRef<number | null>(null);
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [resumePanelOpen, setResumePanelOpen] = useState(false);

  const [transientPositions, setTransientPositions] = useState<
    Record<string, Placement>
  >({});
  const [savingPositions, setSavingPositions] = useState<Set<string>>(
    () => new Set(),
  );
  const [clock, setClock] = useState<Date | null>(null);
  // 아이콘 드래그로 이동할 때: 끌리는 아이콘(히트테스트 제외용)과 드롭 대상 하이라이트.
  const [draggingKeys, setDraggingKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const [trashWindow, setTrashWindow] = useState<TrashWindowState | null>(null);
  const [searchWindow, setSearchWindow] =
    useState<SearchWindowState | null>(null);
  const [rootSearchQuery, setRootSearchQuery] = useState("");
  const [folderSearchQueries, setFolderSearchQueries] = useState<
    Record<string, string>
  >({});
  const [updateStatus, setUpdateStatus] =
    useState<UpdateStatusResponse | null>(null);
  const [updatePanel, setUpdatePanel] = useState<UpdatePanelState | null>(null);
  // 업데이트 전 별 남기기 동의 창. 열려 있으면 업데이트 패널 위에 뜬다.
  const [starConsent, setStarConsent] = useState<{ starPageUrl: string } | null>(
    null,
  );
  const [updateRun, setUpdateRun] = useState<UpdateRunState | null>(null);
  const [previewWindow, setPreviewWindow] =
    useState<PreviewWindowState | null>(null);
  const [folderNoteWindow, setFolderNoteWindow] =
    useState<FolderNoteWindowState | null>(null);
  const [dragGhost, setDragGhost] = useState<DragGhostState | null>(null);
  const [selectionRectangle, setSelectionRectangle] =
    useState<SelectionRectangleState | null>(null);
  const [addressStates, setAddressStates] = useState<
    Record<string, AddressState>
  >({});
  const [presence, setPresence] = useState<PresenceState>({
    count: 0,
    members: [],
    loading: true,
    error: null,
    open: false,
  });
  const [previewFocusRequest, setPreviewFocusRequest] = useState(0);
  const [sidePreviewWidth, setSidePreviewWidth] = useState<number | null>(null);
  // 창 종류마다 마지막으로 맞춘 크기(#52) — 다음에 열 때 그 크기로 연다.
  const [windowSizes, setWindowSizes] = useState<WindowSizes>({});
  const windowSizesRef = useRef(windowSizes);
  windowSizesRef.current = windowSizes;
  const [downloadFirst, setDownloadFirst] = useState(false);
  const [rootDesktopCorrectionRetryTick, setRootDesktopCorrectionRetryTick] =
    useState(0);
  const resetRootDesktopCorrectionRetry = useCallback((token = "") => {
    const current = rootDesktopCorrectionRetryRef.current;
    if (current.timer !== null) window.clearTimeout(current.timer);
    rootDesktopCorrectionRetryRef.current = {
      token,
      timer: null,
      retried: false,
    };
  }, []);
  const trackRootDesktopCorrectionToken = useCallback(
    (token: string) => {
      if (rootDesktopCorrectionRetryRef.current.token === token) return;
      resetRootDesktopCorrectionRetry(token);
    },
    [resetRootDesktopCorrectionRetry],
  );
  // 고른 배경은 쿠키에 있어 서버가 처음부터 그 그림으로 그려 보낸다(#50).
  const [wallpaperId, setWallpaperId] = useState(
    () => wallpaperById(initialWallpaperId).id,
  );
  const wallpaper = wallpaperById(wallpaperId);

  rootDataRef.current = rootData;
  windowsRef.current = deskWindows;
  desktopViewRef.current = desktopView;
  iconColumnsRef.current = iconColumns;
  previewWindowRef.current = previewWindow;
  folderNoteWindowRef.current = folderNoteWindow;
  transientPositionsRef.current = transientPositions;
  updateRunRef.current = updateRun;
  // 바탕화면은 1280x720 고정이 아니라 창 크기를 배율로 나눈 논리 크기다.
  // 아이콘 경계를 상수로 박아두면 넓은 화면에서 우측·하단이 통째로 죽는다(#14).
  const rootDesktopBounds = useMemo(
    () =>
      rootDesktopBoundsForViewport(
        logicalViewport.width,
        logicalViewport.height,
      ),
    [logicalViewport.width, logicalViewport.height],
  );
  const rootDesktopBoundsRef = useRef(rootDesktopBounds);
  rootDesktopBoundsRef.current = rootDesktopBounds;
  const rootDesktopLayout = useMemo(
    () =>
      normalizeRootDesktopLayout(rootData.entries, rootData.positions, {
        reserveSidebar: true,
        bounds: rootDesktopBounds,
      }),
    [rootData.entries, rootData.positions, rootDesktopBounds],
  );
  // 자세히 보기의 "올린 사람". 최근 파일 창과 같은 이름을 쓴다.
  const uploaderName = useCallback(
    (data: FolderData, entry: Entry) => {
      const uploader = data.uploaders?.[entry.layoutKey];
      if (!uploader) return null;
      return uploader.guest
        ? guestDisplayName(uploader.name, t)
        : (uploader.name ?? t("멤버"));
    },
    [t],
  );
  // 정렬하거나 자세히 보는 곳의 순서와 자리(#56·#57). 함께 쓰는 자리 그대로 보는 곳은 없다.
  const arrangements = useMemo(() => {
    const next = new Map<string, Arrangement<Entry>>();
    if (desktopView.icons) {
      next.set(
        ROOT_SCOPE,
        arrangeIcons(sortedBy(rootData.entries, desktopView.icons), {
          columns: gridColumnsFor(rootDesktopBounds.width),
          cells: rootDesktopGrid(rootDesktopBounds),
        }),
      );
    }
    for (const item of deskWindows) {
      const order = shownOrder(item.view);
      if (!order) continue;
      const entries = sortedBy(
        filterEntriesByLabel(item.data.entries, folderColors, item.labelFilter),
        order,
        (entry) => uploaderName(item.data, entry),
      );
      next.set(
        item.id,
        item.view.details
          ? arrangeRows(
              entries,
              detailColumns(item.data.entries, { uploader: !isGuest }),
            )
          : arrangeIcons(entries, {
              columns:
                iconColumns[item.id] ??
                gridColumnsFor(item.width - WINDOW_BORDERS),
            }),
      );
    }
    return next;
  }, [
    deskWindows,
    desktopView.icons,
    folderColors,
    iconColumns,
    isGuest,
    rootData.entries,
    rootDesktopBounds,
    uploaderName,
  ]);
  // 창 크기뿐 아니라 옆 미리보기도 아이콘이 놓일 너비를 바꾼다. 화면에서 재되, 누른 직후에는
  // 다시 놓지 않는다 — 첫 클릭에 미리보기가 열리거나 닫히며 아이콘이 움직이면 더블클릭의 두 번째
  // 클릭이 다른 파일에 떨어진다.
  const flowingWindows = deskWindows
    .filter(
      (item) => !item.minimized && !item.view.details && item.view.icons,
    )
    .map((item) => item.id)
    .join();
  useEffect(() => {
    if (narrow || !flowingWindows) return;
    const measured = new Map<HTMLElement, number>();
    // 마지막으로 줄을 세웠을 때의 높이. 창이 줄어든 뒤의 높이로는 무엇이 보이고 있었는지 알 수 없다.
    const heights = new Map<HTMLElement, number>();
    let pressedAt = -Infinity;
    let timer = 0;
    // 방금 누르거나 방향키로 고른 아이콘.
    const cursorIcon = (scopeId: string, canvas: HTMLElement) => {
      const cursor = keyboardSelectionRef.current;
      const entry =
        cursor?.scopeId === scopeId &&
        windowsRef.current
          .find((item) => item.id === scopeId)
          ?.data.entries.find(
            ({ layoutKey }) => layoutKey === cursor.state.focusLayoutKey,
          );
      return entry
        ? canvas.querySelector(`[data-entry-id="${CSS.escape(entry.id)}"]`)
            ?.parentElement
        : null;
    };
    const place = (canvases: HTMLElement[]) => {
      const changed = canvases.flatMap((canvas) => {
        const id = canvas.dataset.canvasScope!;
        const columns = measured.get(canvas)!;
        if (iconColumnsRef.current[id] === columns) return [];
        // 보이던 것만 따라간다. 화면 밖에 있던 것까지 찾아가면 보던 자리를 빼앗는다.
        const icon = cursorIcon(id, canvas);
        const height = Math.max(canvas.clientHeight, heights.get(canvas) ?? 0);
        const followed =
          icon &&
          icon.offsetTop < canvas.scrollTop + height &&
          icon.offsetTop + icon.offsetHeight > canvas.scrollTop
            ? icon
            : null;
        return [{ id, columns, canvas, followed }];
      });
      canvases.forEach((canvas) => heights.set(canvas, canvas.clientHeight));
      if (changed.length === 0) return;
      flushSync(() =>
        setIconColumns((current) => ({
          ...current,
          ...Object.fromEntries(changed.map(({ id, columns }) => [id, columns])),
        })),
      );
      for (const { canvas, followed } of changed) {
        if (!followed) continue;
        const bottom = followed.offsetTop + followed.offsetHeight;
        canvas.scrollTop = clamp(
          canvas.scrollTop,
          bottom - canvas.clientHeight,
          followed.offsetTop,
        );
      }
    };
    const settle = () => {
      window.clearTimeout(timer);
      // 기다리는 사이 또 눌렀으면 그때부터 다시 기다린다.
      const wait = pressedAt + DOUBLE_CLICK_MS - performance.now();
      if (wait > 0) timer = window.setTimeout(settle, wait);
      else place([...measured.keys()]);
    };
    const observer = new ResizeObserver((changes) => {
      const appeared: HTMLElement[] = [];
      for (const change of changes) {
        const canvas = change.target as HTMLElement;
        // 화면에서 치워진 것은 너비가 0으로 온다.
        if (canvas.clientWidth === 0) continue;
        if (!measured.has(canvas)) appeared.push(canvas);
        measured.set(canvas, gridColumnsFor(canvas.clientWidth));
      }
      place(appeared);
      settle();
    });
    const onPress = (event: PointerEvent) => {
      // 창 모서리를 끄는 동안에는 바로바로 다시 놓는다.
      if ((event.target as Element).closest("[data-edge]")) return;
      pressedAt = performance.now();
    };
    for (const id of flowingWindows.split(",")) {
      const canvas = document.querySelector(`[data-canvas-scope="${id}"]`);
      if (canvas) observer.observe(canvas);
    }
    window.addEventListener("pointerdown", onPress, true);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("pointerdown", onPress, true);
    };
  }, [flowingWindows, narrow]);
  const dialogOpen = dialog !== null;
  const updatePanelOpen = updatePanel !== null;
  const starConsentOpen = starConsent !== null;
  const updateAvailable = Boolean(updateStatus?.updateAvailable);
  // 진행 폴링과 버튼 잠금이 함께 쓰는 "실행이 아직 달리는 중" 판정
  const updateRunActive =
    updateRun !== null &&
    (updateRun.phase === "starting" ||
      updateRun.phase === "running" ||
      updateRun.phase === "deploying");

  const fetchFolder = useCallback(
    async (
      folderId: string,
      signal: AbortSignal,
      uploaders = false,
    ): Promise<FolderData> => {
      const listResponse = await fetch(
        apiPath(
          `/api/drive/list?folderId=${encodeURIComponent(folderId)}${uploaders ? "&uploaders=1" : ""}`,
        ),
        { cache: "no-store", signal },
      );
      if (listResponse.status === 401) {
        router.replace("/");
        throw new Error(t("세션이 만료되었습니다"));
      }
      const listBody = await readBody(listResponse, signal);
      if (!listResponse.ok) {
        throw Object.assign(
          new Error(listBody?.error ?? t("폴더를 불러오지 못했습니다")),
          { status: listResponse.status },
        );
      }

      const snapshot: LayoutSnapshot = listBody.layout ?? {
        folderIdentity: null,
        revision: 0,
        positions: {},
      };
      const layoutError =
        typeof listBody.layoutError === "string" ? listBody.layoutError : null;

      return {
        entries: Array.isArray(listBody.entries) ? listBody.entries : [],
        uploaders: listBody.uploaders,
        folderIdentity: snapshot.folderIdentity ?? null,
        positions: snapshot.positions ?? {},
        revision: snapshot.revision ?? 0,
        loading: false,
        error: null,
        layoutError,
      };
    },
    [router, t],
  );

  const loadRoot = useCallback(
    async (quiet = false) => {
      if ((pendingFolderMutationsRef.current.get(ROOT_ID) ?? 0) > 0) {
        foldersNeedingRefreshRef.current.add(ROOT_ID);
        return false;
      }
      const request = beginScopedRequest(listRequestsRef.current, ROOT_SCOPE);
      const mutationVersion = folderMutationVersionsRef.current.get(ROOT_ID) ?? 0;
      if (!quiet) {
        setRootData((current) => ({ ...current, loading: true, error: null }));
      }
      try {
        const data = await fetchFolder(ROOT_ID, request.controller.signal);
        if (
          listRequestsRef.current.get(ROOT_SCOPE) !== request ||
          (pendingFolderMutationsRef.current.get(ROOT_ID) ?? 0) > 0 ||
          (folderMutationVersionsRef.current.get(ROOT_ID) ?? 0) !==
            mutationVersion
        ) {
          if (
            (pendingFolderMutationsRef.current.get(ROOT_ID) ?? 0) > 0 ||
            (folderMutationVersionsRef.current.get(ROOT_ID) ?? 0) !==
              mutationVersion
          ) {
            foldersNeedingRefreshRef.current.add(ROOT_ID);
          }
          return false;
        }
        invalidateLayoutSavesForIdentityChangeRef.current(
          ROOT_SCOPE,
          rootDataRef.current.folderIdentity,
          data.folderIdentity,
        );
        propagateFolderNames(data.entries);
        setRootData((current) =>
          (folderMutationVersionsRef.current.get(ROOT_ID) ?? 0) ===
          mutationVersion
            ? mergeFolderData(current, data)
            : current,
        );
        return true;
      } catch (error) {
        if (
          isAbortError(error) ||
          listRequestsRef.current.get(ROOT_SCOPE) !== request ||
          (folderMutationVersionsRef.current.get(ROOT_ID) ?? 0) !==
            mutationVersion
        ) {
          if (
            (pendingFolderMutationsRef.current.get(ROOT_ID) ?? 0) > 0 ||
            (folderMutationVersionsRef.current.get(ROOT_ID) ?? 0) !==
              mutationVersion
          ) {
            foldersNeedingRefreshRef.current.add(ROOT_ID);
          }
          return false;
        }
        setRootData((current) =>
          folderAfterFailure(
            current,
            error,
            t("바탕화면을 불러오지 못했습니다"),
          ),
        );
        return false;
      } finally {
        finishScopedRequest(listRequestsRef.current, ROOT_SCOPE, request);
      }
    },
    [fetchFolder, t],
  );

  const loadDeskWindow = useCallback(
    async (
      windowId: string,
      folderId: string,
      quiet = false,
      details = windowsRef.current.find((item) => item.id === windowId)?.view
        .details,
    ) => {
      if ((pendingFolderMutationsRef.current.get(folderId) ?? 0) > 0) {
        foldersNeedingRefreshRef.current.add(folderId);
        return false;
      }
      const request = beginScopedRequest(listRequestsRef.current, windowId);
      const mutationVersion =
        folderMutationVersionsRef.current.get(folderId) ?? 0;
      if (!quiet) {
        setDeskWindows((current) =>
          current.map((item) =>
            item.id === windowId && item.path.at(-1)?.id === folderId
              ? { ...item, data: { ...item.data, loading: true, error: null } }
              : item,
          ),
        );
      }
      try {
        const data = await fetchFolder(
          folderId,
          request.controller.signal,
          details,
        );
        if (
          listRequestsRef.current.get(windowId) !== request ||
          (pendingFolderMutationsRef.current.get(folderId) ?? 0) > 0 ||
          (folderMutationVersionsRef.current.get(folderId) ?? 0) !==
            mutationVersion
        ) {
          if (
            (pendingFolderMutationsRef.current.get(folderId) ?? 0) > 0 ||
            (folderMutationVersionsRef.current.get(folderId) ?? 0) !==
              mutationVersion
          ) {
            foldersNeedingRefreshRef.current.add(folderId);
          }
          return false;
        }
        const currentWindow = windowsRef.current.find(
          (item) => item.id === windowId && item.path.at(-1)?.id === folderId,
        );
        invalidateLayoutSavesForIdentityChangeRef.current(
          windowId,
          currentWindow?.data.folderIdentity ?? null,
          data.folderIdentity,
        );
        propagateFolderNames(data.entries);
        setDeskWindows((current) =>
          (folderMutationVersionsRef.current.get(folderId) ?? 0) ===
          mutationVersion
            ? current.map((item) =>
                item.id === windowId && item.path.at(-1)?.id === folderId
                  ? { ...item, data: mergeFolderData(item.data, data) }
                  : item,
              )
            : current,
        );
        return true;
      } catch (error) {
        if (
          isAbortError(error) ||
          listRequestsRef.current.get(windowId) !== request ||
          (folderMutationVersionsRef.current.get(folderId) ?? 0) !==
            mutationVersion
        ) {
          if (
            (pendingFolderMutationsRef.current.get(folderId) ?? 0) > 0 ||
            (folderMutationVersionsRef.current.get(folderId) ?? 0) !==
              mutationVersion
          ) {
            foldersNeedingRefreshRef.current.add(folderId);
          }
          return false;
        }
        // 사라졌거나 더는 볼 수 없는 폴더다 — 다시 열 때 옛 목록을 보여 주지 않는다.
        if (!isPassingFailure(error)) {
          rememberedFoldersRef.current.delete(folderId);
        }
        setDeskWindows((current) =>
          current.map((item) =>
            item.id === windowId && item.path.at(-1)?.id === folderId
              ? {
                  ...item,
                  data: folderAfterFailure(
                    item.data,
                    error,
                    t("폴더를 불러오지 못했습니다"),
                  ),
                }
              : item,
          ),
        );
        return false;
      } finally {
        finishScopedRequest(listRequestsRef.current, windowId, request);
      }
    },
    [fetchFolder, t],
  );

  const loadLayout = useCallback(
    async (scopeId: string, folderId: string) => {
      const request = beginScopedRequest(layoutRequestsRef.current, scopeId);
      try {
        const response = await fetch(
          apiPath(`/api/desktop/layout?folderId=${encodeURIComponent(folderId)}`),
          { cache: "no-store", signal: request.controller.signal },
        );
        if (response.status === 401) {
          router.replace("/");
          throw new Error(t("세션이 만료되었습니다"));
        }
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          throw Object.assign(
            new Error(body?.error ?? t("공유 배치를 불러오지 못했습니다")),
            { status: response.status },
          );
        }
        if (layoutRequestsRef.current.get(scopeId) !== request) return;
        // 저장 응답과 같은 병합 규칙(revision 단조성 + layoutError 초기화)을 쓴다.
        applySnapshotRef.current(scopeId, folderId, body as LayoutSnapshot);
      } catch (error) {
        if (
          isAbortError(error) ||
          layoutRequestsRef.current.get(scopeId) !== request
        ) {
          return;
        }
        // 잠깐 끊긴 것이면 보던 배치가 그대로 맞다.
        if (isPassingFailure(error)) return;
        const layoutError = errorMessage(
          error,
          t("공유 배치를 불러오지 못했습니다"),
        );
        if (scopeId === ROOT_SCOPE) {
          setRootData((current) => ({ ...current, layoutError }));
          return;
        }
        setDeskWindows((current) =>
          current.map((item) =>
            item.id === scopeId && item.path.at(-1)?.id === folderId
              ? { ...item, data: { ...item.data, layoutError } }
              : item,
          ),
        );
      } finally {
        finishScopedRequest(layoutRequestsRef.current, scopeId, request);
      }
    },
    [router, t],
  );

  useEffect(() => {
    // 폰의 목록 화면은 자기 폴더를 스스로 읽는다. 보이지 않는 데스크까지 읽지 않는다.
    if (narrow) return;
    const pollLayouts = () => {
      void loadLayout(ROOT_SCOPE, ROOT_ID);
      for (const item of windowsRef.current) {
        const folderId = item.path.at(-1)?.id;
        if (folderId && !item.minimized) {
          void loadLayout(item.id, folderId);
        }
      }
    };
    const pollLists = () => {
      void loadRoot(true);
      for (const item of windowsRef.current) {
        const folderId = item.path.at(-1)?.id;
        if (folderId && !item.minimized) {
          void loadDeskWindow(item.id, folderId, true);
        }
      }
      // 폴더 아이콘의 NEW 배지(#16 C-2)도 이 확인에 얹어 센다(폴더마다 2분에 한 번).
      void refreshFolderBadgesRef.current();
    };
    const initial = window.setTimeout(() => void loadRoot(), 0);
    const layoutPoll = window.setInterval(() => {
      if (!document.hidden) pollLayouts();
    }, LAYOUT_POLL_MS);
    const stopLists = keepListFresh(pollLists);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(layoutPoll);
      stopLists();
    };
  }, [loadDeskWindow, loadLayout, loadRoot, narrow]);

  useEffect(() => {
    const remembered = rememberedFoldersRef.current;
    for (const item of deskWindows) {
      const folderId = item.path.at(-1)?.id;
      if (!folderId || item.data.loading || item.data.error) continue;
      rememberFolder(remembered, folderId, item.data);
    }
  }, [deskWindows]);

  useEffect(() => {
    if (document.activeElement === document.body) {
      rootCanvasRef.current?.focus({ preventScroll: true });
    }
  }, []);

  // 탭 식별값·응답 정리는 위젯 화면과 공유한다 (src/lib/client/presence-tab.ts)
  const getPresenceTabId = useCallback(() => presenceTabId(), []);

  const applyPresenceSnapshot = useCallback((body: unknown) => {
    setPresence((current) => ({
      ...current,
      ...normalizePresenceSnapshot(body),
      loading: false,
      error: null,
    }));
  }, []);

  const refreshPresence = useCallback(async () => {
    const requestId = presenceRequestIdRef.current + 1;
    presenceRequestIdRef.current = requestId;
    presenceControllerRef.current?.abort();
    const controller = new AbortController();
    presenceControllerRef.current = controller;
    setPresence((current) => ({ ...current, loading: true, error: null }));
    try {
      const response = await fetch(apiPath("/api/presence"), {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tabId: getPresenceTabId(),
          transfers: [...activeTransfersRef.current.values()],
        }),
        signal: controller.signal,
      });
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error ?? t("접속 인원을 불러오지 못했습니다"));
      }
      if (presenceRequestIdRef.current !== requestId) return;
      applyPresenceSnapshot(body);
    } catch (error) {
      if (
        controller.signal.aborted ||
        presenceRequestIdRef.current !== requestId
      ) {
        return;
      }
      setPresence((current) => ({
        ...current,
        loading: false,
        error: errorMessage(error, t("접속 인원을 불러오지 못했습니다")),
      }));
    } finally {
      if (presenceControllerRef.current === controller) {
        presenceControllerRef.current = null;
      }
    }
  }, [applyPresenceSnapshot, getPresenceTabId, router, t]);

  const readPresence = useCallback(async () => {
    const requestId = presenceReadRequestIdRef.current + 1;
    presenceReadRequestIdRef.current = requestId;
    presenceReadControllerRef.current?.abort();
    const controller = new AbortController();
    presenceReadControllerRef.current = controller;
    try {
      const response = await fetch(apiPath("/api/presence"), {
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error ?? t("접속 인원을 불러오지 못했습니다"));
      }
      if (presenceReadRequestIdRef.current !== requestId) return;
      applyPresenceSnapshot(body);
    } catch (error) {
      if (
        controller.signal.aborted ||
        presenceReadRequestIdRef.current !== requestId
      ) {
        return;
      }
      setPresence((current) => ({
        ...current,
        loading: false,
        error: errorMessage(error, t("접속 인원을 불러오지 못했습니다")),
      }));
    } finally {
      if (presenceReadControllerRef.current === controller) {
        presenceReadControllerRef.current = null;
      }
    }
  }, [applyPresenceSnapshot, router, t]);

  const reportTransferProgress = useCallback(
    (transfer: TransferProgress | null, removeId?: string) => {
      if (removeId) {
        const remove = () => {
          transferRemovalTimersRef.current.delete(removeId);
          transferStartedAtRef.current.delete(removeId);
          activeTransfersRef.current.delete(removeId);
          setActiveTransfers([...activeTransfersRef.current.values()]);
          void refreshPresence();
        };
        const visibleFor =
          Date.now() - (transferStartedAtRef.current.get(removeId) ?? 0);
        const delay = Math.max(0, 1_500 - visibleFor);
        const previous = transferRemovalTimersRef.current.get(removeId);
        if (previous !== undefined) window.clearTimeout(previous);
        if (delay > 0) {
          transferRemovalTimersRef.current.set(
            removeId,
            window.setTimeout(remove, delay),
          );
        } else {
          remove();
        }
        return;
      }
      if (!transfer) return;
      const isNew = !activeTransfersRef.current.has(transfer.id);
      if (isNew) transferStartedAtRef.current.set(transfer.id, Date.now());
      activeTransfersRef.current.set(transfer.id, transfer);
      if (isNew) {
        setActiveTransfers([...activeTransfersRef.current.values()]);
      } else if (transferPaintTimerRef.current === null) {
        // 진행 이벤트는 파일마다 초당 수십 번 온다 — 큰 화면을 그때마다 다시 그리지 않는다(#42).
        transferPaintTimerRef.current = window.setTimeout(() => {
          transferPaintTimerRef.current = null;
          setActiveTransfers([...activeTransfersRef.current.values()]);
        }, 100);
      }
      if (isNew) {
        void refreshPresence();
        return;
      }
      if (presenceReportTimerRef.current !== null) return;
      presenceReportTimerRef.current = window.setTimeout(() => {
        presenceReportTimerRef.current = null;
        void refreshPresence();
      }, 1_000);
    },
    [refreshPresence],
  );

  useEffect(() => {
    getPresenceTabId();
    const removalTimers = transferRemovalTimersRef.current;
    let timer: number | null = null;
    const start = () => {
      if (document.visibilityState !== "visible") return;
      void refreshPresence();
      if (timer === null) {
        timer = window.setInterval(() => {
          if (document.visibilityState === "visible") void refreshPresence();
        }, PRESENCE_HEARTBEAT_MS);
      }
    };
    const stop = () => {
      if (timer !== null) window.clearInterval(timer);
      timer = null;
      presenceControllerRef.current?.abort();
      presenceControllerRef.current = null;
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") start();
      else stop();
    };
    start();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      stop();
      presenceRequestIdRef.current += 1;
      presenceReadRequestIdRef.current += 1;
      presenceReadControllerRef.current?.abort();
      presenceReadControllerRef.current = null;
      if (presenceReportTimerRef.current !== null) {
        window.clearTimeout(presenceReportTimerRef.current);
        presenceReportTimerRef.current = null;
      }
      for (const timer of removalTimers.values()) {
        window.clearTimeout(timer);
      }
      removalTimers.clear();
    };
  }, [getPresenceTabId, refreshPresence]);

  useEffect(() => {
    if (!presence.open || document.visibilityState !== "visible") return;
    void readPresence();
    const timer = window.setInterval(() => void readPresence(), 1_000);
    return () => window.clearInterval(timer);
  }, [presence.open, readPresence]);

  useEffect(
    () => () => {
      abortAllRequests(listRequestsRef.current);
      abortAllRequests(layoutRequestsRef.current);
      abortAllRequests(addressRequestsRef.current);
      previewLoadControllerRef.current?.abort();
      previewSaveControllerRef.current?.abort();
      folderNoteLoadControllerRef.current?.abort();
      folderNoteSaveControllerRef.current?.abort();
      searchControllerRef.current?.abort();
      updateControllerRef.current?.abort();
      updateRunControllerRef.current?.abort();
      for (const node of saveQueueRef.current.values()) {
        node.controller?.abort();
      }
      saveQueueRef.current.clear();
    },
    [],
  );

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const hasActiveUpload = [...activeTransfersRef.current.values()].some(
        (transfer) => transfer.kind === "upload",
      ) || uploadItemsRef.current.some(uploadIsActive);
      if (!activePreviewDiscardReason() && !hasActiveUpload) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  // 모두 잘 올라갔으면 목록이 스스로 물러난다. 실패가 있으면 남아서 다시 시도를 기다린다.
  const uploadsAllDone =
    uploadPanelOpen &&
    uploadItems.length > 0 &&
    uploadItems.every((item) => item.status === "done");
  useEffect(() => {
    if (!uploadsAllDone) return;
    const timer = window.setTimeout(() => {
      setUploadPanelOpen(false);
      uploadItemsRef.current = [];
      setUploadItems([]);
    }, 3_000);
    return () => window.clearTimeout(timer);
  }, [uploadsAllDone]);

  useEffect(() => {
    setClock(new Date());
    const timer = window.setInterval(() => setClock(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      const legacyWallpaper = takeLegacyWallpaperChoice();
      if (legacyWallpaper) setWallpaperId(legacyWallpaper);
      setDownloadFirst(
        window.localStorage.getItem(DOWNLOAD_FIRST_STORAGE_KEY) === "true",
      );
      const previewWidth = Number(
        window.localStorage.getItem(SIDE_PREVIEW_WIDTH_STORAGE_KEY),
      );
      if (previewWidth > 0) setSidePreviewWidth(previewWidth);
      setWindowSizes(readWindowSizes());
      setSnapDrops(
        window.localStorage.getItem(SNAP_TO_GRID_STORAGE_KEY) === "true",
      );
      setDesktopView(
        readFolderViews()[viewKey(spaceSlug, ROOT_SCOPE)] ?? SHARED_VIEW,
      );
    } catch {
      // 저장소 접근이 막힌 브라우저에서는 기본값을 쓴다.
    }
  }, [spaceSlug]);

  // NEW 배지(#16 C-2): 이 데스크(원점·스페이스·사용자)의 확인 기록을 연다.
  useEffect(() => {
    const store = openNewBadgeStore(
      newBadgeStorageKey(
        window.location.origin,
        spaceSlugFromPathname(window.location.pathname),
        userEmail,
      ),
    );
    newBadgeStoreRef.current = store;
    setNewBadges(store.read());
  }, [userEmail]);

  // 받은 목록을 기록에 비추고 확인 기준을 올린다(서버 시각 — 목록의 최대 modifiedAt).
  // 화면의 점 기준(바탕화면·창마다)은 처음 받은 목록에서 한 번 정한다. 저장값은 탭이 보이는
  // 동안 목록을 받을 때마다(30초 목록 확인 포함) 올린다 — 바탕화면은 10초 머문 뒤부터,
  // 폴더 창은 목록이 뜬 순간부터(최소화된 창은 빼고). 하루 종일 띄워 둬도 다음 날 전부 NEW가 아니다.
  const syncNewBadges = useCallback(() => {
    const store = newBadgeStoreRef.current;
    if (!store) return;
    const root = rootDataRef.current;
    const rootReady = !root.loading && !root.error;
    const windows = windowsRef.current.flatMap((item) => {
      const folderId = item.path.at(-1)?.id;
      return folderId && !item.data.loading && !item.data.error
        ? [{ item, folderId }]
        : [];
    });
    if (!rootReady && windows.length === 0) return;
    // 1) 처음이면 since를 정하고, 시각을 모르던 내 업로드를 채운다.
    const observed = store.update((state) =>
      windows.reduce(
        (next, { item }) => observeList(next, item.data.entries),
        rootReady ? observeList(state, root.entries) : state,
      ),
    );
    // 2) 화면의 점 기준 — 바탕화면은 탭에서 한 번, 창은 폴더를 열 때마다 한 번.
    if (rootReady && rootNewBaselineRef.current === null) {
      const baseline = { at: folderSeenAt(observed, ROOT_ID) };
      rootNewBaselineRef.current = baseline;
      setRootNewBaseline(baseline);
    }
    const fresh = new Map(
      windows
        .filter(({ item }) => item.newBaseline === null)
        .map(({ item, folderId }) => [
          item.id,
          { folderId, at: folderSeenAt(observed, folderId) },
        ]),
    );
    if (fresh.size > 0) {
      setDeskWindows((current) =>
        current.map((item) => {
          const baseline = fresh.get(item.id);
          return baseline &&
            item.newBaseline === null &&
            item.path.at(-1)?.id === baseline.folderId
            ? { ...item, newBaseline: { at: baseline.at } }
            : item;
        }),
      );
    }
    // 3) 저장값 올리기 — 탭이 보이는 동안만.
    const next =
      document.visibilityState !== "visible"
        ? observed
        : store.update((state) =>
            windows.reduce(
              (marked, { item, folderId }) =>
                item.minimized
                  ? marked
                  : markFolderSeen(marked, folderId, item.data.entries),
              rootReady && rootDwelledRef.current
                ? markFolderSeen(state, ROOT_ID, root.entries)
                : state,
            ),
          );
    setNewBadges(next);
  }, []);

  useEffect(() => {
    if (newBadgesReady) syncNewBadges();
  }, [newBadgesReady, rootData, deskWindows, rootDwelled, syncNewBadges]);


  // 숨었던 탭이 다시 보이면 그때 보이는 목록으로 기준을 올린다.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") syncNewBadges();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [syncNewBadges]);

  // 바탕화면은 데스크를 띄우기만 해도 열리므로 첫 목록이 뜬 뒤 10초 머물러야 "본 것"이다.
  const rootBaselineReady = rootNewBaseline !== null;
  useEffect(() => {
    if (!rootBaselineReady) return;
    const timer = window.setTimeout(
      () => setRootDwelled(true),
      ROOT_SEEN_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [rootBaselineReady]);

  // 폴더 아이콘 배지 — 보이는 폴더(바탕화면 → 열린 창 순서) 중 창으로 열려 있지 않은 앞의
  // 몇 개를, 배치를 건드리지 않는 가벼운 목록(layout=0)으로 센다. 30초 목록 확인에 얹혀
  // 돌고(폴더마다 2분에 한 번), 대상이 바뀌면(처음 열 때·새 폴더) 그 자리에서 한 번 돈다.
  // 대상에서 빠진 폴더(사라졌거나 창으로 열린 폴더)의 캐시는 버린다.
  const badgeTargets = useMemo(() => {
    const openFolders = new Set(
      deskWindows.flatMap((item) => {
        const folderId = item.path.at(-1)?.id;
        return folderId && !item.data.loading && !item.data.error
          ? [folderId]
          : [];
      }),
    );
    return badgeFolders(
      [
        ...rootData.entries,
        ...deskWindows
          .filter((item) => !item.minimized)
          .flatMap((item) => item.data.entries),
      ]
        .filter((entry) => entry.isFolder)
        .map((entry) => entry.id),
      openFolders,
    );
  }, [rootData.entries, deskWindows]);
  const badgeTargetsRef = useRef(badgeTargets);
  badgeTargetsRef.current = badgeTargets;
  const badgeRoundRunningRef = useRef(false);
  const badgeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    badgeAbortRef.current = controller;
    return () => controller.abort();
  }, []);

  const refreshFolderBadges = useCallback(async () => {
    const targets = badgeTargetsRef.current;
    setBadgeChildren((current) => pruneBadgeCache(current, targets));
    const controller = badgeAbortRef.current;
    if (
      !controller ||
      controller.signal.aborted ||
      badgeRoundRunningRef.current ||
      document.visibilityState !== "visible"
    ) {
      return;
    }
    badgeRoundRunningRef.current = true;
    const roundAt = Date.now();
    try {
      const fetchedAt = Object.fromEntries(
        Object.entries(badgeChildrenRef.current).map(([folderId, value]) => [
          folderId,
          value.fetchedAt,
        ]),
      );
      for (const folderId of foldersDueForCount(targets, fetchedAt, roundAt)) {
        if (controller.signal.aborted) return;
        let entries: Entry[] = [];
        try {
          const response = await fetch(
            apiPath(
              `/api/drive/list?folderId=${encodeURIComponent(folderId)}&layout=0`,
            ),
            { cache: "no-store", signal: controller.signal },
          );
          const body = response.ok
            ? ((await response.json().catch(() => null)) as {
                entries?: unknown;
              } | null)
            : null;
          if (Array.isArray(body?.entries)) entries = body.entries as Entry[];
        } catch (error) {
          if (isAbortError(error)) return;
        }
        // 실패해도 이번 회차에 센 것으로 친다 — 안 되는 폴더를 매번 두드리지 않게.
        setBadgeChildren((current) => ({
          ...current,
          [folderId]: { entries, fetchedAt: roundAt },
        }));
        updateNewBadges((state) => settleOwnUploads(state, entries));
      }
    } finally {
      badgeRoundRunningRef.current = false;
    }
  }, [updateNewBadges]);
  refreshFolderBadgesRef.current = refreshFolderBadges;

  useEffect(() => {
    if (newBadgesReady) void refreshFolderBadges();
  }, [badgeTargets, newBadgesReady, refreshFolderBadges]);

  useEffect(() => {
    return () => {
      const timer = rootDesktopCorrectionRetryRef.current.timer;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    // 배치 저장 권한이 없으면 자동 보정 저장을 시도하지 않는다(서버가 403을 준다).
    // 보정은 권한 있는 사용자의 화면이 대신 저장한다.
    if (!allowUpload) return;
    if (
      rootData.loading ||
      !rootData.folderIdentity ||
      rootDesktopLayout.corrections.length === 0
    ) {
      if (rootDesktopLayout.corrections.length === 0) {
        rootDesktopCorrectionAttemptRef.current = "";
        resetRootDesktopCorrectionRetry();
      }
      return;
    }
    const applicableCorrections = rootDesktopLayout.corrections.filter(
      ({ layoutKey, screenDependent }) => {
        // 이 화면에서만 밖으로 나간 아이콘은 그려줄 때만 당기고 저장하지
        // 않는다 — 저장하면 더 넓은 화면에서 잡아둔 배치를 덮어쓴다(#14).
        if (screenDependent) return false;
        const entry = rootData.entries.find(
          (candidate) => candidate.layoutKey === layoutKey,
        );
        return (
          entry &&
          !savingPositions.has(`${ROOT_SCOPE}:${layoutKey}`) &&
          !movingEntryIdsRef.current.has(entry.id)
        );
      },
    );
    if (applicableCorrections.length === 0) return;
    const correctionToken = [
      rootData.folderIdentity,
      rootData.revision,
      ...applicableCorrections.map(
        ({ layoutKey, placement }) =>
          `${layoutKey}:${placement.version}:${placement.x}:${placement.y}`,
      ),
    ].join("|");
    if (rootDesktopCorrectionAttemptRef.current === correctionToken) return;
    if (
      queueRootDesktopCorrectionsRef.current(
        applicableCorrections,
        rootData.revision,
        correctionToken,
      )
    ) {
      trackRootDesktopCorrectionToken(correctionToken);
      rootDesktopCorrectionAttemptRef.current = correctionToken;
    }
  }, [
    allowUpload,
    rootData.folderIdentity,
    rootData.entries,
    rootData.loading,
    rootData.revision,
    rootDesktopCorrectionRetryTick,
    rootDesktopLayout.corrections,
    resetRootDesktopCorrectionRetry,
    savingPositions,
    trackRootDesktopCorrectionToken,
  ]);

  useEffect(() => {
    const resizedViewport = {
      width: logicalViewport.width,
      height: logicalViewport.height,
    };
    const folderBounds = {
      left: 6,
      top: TOP_BAR + 6,
      right: 6,
      bottom: TASK_BAR + 6,
      minWidth: 390,
      minHeight: 300,
    };
    // 창의 크기는 그대로 두고, 화면 안에 들어오게 자리만 옮긴다.
    const keepInside = <T extends { x: number; y: number }>(
      kind: PlacedWindowKind,
      current: T | null,
    ): T | null => {
      if (!current) return current;
      const size = openingSize(
        kind,
        windowSizesRef.current,
        windowRoom(resizedViewport),
      );
      const { x, y } = fitLogicalRect(
        { x: current.x, y: current.y, ...size },
        resizedViewport,
        {
          left: 6,
          top: TOP_BAR + 6,
          right: 6,
          bottom: TASK_BAR + 6,
          minWidth: size.width,
          minHeight: size.height,
        },
      );
      return { ...current, x, y };
    };

    setDeskWindows((current) =>
      current.map((item) => {
        const fitted = fitLogicalRect(
          item,
          resizedViewport,
          folderBounds,
          item.maximized,
        );
        return {
          ...item,
          ...fitted,
          restoreRect: item.restoreRect
            ? fitLogicalRect(
                item.restoreRect,
                resizedViewport,
                folderBounds,
              )
            : undefined,
        };
      }),
    );
    setTrashWindow((current) => keepInside("trash", current));
    setSearchWindow((current) => keepInside("search", current));
    setPreviewWindow((current) => keepInside("preview", current));
    setFolderNoteWindow((current) => keepInside("note", current));
    setContextMenu((current) => {
      if (!current) return current;
      const hasParent = Boolean(
        current.scopeId !== ROOT_SCOPE &&
          windowsRef.current
            .find((item) => item.id === current.scopeId)
            ?.path.at(-2),
      );
      const height = current.viewOnly
        ? VIEW_MENU_HEIGHT
        : current.searchResult
        ? searchContextMenuHeight(current.searchResult.entry, allowEdit)
        : current.entry
          ? itemContextMenuHeight(
              current.entry,
              isAdmin,
              hasParent,
              allowEdit,
              current.batchDownload ?? 0,
              allowUpload,
            )
          : desktopContextMenuHeight(allowUpload, allowEdit);
      return {
        ...current,
        x: clamp(
          current.x,
          8,
          Math.max(
            8,
            resizedViewport.width -
              (current.viewOnly ? VIEW_MENU_WIDTH : 210) -
              8,
          ),
        ),
        y: clamp(
          current.y,
          8,
          Math.max(8, resizedViewport.height - height - 8),
        ),
      };
    });
  }, [isAdmin, allowEdit, allowUpload, logicalViewport.height, logicalViewport.width]);


  function chooseWallpaper(id: WallpaperId) {
    setWallpaperId(id);
    saveWallpaperChoice(id);
  }

  function selectSidePreviewWidth(width: number) {
    setSidePreviewWidth(width);
    try {
      window.localStorage.setItem(
        SIDE_PREVIEW_WIDTH_STORAGE_KEY,
        String(width),
      );
    } catch {
      // 저장이 막혀도 현재 탭에서는 폭을 유지한다.
    }
  }

  function selectDownloadFirst(enabled: boolean) {
    setDownloadFirst(enabled);
    try {
      window.localStorage.setItem(
        DOWNLOAD_FIRST_STORAGE_KEY,
        String(enabled),
      );
    } catch {
      // 저장이 막혀도 현재 탭에서는 선택을 유지한다.
    }
  }

  useEffect(() => {
    if (!contextMenu) return;
    const focusFrame = window.requestAnimationFrame(() => {
      contextMenuRef.current
        ?.querySelector<HTMLElement>('[role^="menuitem"]')
        ?.focus();
    });
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Element;
      // "보기·정렬" 단추는 스스로 여닫는다.
      if (target.closest("[data-view-menu-button]")) return;
      if (!contextMenuRef.current?.contains(target)) setContextMenu(null);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer, true);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("pointerdown", closeOnOutsidePointer, true);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (!dialogOpen) return;
    const focusFrame = window.requestAnimationFrame(() => {
      dialogRef.current
        ?.querySelector<HTMLElement>("[data-dialog-initial-focus]")
        ?.focus();
    });
    return () => {
      window.cancelAnimationFrame(focusFrame);
      const opener = dialogOpenerRef.current;
      dialogOpenerRef.current = null;
      window.requestAnimationFrame(() => {
        if (opener?.isConnected) opener.focus();
      });
    };
  }, [dialogOpen]);

  useEffect(() => {
    if (!feedbackOpen) return;
    const focusFrame = window.requestAnimationFrame(() => {
      feedbackDialogRef.current
        ?.querySelector<HTMLElement>("[data-feedback-initial-focus]")
        ?.focus();
    });
    return () => {
      window.cancelAnimationFrame(focusFrame);
      const opener = feedbackDialogOpenerRef.current;
      feedbackDialogOpenerRef.current = null;
      window.requestAnimationFrame(() => {
        if (opener?.isConnected) opener.focus();
      });
    };
  }, [feedbackOpen]);

  useEffect(() => {
    if (!updatePanelOpen) return;
    const focusFrame = window.requestAnimationFrame(() => {
      updateDialogRef.current
        ?.querySelector<HTMLElement>("[data-update-initial-focus]")
        ?.focus();
    });
    return () => window.cancelAnimationFrame(focusFrame);
  }, [updatePanelOpen]);

  useEffect(() => {
    if (!starConsentOpen) return;
    const focusFrame = window.requestAnimationFrame(() => {
      starConsentDialogRef.current
        ?.querySelector<HTMLElement>("[data-star-initial-focus]")
        ?.focus();
    });
    return () => window.cancelAnimationFrame(focusFrame);
  }, [starConsentOpen]);

  useEffect(() => {
    // 새 버전 여부는 로고 옆 표시가 알린다 — 자동 업데이트 여부와 무관하게
    // 관리자면 항상 확인한다(자동 업데이트 중에도 즉시 업데이트 가능).
    if (!isAdmin) return;

    updateControllerRef.current?.abort();
    const controller = new AbortController();
    const requestId = updateRequestIdRef.current + 1;
    updateControllerRef.current = controller;
    updateRequestIdRef.current = requestId;

    void (async () => {
      try {
        const response = await fetch(apiPath("/api/admin/update"), {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        if (response.status === 403) {
          setUpdateStatus(null);
          router.refresh();
          return;
        }
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(body?.error ?? t("업데이트 상태를 확인하지 못했습니다"));
        }
        if (
          updateRequestIdRef.current !== requestId ||
          updateControllerRef.current !== controller
        ) {
          return;
        }
        setUpdateStatus(body as UpdateStatusResponse);
      } catch {
        // 자동 확인 실패는 조용히 두고, 관리자가 창을 열면 다시 확인한다.
      } finally {
        if (updateControllerRef.current === controller) {
          updateControllerRef.current = null;
        }
      }
    })();

    return () => {
      if (updateControllerRef.current === controller) {
        updateRequestIdRef.current += 1;
        controller.abort();
        updateControllerRef.current = null;
      }
    };
  }, [isAdmin, router, t]);

  // 원클릭 업데이트 진행 폴링. 패널이 닫혀도 실행이 끝날 때까지 이어간다.
  useEffect(() => {
    if (!updateRunActive) return;

    // 서버가 계속 오류(토큰 회수·권한 상실 등)를 주면 조용히 15분을 채우는 대신
    // 원인 문구와 함께 실패로 표면화한다. 순간 장애를 흡수하도록 연속 3회 기준.
    let consecutiveErrors = 0;
    const poll = async () => {
      updateRunControllerRef.current?.abort();
      const controller = new AbortController();
      const requestId = updateRunRequestIdRef.current + 1;
      updateRunControllerRef.current = controller;
      updateRunRequestIdRef.current = requestId;
      try {
        const response = await fetch(apiPath("/api/admin/update?scope=run"), {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        const body = await response.json().catch(() => null);
        if (!response.ok || !body) {
          if (
            updateRunRequestIdRef.current !== requestId ||
            updateRunControllerRef.current !== controller
          ) {
            return;
          }
          consecutiveErrors += 1;
          if (consecutiveErrors >= 3) {
            const message =
              typeof (body as { error?: unknown } | null)?.error === "string"
                ? ((body as { error: string }).error)
                : t("업데이트 상태를 확인하지 못했습니다");
            setUpdateRun((prev) =>
              prev &&
              (prev.phase === "starting" ||
                prev.phase === "running" ||
                prev.phase === "deploying")
                ? { ...prev, phase: "failed", error: message }
                : prev,
            );
          }
          return;
        }
        consecutiveErrors = 0;
        if (
          updateRunRequestIdRef.current !== requestId ||
          updateRunControllerRef.current !== controller
        ) {
          return;
        }
        const payload = body as {
          currentVersion: string;
          run: UpdateRunInfo | null;
        };
        const prevRun = updateRunRef.current;
        if (!prevRun) return;
        const nextRun = nextUpdateRunState(
          prevRun,
          payload.currentVersion,
          payload.run,
        );
        const done = nextRun.phase === "done";
        setUpdateRun(nextRun);
        // 트레이 ★과 패널의 현재 버전 표시를 최신 배포 버전에 맞춘다.
        setUpdateStatus((prev) =>
          prev && (prev.currentVersion !== payload.currentVersion || done)
            ? {
                ...prev,
                currentVersion: payload.currentVersion,
                updateAvailable: done ? false : prev.updateAvailable,
              }
            : prev,
        );
        setUpdatePanel((prev) =>
          prev?.status &&
          (prev.status.currentVersion !== payload.currentVersion || done)
            ? {
                ...prev,
                status: {
                  ...prev.status,
                  currentVersion: payload.currentVersion,
                  updateAvailable: done
                    ? false
                    : prev.status.updateAvailable,
                },
              }
            : prev,
        );
      } catch {
        // 폴링 한 번의 실패는 다음 주기에 재시도한다.
      } finally {
        if (updateRunControllerRef.current === controller) {
          updateRunControllerRef.current = null;
        }
      }
    };

    void poll();
    const timer = window.setInterval(() => void poll(), UPDATE_RUN_POLL_MS);
    return () => window.clearInterval(timer);
  }, [updateRunActive, router, t]);

  useEffect(() => {
    if (!previewFocusRequest) return;
    const focusFrame = window.requestAnimationFrame(() => {
      previewRef.current
        ?.querySelector<HTMLElement>("[data-preview-initial-focus]")
        ?.focus();
    });
    return () => window.cancelAnimationFrame(focusFrame);
  }, [previewFocusRequest]);

  // 401→로그인, 403→새로 그리기, 오류 문구 번역 규칙은 위젯 화면과 공유한다 (src/lib/client/api-json.ts).
  // 이어받기 흐름(pendingUploadFlow)의 효과 의존성이므로 router·t가 바뀔 때만 새로 만든다.
  const apiJson = useMemo(
    () =>
      createApiJson({
        translate: t,
        onUnauthorized: () => router.replace("/"),
        onForbidden: () => router.refresh(),
      }),
    [router, t],
  );
  // 이어받기 흐름은 한 번만 만들어 두고 쓰므로, 언어가 바뀌어 apiJson이 새로 만들어져도 그 흐름이
  // 최신 번역의 apiJson을 부르게 ref로 읽는다 (MobileFilesView의 uploadSessionJsonRef와 같은 이유).
  const apiJsonRef = useRef(apiJson);

  useEffect(() => {
    apiJsonRef.current = apiJson;
    // 렌더 중에는 만들지 않고 브라우저에 마운트된 뒤 저장소를 준비한다.
    const flow = pendingUploadFlowRef.current ??= createPendingUploadFlow({
      store: createIndexedDbPendingUploadStore(),
      post: (path, body) => apiJsonRef.current(apiPath(path), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      onRecordsChange: setPendingUploads,
      completionLock: uploadLock,
    });
    flow.setContext(pendingUploadContext(window.location.pathname, userEmail));
    void (async () => {
      try {
        const records = await flow.load();
        setPendingUploads(records);
        if (!records.length) setResumePanelOpen(false);
      } catch (error) {
        setNotice(errorMessage(error, t("업로드 기록을 불러오지 못했습니다")));
      }
    })();
  }, [apiJson, setNotice, t, uploadLock, userEmail]);

  async function runSearch(
    rawQuery: string,
    scopeFolderId: string,
    scopePath: Crumb[],
  ) {
    const query = rawQuery.trim();
    if (!query) {
      setNotice(t("검색어를 입력해 주세요"));
      return;
    }

    searchControllerRef.current?.abort();
    const controller = new AbortController();
    const instanceId = searchInstanceRef.current + 1;
    searchInstanceRef.current = instanceId;
    searchControllerRef.current = controller;
    setContextMenu(null);
    const { width, height } = sizeToOpen("search");
    setSearchWindow((current) => {
      return {
        instanceId,
        query,
        scopeFolderId,
        scopePath: [...scopePath],
        x: current?.x ??
          clamp(
            (logicalViewport.width - width) / 2,
            8,
            Math.max(8, logicalViewport.width - width - 8),
          ),
        y: current?.y ??
          clamp(
            TOP_BAR + 38,
            TOP_BAR + 6,
            Math.max(TOP_BAR + 6, logicalViewport.height - TASK_BAR - height),
          ),
        z: ++zRef.current,
        minimized: false,
        maximized: current?.maximized ?? false,
        results: [],
        loading: true,
        error: null,
        truncated: false,
        explored: 0,
      };
    });

    try {
      const params = new URLSearchParams({ query, folderId: scopeFolderId });
      const response = await apiJson<{
        results: SearchResult[];
        truncated: boolean;
        explored: number;
      }>(apiPath(`/api/drive/search?${params}`), {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });
      if (
        searchInstanceRef.current !== instanceId ||
        searchControllerRef.current !== controller
      ) {
        return;
      }
      setSearchWindow((current) =>
        current?.instanceId === instanceId
          ? {
              ...current,
              results: Array.isArray(response.results) ? response.results : [],
              loading: false,
              error: null,
              truncated: response.truncated === true,
              explored: Number.isSafeInteger(response.explored)
                ? response.explored
                : 0,
            }
          : current,
      );
    } catch (error) {
      if (
        isAbortError(error) ||
        searchInstanceRef.current !== instanceId ||
        searchControllerRef.current !== controller
      ) {
        return;
      }
      setSearchWindow((current) =>
        current?.instanceId === instanceId
          ? {
              ...current,
              loading: false,
              error: errorMessage(error, t("파일을 검색하지 못했습니다")),
            }
          : current,
      );
    } finally {
      if (searchControllerRef.current === controller) {
        searchControllerRef.current = null;
      }
    }
  }

  function closeSearchWindow() {
    searchControllerRef.current?.abort();
    searchControllerRef.current = null;
    searchInstanceRef.current += 1;
    setContextMenu((current) =>
      current?.searchResult ? null : current,
    );
    setSearchWindow(null);
  }

  function focusSearchWindow() {
    const z = ++zRef.current;
    setSearchWindow((current) =>
      current ? { ...current, z, minimized: false } : current,
    );
  }

  function scopeWindow(scopeId: string) {
    return deskWindows.find((item) => item.id === scopeId);
  }

  function scopeData(scopeId: string) {
    return scopeId === ROOT_SCOPE ? rootData : scopeWindow(scopeId)?.data;
  }

  function viewOf(scopeId: string): FolderView {
    return scopeId === ROOT_SCOPE
      ? desktopView
      : (scopeWindow(scopeId)?.view ?? SHARED_VIEW);
  }

  // 보기·정렬은 이어서 여러 번 고르는 메뉴다. 초점을 가진 채 사라지면 자판이 갈 곳을 잃으므로,
  // 고른 뒤 메뉴를 연 자리로 돌려준다.
  function closeViewMenu() {
    const opener = contextMenu?.opener;
    setContextMenu(null);
    if (!opener) return;
    window.requestAnimationFrame(() => {
      if (document.activeElement === document.body && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    });
  }

  // 보는 방법을 바꾸고 이 폴더의 것으로 기억한다(#56·#57).
  function storeView(scopeId: string, view: FolderView) {
    if (scopeId === ROOT_SCOPE) {
      setDesktopView(view);
      saveFolderView(viewKey(spaceSlug, ROOT_SCOPE), view);
      return;
    }
    setDeskWindows((current) =>
      current.map((item) => (item.id === scopeId ? { ...item, view } : item)),
    );
    saveFolderView(viewKey(spaceSlug, scopeFolderId(scopeId)), view);
  }

  function changeView(scopeId: string, view: FolderView) {
    closeViewMenu();
    const chosen = selectedEntries(scopeId).at(-1);
    storeView(scopeId, view);
    // 올린 사람은 자세히 볼 때만 받아 온다.
    if (view.details && !viewOf(scopeId).details) {
      void loadDeskWindow(scopeId, scopeFolderId(scopeId), true, true);
    }
    // 고른 것이 새 자리에서도 보이게 하고, 고른 것이 없으면 맨 위부터 보여 준다.
    window.requestAnimationFrame(() => {
      const button = chosen && findEntryButton(scopeId, chosen.id);
      if (button) button.scrollIntoView({ block: "nearest" });
      // 옆으로는 그대로 둔다 — 오른쪽 제목 칸을 눌러 정렬했을 때 그 칸이 계속 보이게.
      else scopeCanvas(scopeId)?.parentElement?.scrollTo({ top: 0 });
    });
  }

  // 바탕화면은 그대로 두고, 같은 폴더를 자세히 보기 창으로 연다.
  function openDesktopDetails() {
    const existing = windowsRef.current.find(
      (item) => item.path.at(-1)?.id === ROOT_ID,
    );
    if (existing) {
      focusWindow(existing.id);
      enterWindow(existing.id);
      changeView(existing.id, { ...existing.view, details: true });
      return;
    }
    setContextMenu(null);
    openFolderWindow([{ id: ROOT_ID, name: "ShareDesk" }], {
      ...(readFolderViews()[viewKey(spaceSlug, ROOT_ID)] ?? SHARED_VIEW),
      details: true,
    });
  }

  function toggleViewMenu(scopeId: string, button: HTMLElement) {
    if (contextMenu?.viewOnly && contextMenu.scopeId === scopeId) {
      setContextMenu(null);
      return;
    }
    const rect = button.getBoundingClientRect();
    setContextMenu({
      x: clamp(
        logicalClientCoordinate(rect.left, uiScale),
        8,
        Math.max(8, logicalViewport.width - VIEW_MENU_WIDTH - 8),
      ),
      y: clamp(
        logicalClientCoordinate(rect.bottom, uiScale) + 4,
        8,
        Math.max(8, logicalViewport.height - VIEW_MENU_HEIGHT - 8),
      ),
      scopeId,
      viewOnly: true,
      opener: button,
    });
  }

  function scopeFolderId(scopeId: string) {
    if (scopeId === ROOT_SCOPE) return ROOT_ID;
    return scopeWindow(scopeId)?.path.at(-1)?.id ?? ROOT_ID;
  }

  function scopeParentFolderId(scopeId: string) {
    if (scopeId === ROOT_SCOPE) return null;
    return scopeWindow(scopeId)?.path.at(-2)?.id ?? null;
  }

  function entryContextMenuHeight(
    scopeId: string,
    entry: Entry,
    batchDownload = 0,
  ) {
    return itemContextMenuHeight(
      entry,
      isAdmin,
      Boolean(scopeParentFolderId(scopeId)),
      allowEdit,
      batchDownload,
      allowUpload,
    );
  }

  function scopeCanvas(scopeId: string) {
    return scopeId === ROOT_SCOPE
      ? rootCanvasRef.current
      : windowCanvasRefs.current.get(scopeId) ?? null;
  }

  function findEntryButton(scopeId: string, entryId: string) {
    return Array.from(
      scopeCanvas(scopeId)?.querySelectorAll<HTMLButtonElement>(
        "button[data-entry-id]",
      ) ?? [],
    ).find((button) => button.dataset.entryId === entryId);
  }

  function focusAfterDelete(scopeId: string, nextEntryId: string | undefined) {
    // 이제 초점이 가는 아이콘이 다음 키의 대상이다(handleEntryShortcut).
    keyboardSelectionRef.current = null;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const next = nextEntryId && findEntryButton(scopeId, nextEntryId);
        (next || scopeCanvas(scopeId))?.focus();
      });
    });
  }

  // 창이 바로 지금 보고 있는 폴더(닫혔으면 null). 오래 걸린 일이 끝났을 때는 scopeFolderId가
  // 시작할 때의 폴더를 가리킨다.
  function liveFolderId(scopeId: string): string | null {
    if (scopeId === ROOT_SCOPE) return ROOT_ID;
    const item = windowsRef.current.find((value) => value.id === scopeId);
    return item?.path.at(-1)?.id ?? null;
  }

  // 떠난 폴더를 읽으면 새 폴더를 읽던 요청이 끊겨 "여는 중"에 멈춘다. 지금 보는 폴더를 읽는다.
  async function refreshScope(scopeId: string, quiet = false) {
    if (scopeId === ROOT_SCOPE) return loadRoot(quiet);
    const folderId = liveFolderId(scopeId);
    return folderId ? loadDeskWindow(scopeId, folderId, quiet) : false;
  }

  function markFolderMutation(folderId: string) {
    folderMutationVersionsRef.current.set(
      folderId,
      (folderMutationVersionsRef.current.get(folderId) ?? 0) + 1,
    );
  }

  function waitForFolderIdle(folderId: string) {
    if ((pendingFolderMutationsRef.current.get(folderId) ?? 0) === 0) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const waiters = folderIdleWaitersRef.current.get(folderId) ?? new Set();
      waiters.add(resolve);
      folderIdleWaitersRef.current.set(folderId, waiters);
    });
  }

  function notifyFolderIdle(folderId: string) {
    const waiters = folderIdleWaitersRef.current.get(folderId);
    if (!waiters) return;
    folderIdleWaitersRef.current.delete(folderId);
    for (const resolve of waiters) resolve();
  }

  async function waitForFoldersIdle(folderIds: string[]) {
    while (true) {
      const pendingFolderIds = foldersAwaitingIdle(
        folderIds,
        pendingFolderMutationsRef.current,
      );
      if (pendingFolderIds.length === 0) return;
      await Promise.all(pendingFolderIds.map(waitForFolderIdle));
    }
  }

  function folderMutationSnapshot(folderIds: string[]) {
    return new Map(
      folderIds.map((folderId) => [
        folderId,
        folderMutationVersionsRef.current.get(folderId) ?? 0,
      ] as const),
    );
  }

  // 폴더를 "바뀌는 중"으로 잡는다. 놓을 때까지 그 폴더의 목록은 받아들이지 않아, 옮기거나
  // 지운 항목이 옛 목록으로 되살아나지 않는다. 돌려준 함수로 놓으면, 다른 작업까지 모두
  // 끝나 이제 다시 읽어야 하는 폴더를 알려 준다.
  function holdFolders(folderIds: string[]): () => string[] {
    for (const folderId of folderIds) {
      markFolderMutation(folderId);
      pendingFolderMutationsRef.current.set(
        folderId,
        (pendingFolderMutationsRef.current.get(folderId) ?? 0) + 1,
      );
      cancelFolderListRequests(folderId);
    }
    return () =>
      folderIds.filter((folderId) => {
        markFolderMutation(folderId);
        const remaining =
          (pendingFolderMutationsRef.current.get(folderId) ?? 1) - 1;
        if (remaining > 0) {
          pendingFolderMutationsRef.current.set(folderId, remaining);
          return false;
        }
        pendingFolderMutationsRef.current.delete(folderId);
        notifyFolderIdle(folderId);
        return foldersNeedingRefreshRef.current.delete(folderId);
      });
  }

  function cancelFolderListRequests(folderId: string): boolean {
    let interruptedRequest = false;
    let incompleteView = false;
    const detachedScope = detachedListScope(folderId);
    if (listRequestsRef.current.has(detachedScope)) {
      interruptedRequest = true;
      cancelScopedRequest(listRequestsRef.current, detachedScope);
    }
    if (folderId === ROOT_ID) {
      incompleteView ||= rootData.loading;
      if (listRequestsRef.current.has(ROOT_SCOPE)) {
        interruptedRequest = true;
        cancelScopedRequest(listRequestsRef.current, ROOT_SCOPE);
      }
    }
    for (const item of windowsRef.current) {
      if (item.path.at(-1)?.id !== folderId) continue;
      incompleteView ||= item.data.loading;
      if (listRequestsRef.current.has(item.id)) {
        interruptedRequest = true;
        cancelScopedRequest(listRequestsRef.current, item.id);
      }
    }
    if (interruptedRequest || incompleteView) {
      foldersNeedingRefreshRef.current.add(folderId);
    }
    return interruptedRequest;
  }

  function updateFolderEntries(
    folderId: string,
    update: (entries: Entry[]) => Entry[],
  ) {
    if (folderId === ROOT_ID) {
      setRootData((current) => ({
        ...current,
        entries: update(current.entries),
      }));
    }
    setDeskWindows((current) =>
      current.map((item) =>
        item.path.at(-1)?.id === folderId
          ? { ...item, data: { ...item.data, entries: update(item.data.entries) } }
          : item,
      ),
    );
  }

  function removeFolderEntry(folderId: string, entryId: string) {
    updateFolderEntries(folderId, (entries) =>
      entries.filter((entry) => entry.id !== entryId),
    );
  }

  function upsertFolderEntry(folderId: string, entry: Entry) {
    updateFolderEntries(folderId, (entries) =>
      sortedEntries([
        ...entries.filter((current) => current.id !== entry.id),
        entry,
      ]),
    );
  }

  function mergeFreshFolderData(folderId: string, fresh: FolderData) {
    if (folderId === ROOT_ID) {
      setRootData((current) => mergeFolderData(current, fresh));
    }
    setDeskWindows((current) =>
      current.map((item) =>
        item.path.at(-1)?.id === folderId
          ? { ...item, data: mergeFolderData(item.data, fresh) }
          : item,
      ),
    );
  }

  async function refreshDetachedFolder(folderId: string) {
    if ((pendingFolderMutationsRef.current.get(folderId) ?? 0) > 0) {
      foldersNeedingRefreshRef.current.add(folderId);
      return false;
    }
    const scopeId = detachedListScope(folderId);
    const request = beginScopedRequest(listRequestsRef.current, scopeId);
    const mutationVersion = folderMutationVersionsRef.current.get(folderId) ?? 0;
    try {
      await fetchFolder(folderId, request.controller.signal);
      if (
        listRequestsRef.current.get(scopeId) !== request ||
        (pendingFolderMutationsRef.current.get(folderId) ?? 0) > 0 ||
        (folderMutationVersionsRef.current.get(folderId) ?? 0) !== mutationVersion
      ) {
        if (
          (pendingFolderMutationsRef.current.get(folderId) ?? 0) > 0 ||
          (folderMutationVersionsRef.current.get(folderId) ?? 0) !== mutationVersion
        ) {
          foldersNeedingRefreshRef.current.add(folderId);
        }
        return false;
      }
      return true;
    } catch (error) {
      if (
        isAbortError(error) ||
        listRequestsRef.current.get(scopeId) !== request ||
        (folderMutationVersionsRef.current.get(folderId) ?? 0) !== mutationVersion
      ) {
        if (
          (pendingFolderMutationsRef.current.get(folderId) ?? 0) > 0 ||
          (folderMutationVersionsRef.current.get(folderId) ?? 0) !== mutationVersion
        ) {
          foldersNeedingRefreshRef.current.add(folderId);
        }
        return false;
      }
      return false;
    } finally {
      finishScopedRequest(listRequestsRef.current, scopeId, request);
    }
  }

  async function refreshFolderInstances(folderId: string) {
    const jobs: Promise<boolean>[] = [];
    if (folderId === ROOT_ID) jobs.push(loadRoot(true));
    for (const item of windowsRef.current) {
      if (item.path.at(-1)?.id === folderId) {
        jobs.push(loadDeskWindow(item.id, folderId, true));
      }
    }
    if (needsDetachedFolderRefresh(jobs.length)) {
      jobs.push(refreshDetachedFolder(folderId));
    }
    const results = await Promise.all(jobs);
    return results.every(Boolean);
  }

  async function refreshFolders(folderIds: string[]) {
    const results = await Promise.all(
      folderIds.map((folderId) => refreshFolderInstances(folderId)),
    );
    return results.every(Boolean);
  }

  function layoutSaveGeneration(scopeId: string) {
    return layoutSaveGenerationsRef.current.get(scopeId) ?? 0;
  }

  function cancelLayoutSaves(scopeId: string) {
    layoutSaveGenerationsRef.current.set(
      scopeId,
      layoutSaveGeneration(scopeId) + 1,
    );
    const cancelledKeys: string[] = [];
    for (const [key, node] of saveQueueRef.current) {
      if (node.scopeId !== scopeId) continue;
      node.next = null;
      node.controller?.abort();
      saveQueueRef.current.delete(key);
      savingPositionKeysRef.current.delete(key);
      cancelledKeys.push(key);
    }
    if (cancelledKeys.length === 0) return;
    const cancelled = new Set(cancelledKeys);
    setSavingPositions((current) => {
      const next = new Set(current);
      for (const key of cancelled) next.delete(key);
      return next;
    });
    setTransientPositions((current) => {
      const next = { ...current };
      for (const key of cancelled) delete next[key];
      return next;
    });
  }

  function invalidateLayoutSavesForIdentityChange(
    scopeId: string,
    currentIdentity: string | null,
    incomingIdentity: string | null,
  ) {
    if (
      currentIdentity &&
      incomingIdentity &&
      currentIdentity !== incomingIdentity
    ) {
      cancelScopedRequest(layoutRequestsRef.current, scopeId);
      cancelLayoutSaves(scopeId);
    }
  }
  invalidateLayoutSavesForIdentityChangeRef.current =
    invalidateLayoutSavesForIdentityChange;

  function cancelScopeRequests(scopeId: string) {
    cancelScopedRequest(listRequestsRef.current, scopeId);
    cancelScopedRequest(layoutRequestsRef.current, scopeId);
    cancelLayoutSaves(scopeId);
    cancelScopedRequest(addressRequestsRef.current, scopeId);
  }

  function beginPreviewInstance() {
    previewLoadControllerRef.current?.abort();
    previewSaveControllerRef.current?.abort();
    previewLoadControllerRef.current = null;
    previewSaveControllerRef.current = null;
    const instanceId = previewInstanceRef.current + 1;
    previewInstanceRef.current = instanceId;
    return instanceId;
  }

  function cancelPreviewRequests() {
    previewLoadControllerRef.current?.abort();
    previewSaveControllerRef.current?.abort();
    previewLoadControllerRef.current = null;
    previewSaveControllerRef.current = null;
    previewInstanceRef.current += 1;
  }

  function beginFolderNoteInstance() {
    folderNoteLoadControllerRef.current?.abort();
    folderNoteSaveControllerRef.current?.abort();
    folderNoteLoadControllerRef.current = null;
    folderNoteSaveControllerRef.current = null;
    const instanceId = folderNoteInstanceRef.current + 1;
    folderNoteInstanceRef.current = instanceId;
    return instanceId;
  }

  function closeFolderNote() {
    folderNoteLoadControllerRef.current?.abort();
    folderNoteSaveControllerRef.current?.abort();
    folderNoteLoadControllerRef.current = null;
    folderNoteSaveControllerRef.current = null;
    folderNoteInstanceRef.current += 1;
    folderNoteWindowRef.current = null;
    setFolderNoteWindow(null);
  }

  function closeWindow(windowId: string) {
    cancelScopeRequests(windowId);
    setDeskWindows((current) =>
      current.filter((item) => item.id !== windowId),
    );
    setSelected((current) =>
      current?.scopeId === windowId ? null : current,
    );
    setAddressStates((current) => {
      const next = { ...current };
      delete next[windowId];
      return next;
    });
  }

  function closeWindowsContainingFolder(folderId: string) {
    const affected = windowsContainingFolder(windowsRef.current, folderId);
    const noteAffected = Boolean(
      folderNoteWindowRef.current?.path.some((crumb) => crumb.id === folderId),
    );
    if (affected.length === 0 && !noteAffected) return;
    const affectedWindowIds = new Set(affected.map((item) => item.id));
    const affectedEntryIds = new Set(
      affected.flatMap((item) => item.data.entries.map((entry) => entry.id)),
    );
    for (const windowId of affectedWindowIds) cancelScopeRequests(windowId);
    setDeskWindows((current) =>
      current.filter((item) => !affectedWindowIds.has(item.id)),
    );
    setSelected((current) =>
      current && affectedWindowIds.has(current.scopeId) ? null : current,
    );
    setAddressStates((current) => {
      const next = { ...current };
      for (const windowId of affectedWindowIds) delete next[windowId];
      return next;
    });
    const previewAffected = Boolean(
      previewWindowRef.current &&
        (affectedEntryIds.has(previewWindowRef.current.entry.id) ||
          affectedWindowIds.has(previewOpenerRef.current?.scopeId ?? "")),
    );
    if (previewAffected) {
      previewOpenerRef.current = null;
      cancelPreviewRequests();
      previewWindowRef.current = null;
      setPreviewWindow(null);
    }
    if (noteAffected) closeFolderNote();
  }

  function previewAffectedByEntryLifecycle(entry: Entry) {
    const preview = previewWindowRef.current;
    if (!preview) return false;
    if (!entry.isFolder) return preview.entry.id === entry.id;
    const affected = windowsContainingFolder(windowsRef.current, entry.id);
    const affectedWindowIds = new Set(affected.map((item) => item.id));
    return (
      affected.some((item) =>
        item.data.entries.some((candidate) => candidate.id === preview.entry.id),
      ) || affectedWindowIds.has(previewOpenerRef.current?.scopeId ?? "")
    );
  }

  function confirmPreviewLifecycleChange(entry: Entry) {
    if (!previewAffectedByEntryLifecycle(entry)) return true;
    const reason = activePreviewDiscardReason();
    if (!reason) return true;
    if (!confirmPreviewDiscard()) return false;
    discardActivePreview();
    return true;
  }

  function updateRenamedFolder(folderId: string, replacement: Crumb) {
    const affected = windowsRef.current.filter((item) =>
      item.path.some((crumb) => crumb.id === folderId),
    );
    for (const item of affected) {
      cancelScopedRequest(addressRequestsRef.current, item.id);
    }
    setDeskWindows((current) =>
      current.map((item) =>
        item.path.some((crumb) => crumb.id === folderId)
          ? {
              ...item,
              path: item.path.map((crumb) =>
                crumb.id === folderId ? replacement : crumb,
              ),
            }
          : item,
      ),
    );
    setAddressStates((current) => {
      const next = { ...current };
      for (const item of affected) {
        const path = item.path.map((crumb) =>
          crumb.id === folderId ? replacement : crumb,
        );
        next[item.id] = {
          value: folderAddress(path),
          busy: false,
          error: null,
        };
      }
      return next;
    });
    setFolderNoteWindow((current) => {
      if (!current?.path.some((crumb) => crumb.id === folderId)) {
        return current;
      }
      const path = current.path.map((crumb) =>
        crumb.id === folderId ? replacement : crumb,
      );
      return {
        ...current,
        folderId:
          current.folderId === folderId ? replacement.id : current.folderId,
        folderName: path.at(-1)?.name ?? current.folderName,
        path,
      };
    });
  }

  function propagateFolderNames(entries: Entry[]) {
    const changedPaths = new Map<string, Crumb[]>();
    for (const item of windowsRef.current) {
      const path = renamedCrumbsFromEntries(item.path, entries);
      if (path !== item.path) changedPaths.set(item.id, path);
    }
    if (changedPaths.size > 0) {
      for (const windowId of changedPaths.keys()) {
        cancelScopedRequest(addressRequestsRef.current, windowId);
      }
      setDeskWindows((current) =>
        current.map((item) => {
          const path = changedPaths.get(item.id);
          return path ? { ...item, path } : item;
        }),
      );
      setAddressStates((current) => {
        const next = { ...current };
        for (const [windowId, path] of changedPaths) {
          next[windowId] = {
            value: folderAddress(path),
            busy: false,
            error: null,
          };
        }
        return next;
      });
    }
    setFolderNoteWindow((current) => {
      if (!current) return current;
      const path = renamedCrumbsFromEntries(current.path, entries);
      return path === current.path
        ? current
        : {
            ...current,
            folderName: path.at(-1)?.name ?? current.folderName,
            path,
          };
    });
  }

  function focusWindow(windowId: string) {
    const z = ++zRef.current;
    setDeskWindows((current) =>
      current.map((item) =>
        item.id === windowId
          ? { ...item, z, minimized: false }
          : item,
      ),
    );
  }

  // 원래 위치 열기(검색·최근 파일)로 고른 항목 — 목록이 뜬 뒤 아이콘을 보이는 곳으로
  // 굴리고 초점을 준다(폴더 창은 스크롤되고, 바탕화면은 늘 화면 안이다).
  function revealEntryAfterLoad(scopeId: string, entryId: string) {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const button = findEntryButton(scopeId, entryId);
        if (!button) return;
        if (scopeId !== ROOT_SCOPE) {
          button.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
        button.focus({ preventScroll: true });
      });
    });
  }

  function openFolderPath(path: Crumb[], highlightEntry?: Entry) {
    const folder = path.at(-1);
    if (!folder) return;
    setContextMenu(null);
    const revealAfter = (scopeId: string) => (loaded: boolean) => {
      if (loaded && highlightEntry) {
        revealEntryAfterLoad(scopeId, highlightEntry.id);
      }
    };

    if (folder.id === ROOT_ID) {
      setDeskWindows((current) =>
        current.map((item) => ({ ...item, minimized: true })),
      );
      setSearchWindow((current) =>
        current ? { ...current, minimized: true } : current,
      );
      if (highlightEntry) {
        setSelected({
          scopeId: ROOT_SCOPE,
          layoutKeys: [highlightEntry.layoutKey],
        });
      }
      void loadRoot(true).then(revealAfter(ROOT_SCOPE));
      return;
    }

    const existing = windowsRef.current.find(
      (item) => item.path.at(-1)?.id === folder.id,
    );
    if (existing) {
      focusWindow(existing.id);
      enterWindow(existing.id);
      if (highlightEntry) {
        setSelected({
          scopeId: existing.id,
          layoutKeys: [highlightEntry.layoutKey],
        });
      }
      void loadDeskWindow(existing.id, folder.id, true).then(
        revealAfter(existing.id),
      );
      return;
    }

    const id = openFolderWindow(
      path,
      readFolderViews()[viewKey(spaceSlug, folder.id)] ?? SHARED_VIEW,
      (openedId, loaded) => revealAfter(openedId)(loaded),
    );
    if (highlightEntry) {
      setSelected({
        scopeId: id,
        layoutKeys: [highlightEntry.layoutKey],
      });
    }
  }

  function openFolderWindow(
    path: Crumb[],
    view: FolderView,
    onLoaded: (windowId: string, loaded: boolean) => void = () => {},
  ): string {
    const folderId = path.at(-1)!.id;
    const id = `folder-${++windowIdRef.current}`;
    const { width, height } = sizeToOpen("folder");
    const cascade = (windowIdRef.current % 5) * 24;
    const x = clamp(
      (logicalViewport.width - width) / 2 + cascade - 48,
      8,
      Math.max(8, logicalViewport.width - width - 8),
    );
    const y = clamp(
      TOP_BAR + 28 + cascade,
      TOP_BAR + 6,
      Math.max(
        TOP_BAR + 6,
        logicalViewport.height - TASK_BAR - height - 6,
      ),
    );
    const remembered = rememberedFolder(folderId);
    const next: DeskWindow = {
      id,
      path: [...path],
      x,
      y,
      width,
      height,
      z: ++zRef.current,
      minimized: false,
      maximized: false,
      sidePreviewLayoutKey: null,
      view,
      seenViews: {},
      labelFilter: null,
      newBaseline: null,
      data: remembered ?? blankFolder(),
    };
    setDeskWindows((current) => [...current, next]);
    enterWindow(id);
    setAddressStates((current) => ({
      ...current,
      [id]: {
        value: folderAddress(path),
        busy: false,
        error: null,
      },
    }));
    void loadDeskWindow(id, folderId, remembered !== null, view.details).then(
      (loaded) => onLoaded(id, loaded),
    );
    return id;
  }

  function rememberedFolder(folderId: string): FolderData | null {
    if (folderId !== ROOT_ID) {
      return rememberedFoldersRef.current.get(folderId) ?? null;
    }
    const root = rootDataRef.current;
    return root.loading || root.error ? null : root;
  }

  // 키가 이 창으로 가게 초점을 옮긴다(#51). 바탕화면의 폴더 아이콘에 초점이 남아 있으면, 창을
  // 열고 누른 Ctrl+A·Delete가 바탕화면에 먹는다. 창 안의 입력칸이나 아이콘에 있으면 그대로 둔다.
  function enterWindow(windowId: string) {
    window.requestAnimationFrame(() => {
      const frame = document.querySelector(
        `[data-folder-window="${windowId}"]`,
      );
      if (frame && !frame.contains(document.activeElement)) {
        scopeCanvas(windowId)?.focus({ preventScroll: true });
      }
    });
  }

  // 창이 보여 줄 폴더를 바꾼다. 본 적 있는 폴더면 그 목록부터 보여 주고 뒤에서 최신으로
  // 바꾼다(#50).
  function showFolder(windowId: string, path: Crumb[]) {
    const folderId = path.at(-1)!.id;
    const remembered = rememberedFolder(folderId);
    // 따로 정해 둔 것이 없으면, 이 창에서 봤던 폴더는 그때 보던 대로 본다. 처음 가는 폴더는
    // 들어갈 때만 지금 보던 방법을 이어받는다 — 올라갈 때는 손댄 적 없는 상위 폴더다.
    const from = scopeWindow(windowId);
    const seenViews = {
      ...from?.seenViews,
      [scopeFolderId(windowId)]: viewOf(windowId),
    };
    const goesUp = path.length < (from?.path.length ?? 0);
    const view =
      readFolderViews()[viewKey(spaceSlug, folderId)] ??
      seenViews[folderId] ??
      (goesUp ? SHARED_VIEW : viewOf(windowId));
    cancelScopeRequests(windowId);
    setSelected((current) =>
      current?.scopeId === windowId ? null : current,
    );
    setDeskWindows((current) =>
      current.map((item) =>
        item.id === windowId
          ? {
              ...item,
              path,
              sidePreviewLayoutKey: null,
              view,
              seenViews,
              labelFilter: null,
              newBaseline: null,
              data: remembered ?? blankFolder(),
            }
          : item,
      ),
    );
    setAddressStates((current) => ({
      ...current,
      [windowId]: { value: folderAddress(path), busy: false, error: null },
    }));
    void loadDeskWindow(
      windowId,
      folderId,
      remembered !== null,
      view.details,
    );
  }

  function sizeToOpen(kind: PlacedWindowKind) {
    return openingSize(kind, windowSizes, windowRoom(logicalViewport));
  }

  function openFolder(entry: Entry, scopeId: string) {
    setContextMenu(null);
    if (scopeId !== ROOT_SCOPE) {
      const currentWindow = scopeWindow(scopeId);
      const nextPath = [
        ...(currentWindow?.path ?? [{ id: ROOT_ID, name: "ShareDesk" }]),
        { id: entry.id, name: entry.name },
      ];
      showFolder(scopeId, nextPath);
      return;
    }

    openFolderPath([
      { id: ROOT_ID, name: "ShareDesk" },
      { id: entry.id, name: entry.name },
    ]);
  }

  function downloadEntry(entry: Entry) {
    downloadOriginal(entry);
    setNotice(t("‘{name}’ 내려받기를 시작했습니다", { name: entry.name }));
  }

  // ── 동시 다운로드 목록(#103) ──────────────────────────────────────────────
  // 여러 파일을 한 번에 고르고 내려받으면 우하단 목록에 줄을 세우고, 최대
  // DOWNLOAD_CONCURRENCY개만 동시에 받는다. 서버 경로와 권한 검사는 단일
  // 다운로드와 같은 /api/drive/download를 그대로 쓴다.
  function writeDownloadItems(items: DownloadItem[]) {
    downloadItemsRef.current = items;
    setDownloadItems(items);
  }

  function saveDownloadedBlob(blob: Blob, fileName: string) {
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    // 클릭 직후에 해제하면 저장이 취소되는 브라우저가 있어 한 박자 늦춘다.
    window.setTimeout(() => URL.revokeObjectURL(href), 60_000);
  }

  function queueDownloads(entries: Entry[]) {
    // 폴더는 단일 다운로드와 마찬가지로 받을 수 없다.
    const targets = entries.filter((entry) => !entry.isFolder);
    if (targets.length === 0) return;
    setContextMenu(null);
    // 목록이 닫혀 있는 동안 끝난 항목은 새 묶음을 시작할 때 정리한다 —
    // 화면에 떠 있는 목록은 사용자 눈앞에서 바뀌지 않게 그대로 둔다.
    const kept = downloadPanelOpen
      ? downloadItemsRef.current
      : pruneFinishedDownloads(downloadItemsRef.current);
    writeDownloadItems([
      ...kept,
      ...targets.map((entry) =>
        newDownloadItem(
          crypto.randomUUID(),
          entry.id,
          entry.name,
          downloadFileName(entry),
          entry.size,
        ),
      ),
    ]);
    setDownloadPanelOpen(true);
    pumpDownloadQueue();
  }

  function pumpDownloadQueue() {
    const starts = nextDownloadStarts(
      downloadItemsRef.current,
      DOWNLOAD_CONCURRENCY,
    );
    if (starts.length === 0) return;
    writeDownloadItems(startDownloads(downloadItemsRef.current, starts));
    for (const id of starts) void runQueuedDownload(id);
  }

  function patchQueuedDownload(id: string, patch: Partial<DownloadItem>) {
    writeDownloadItems(patchDownloadItem(downloadItemsRef.current, id, patch));
  }

  async function runQueuedDownload(id: string) {
    const item = downloadItemsRef.current.find(
      (candidate) => candidate.id === id,
    );
    if (!item) return;
    try {
      // 큰 파일을 통째로 메모리에 모으면(blob 저장 방식) 동시 3개와 겹쳐
      // 탭이 죽을 수 있다 — 일정 크기 이상은 브라우저의 다운로드 관리자에
      // 맡긴다(디스크 스트리밍, 진행률은 브라우저 쪽에 보인다).
      if (item.size !== null && item.size > LARGE_DOWNLOAD_BYTES) {
        const anchor = document.createElement("a");
        anchor.href = apiPath(`/api/drive/download?id=${encodeURIComponent(item.entryId)}`);
        anchor.download = item.fileName;
        anchor.rel = "noopener";
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        patchQueuedDownload(id, {
          status: "done",
          transferred: item.size,
          total: item.size,
        });
        return;
      }
      const response = await fetch(
        apiPath(`/api/drive/download?id=${encodeURIComponent(item.entryId)}`),
        { cache: "no-store" },
      );
      if (!response.ok || !response.body) {
        throw new Error("다운로드를 시작하지 못했습니다");
      }
      // Content-Length가 없으면 total이 null이라 진행률을 불확정으로 그린다.
      const total = parseContentLength(response.headers.get("content-length"));
      const reader = response.body.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let transferred = 0;
      patchQueuedDownload(id, { transferred: 0, total });
      reportTransferProgress({
        id,
        kind: "download",
        name: item.name,
        transferred: 0,
        total,
      });
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        // 스트림이 돌려준 버퍼는 재사용될 수 있어 복사해 모은다.
        chunks.push(new Uint8Array(chunk.value));
        transferred += chunk.value.byteLength;
        patchQueuedDownload(id, { transferred, total });
        reportTransferProgress({
          id,
          kind: "download",
          name: item.name,
          transferred,
          total,
        });
      }
      saveDownloadedBlob(new Blob(chunks), item.fileName);
      patchQueuedDownload(id, {
        status: "done",
        transferred,
        total: total ?? transferred,
      });
    } catch (error) {
      patchQueuedDownload(id, {
        status: "failed",
        error: errorMessage(error, "다운로드에 실패했습니다"),
      });
    } finally {
      reportTransferProgress(null, id);
      // 자리가 비었으니 대기 중인 다음 항목을 올린다.
      pumpDownloadQueue();
    }
  }

  function retryQueuedDownload(id: string) {
    writeDownloadItems(retryDownloadItem(downloadItemsRef.current, id));
    pumpDownloadQueue();
  }

  // 이 자리에서 고른 것. 고른 뒤 다른 사람이 지운 항목은 빠진다.
  // 화면에 보이는 것들을 보이는 순서대로.
  function shownEntries(scopeId: string): Entry[] {
    const arrangement = arrangements.get(scopeId);
    if (arrangement) return arrangement.entries;
    if (scopeId === ROOT_SCOPE) return rootData.entries;
    const item = scopeWindow(scopeId);
    return item ? windowVisibleEntries(item) : [];
  }

  // 라벨 필터에 걸러져 안 보이게 된 것은 고른 적이 있어도 대상이 아니다.
  function selectedEntries(scopeId: string): Entry[] {
    if (selected?.scopeId !== scopeId) return [];
    const keys = new Set(selected.layoutKeys);
    return shownEntries(scopeId).filter((entry) => keys.has(entry.layoutKey));
  }

  // 고른 것 안에서 부른 동작은 고른 것 전부에, 밖에서 부르면 그 항목 하나에 한다(#51).
  function selectedBatch(scopeId: string, entry: Entry): Entry[] {
    const chosen = selectedEntries(scopeId);
    return chosen.some((candidate) => candidate.layoutKey === entry.layoutKey)
      ? chosen
      : [entry];
  }

  // 고른 것에 파일이 둘 이상일 때만 한꺼번에 받기를 내놓는다. 폴더는 받을 수 없다.
  function selectedDownloadTargets(scopeId: string, entry: Entry): Entry[] {
    const files = selectedBatch(scopeId, entry).filter(
      (candidate) => !candidate.isFolder,
    );
    return files.length > 1 ? files : [];
  }

  // 닫아도 진행 중인 다운로드는 계속된다 — 끝난 항목만 정리하고 감춘다.
  function closeDownloadPanel() {
    writeDownloadItems(pruneFinishedDownloads(downloadItemsRef.current));
    setDownloadPanelOpen(false);
  }

  async function loadPreviewText(entry: Entry, instanceId: number) {
    const controller = new AbortController();
    previewLoadControllerRef.current = controller;
    try {
      const response = await fetch(previewUrl(entry), {
        cache: "no-store",
        headers: { Range: `bytes=0-${TEXT_EDIT_LIMIT}` },
        signal: controller.signal,
      });
      if (!response.ok && response.status !== 206) {
        throw new Error(t("내용을 불러오지 못했습니다"));
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      const contentRange = response.headers.get("content-range");
      const rangeTotal = contentRange?.match(/\/(\d+)$/)?.[1];
      const totalBytes = rangeTotal ? Number(rangeTotal) : entry.size;
      const truncated =
        bytes.byteLength > TEXT_EDIT_LIMIT ||
        (totalBytes !== null && totalBytes > TEXT_EDIT_LIMIT);
      const shownBytes = bytes.subarray(0, TEXT_EDIT_LIMIT);
      let invalidUtf8 = false;
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(shownBytes);
      } catch {
        invalidUtf8 = true;
        text = new TextDecoder().decode(shownBytes);
      }
      const readOnlyReason = invalidUtf8
        ? "올바른 UTF-8 텍스트가 아니어서 글자가 손상될 수 있습니다. 이 화면에서는 저장할 수 없습니다."
        : truncated
          ? "1 MiB를 넘는 파일은 앞부분만 표시하며 읽기 전용입니다."
          : null;
      if (previewInstanceRef.current !== instanceId) return;
      setPreviewWindow((current) =>
        current?.instanceId === instanceId && current.entry.id === entry.id
          ? {
              ...current,
              text,
              originalText: text,
              textLoading: false,
              textReadOnlyReason: readOnlyReason,
            }
          : current,
      );
    } catch (error) {
      if (
        isAbortError(error) ||
        previewInstanceRef.current !== instanceId
      ) {
        return;
      }
      setPreviewWindow((current) =>
        current?.instanceId === instanceId && current.entry.id === entry.id
          ? {
              ...current,
              textLoading: false,
              textError: errorMessage(error, t("내용을 불러오지 못했습니다")),
            }
          : current,
      );
    } finally {
      if (previewLoadControllerRef.current === controller) {
        previewLoadControllerRef.current = null;
      }
    }
  }

  function entryLayoutTargets(entry: Entry): LayoutMigrationTarget[] {
    const targets: LayoutMigrationTarget[] = [];
    const addTarget = (
      scopeId: string,
      folderId: string,
      data: FolderData,
    ) => {
      const index = data.entries.findIndex((current) => current.id === entry.id);
      if (index < 0) return;
      const currentEntry = data.entries[index];
      const placement =
        transientPositionsRef.current[`${scopeId}:${currentEntry.layoutKey}`] ??
        transientPositionsRef.current[`${scopeId}:${entry.layoutKey}`] ??
        data.positions[currentEntry.layoutKey] ??
        data.positions[entry.layoutKey] ??
        defaultPlacement(index);
      targets.push({
        scopeId,
        folderId,
        folderIdentity: data.folderIdentity,
        position: { x: placement.x, y: placement.y },
      });
    };

    addTarget(ROOT_SCOPE, ROOT_ID, rootDataRef.current);
    for (const item of windowsRef.current) {
      const folderId = item.path.at(-1)?.id;
      if (folderId) addTarget(item.id, folderId, item.data);
    }
    return targets;
  }

  function replaceEntryEverywhere(
    previousEntry: Entry,
    entry: Entry,
    layoutTargets: LayoutMigrationTarget[],
  ) {
    const targetByScope = new Map(
      layoutTargets.map((target) => [target.scopeId, target] as const),
    );
    const displayedPlacement = (scopeId: string) => {
      const target = targetByScope.get(scopeId);
      return target
        ? { ...target.position, version: 0 }
        : undefined;
    };

    setRootData((current) =>
      migrateEntryLayoutKey(
        current,
        previousEntry,
        entry,
        displayedPlacement(ROOT_SCOPE),
      ),
    );
    setDeskWindows((current) =>
      current.map((item) => {
        const data = migrateEntryLayoutKey(
          item.data,
          previousEntry,
          entry,
          displayedPlacement(item.id),
        );
        return data === item.data ? item : { ...item, data };
      }),
    );
    setSelected((current) => {
      if (!current) return current;
      const layoutKeys = migrateLayoutKeys(
        current.layoutKeys,
        previousEntry.layoutKey,
        entry.layoutKey,
      );
      return layoutKeys === current.layoutKeys
        ? current
        : { ...current, layoutKeys: [...layoutKeys] };
    });

    const keyboardSelection = keyboardSelectionRef.current;
    if (keyboardSelection) {
      const selectedLayoutKeys = migrateLayoutKeys(
        keyboardSelection.state.selectedLayoutKeys,
        previousEntry.layoutKey,
        entry.layoutKey,
      );
      const anchorLayoutKey = migrateLayoutKey(
        keyboardSelection.state.anchorLayoutKey,
        previousEntry.layoutKey,
        entry.layoutKey,
      );
      const focusLayoutKey = migrateLayoutKey(
        keyboardSelection.state.focusLayoutKey,
        previousEntry.layoutKey,
        entry.layoutKey,
      );
      if (
        selectedLayoutKeys !== keyboardSelection.state.selectedLayoutKeys ||
        anchorLayoutKey !== keyboardSelection.state.anchorLayoutKey ||
        focusLayoutKey !== keyboardSelection.state.focusLayoutKey
      ) {
        keyboardSelectionRef.current = {
          ...keyboardSelection,
          state: { selectedLayoutKeys, anchorLayoutKey, focusLayoutKey },
        };
      }
    }

    setSearchWindow((current) =>
      current
        ? {
            ...current,
            results: current.results.map((result) =>
              result.entry.id === entry.id ? { ...result, entry } : result,
            ),
          }
        : current,
    );
    setContextMenu((current) =>
      current
        ? {
            ...current,
            entry: current.entry?.id === entry.id ? entry : current.entry,
            searchResult:
              current.searchResult?.entry.id === entry.id
                ? { ...current.searchResult, entry }
                : current.searchResult,
          }
        : current,
    );

    if (previousEntry.layoutKey !== entry.layoutKey) {
      setTransientPositions((current) => {
        let next = current;
        for (const target of layoutTargets) {
          const key = `${target.scopeId}:${previousEntry.layoutKey}`;
          if (!(key in next)) continue;
          if (next === current) next = { ...current };
          delete next[key];
        }
        return next;
      });
    }
  }

  async function persistMigratedEntryPositions(
    previousEntry: Entry,
    entry: Entry,
    layoutTargets: LayoutMigrationTarget[],
    preferredScopeId: string | null,
    signal: AbortSignal,
  ) {
    if (
      previousEntry.layoutKey === entry.layoutKey ||
      layoutTargets.length === 0
    ) {
      return true;
    }
    const groups = groupLayoutMigrationTargets(
      layoutTargets,
      preferredScopeId,
    );
    const coveredScopes = new Set(groups.flatMap((group) => group.scopeIds));
    const outcomes = await Promise.all(
      groups.map(async (group) => {
        try {
          const snapshot = await apiJson<LayoutSnapshot>(
            apiPath("/api/desktop/layout"),
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              signal,
              body: JSON.stringify({
                folderId: group.folderId,
                folderIdentity: group.folderIdentity,
                updates: [
                  {
                    entryId: entry.id,
                    expectedVersion: 0,
                    x: group.position.x,
                    y: group.position.y,
                  },
                ],
              }),
            },
          );
          if (
            snapshot.folderIdentity !== group.folderIdentity ||
            !snapshot.positions[entry.layoutKey]
          ) {
            return false;
          }
          const positions = { ...snapshot.positions };
          delete positions[previousEntry.layoutKey];
          const migratedSnapshot = { ...snapshot, positions };
          for (const scopeId of group.scopeIds) {
            applySnapshot(scopeId, group.folderId, migratedSnapshot);
          }
          return true;
        } catch (error) {
          if (isAbortError(error)) throw error;
          return false;
        }
      }),
    );
    return (
      layoutTargets.every((target) => coveredScopes.has(target.scopeId)) &&
      outcomes.every(Boolean)
    );
  }

  async function savePreviewText() {
    const preview = previewWindow;
    const readOnlyReason = preview
      ? previewTextReadOnlyReason(preview, allowEdit)
      : null;
    if (
      !preview ||
      preview.kind !== "text" ||
      preview.text === null ||
      !isEditableTextEntry(preview.entry) ||
      readOnlyReason ||
      preview.textSaving
    ) {
      return;
    }
    const textSnapshot = preview.text;
    if (!preview.entry.version) {
      setPreviewWindow((current) =>
        current
          ? {
              ...current,
              textSaveError:
                t("최신 버전 정보가 없어 저장하지 않았습니다. 새로고침 후 다시 열어 주세요."),
            }
          : current,
      );
      return;
    }
    if (new TextEncoder().encode(textSnapshot).byteLength > TEXT_EDIT_LIMIT) {
      setPreviewWindow((current) =>
        current
          ? {
              ...current,
              textSaveError: t("텍스트 파일은 1 MiB까지 저장할 수 있습니다."),
            }
          : current,
      );
      return;
    }
    setPreviewWindow((current) =>
      current?.instanceId === preview.instanceId
        ? {
            ...current,
            textSaving: true,
            textSaveError: null,
            textConflict: false,
          }
        : current,
    );
    const controller = new AbortController();
    previewSaveControllerRef.current = controller;
    try {
      const result = await apiJson<{ entry: Entry }>(apiPath("/api/drive/content"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          id: preview.entry.id,
          expectedVersion: preview.entry.version,
          mimeType: "text/plain",
          content: textSnapshot,
        }),
      });
      // 내가 고친 버전도 NEW가 아니다(#16 C-2) — 그 뒤 누가 다시 고치면 다시 NEW.
      markOwnUpload(result.entry.id, entryTime(result.entry));
      if (previewInstanceRef.current !== preview.instanceId) return;
      const layoutTargets = entryLayoutTargets(preview.entry);
      const preferredScopeId =
        previewOpenerRef.current?.scopeId ??
        (selected?.layoutKeys.includes(preview.entry.layoutKey)
          ? selected.scopeId
          : null);
      replaceEntryEverywhere(preview.entry, result.entry, layoutTargets);
      setPreviewWindow((current) =>
        current?.instanceId === preview.instanceId &&
        current.entry.id === preview.entry.id
          ? (() => {
              const saved = reconcileSavedDraft(
                current.text ?? "",
                textSnapshot,
              );
              return {
                ...current,
                entry: result.entry,
                text: saved.draft,
                originalText: saved.original,
                textSaving: true,
                textSaveError: null,
                textConflict: false,
              };
            })()
          : current,
      );
      const positionSaved = await persistMigratedEntryPositions(
        preview.entry,
        result.entry,
        layoutTargets,
        preferredScopeId,
        controller.signal,
      );
      if (previewInstanceRef.current !== preview.instanceId) return;
      setPreviewWindow((current) =>
        current?.instanceId === preview.instanceId
          ? { ...current, textSaving: false }
          : current,
      );
      setNotice(
        positionSaved
          ? t("텍스트 파일을 저장했습니다")
          : t("텍스트는 저장했지만 아이콘 위치를 저장하지 못했습니다"),
      );
    } catch (error) {
      if (
        isAbortError(error) ||
        previewInstanceRef.current !== preview.instanceId
      ) {
        return;
      }
      const conflict = (error as Error & { status?: number }).status === 409;
      setPreviewWindow((current) =>
        current?.instanceId === preview.instanceId &&
        current.entry.id === preview.entry.id
          ? {
              ...current,
              textSaving: false,
              textConflict: conflict,
              textSaveError: conflict
                ? t("다른 사람이 먼저 파일을 바꿨습니다. 현재 글은 덮어쓰지 않았습니다.")
                : errorMessage(error, t("텍스트 파일을 저장하지 못했습니다")),
            }
          : current,
      );
    } finally {
      if (previewSaveControllerRef.current === controller) {
        previewSaveControllerRef.current = null;
      }
    }
  }

  function activePreviewDiscardReason() {
    const current = previewWindowRef.current;
    if (!current) return null;
    return previewDiscardReason({
      editable: current.kind === "text",
      text: current.text,
      originalText: current.originalText,
      saving:
        current.textSaving || previewSaveControllerRef.current !== null,
    });
  }

  function confirmPreviewDiscard() {
    const reason = activePreviewDiscardReason();
    if (!reason) return true;
    if (reason === "saving") {
      setNotice(t("텍스트 파일을 저장하는 중입니다. 저장이 끝난 뒤 다시 시도해 주세요"));
      return false;
    }
    return window.confirm(t("저장하지 않은 내용이 있습니다. 변경 내용을 버릴까요?"));
  }

  function openPreview(
    entry: Entry,
    keyboardOpener?: { element: HTMLElement; scopeId: string },
    scopeId: string | null = null,
  ) {
    const kind = previewKindOf(entry);
    if (!kind) {
      downloadEntry(entry);
      return;
    }
    if (!confirmPreviewDiscard()) return;
    previewOpenerRef.current = keyboardOpener
      ? {
          ...keyboardOpener,
          entryId: entry.id,
        }
      : null;
    setContextMenu(null);
    const instanceId = beginPreviewInstance();
    const z = ++zRef.current;
    const { width: previewWidth, height: previewHeight } =
      sizeToOpen("preview");
    setPreviewWindow({
      instanceId,
      entry,
      scopeId,
      kind,
      x: clamp(
        (logicalViewport.width - previewWidth) / 2,
        8,
        Math.max(8, logicalViewport.width - previewWidth - 8),
      ),
      y: clamp(
        TOP_BAR +
          (logicalViewport.height - TOP_BAR - TASK_BAR - previewHeight) / 2,
        TOP_BAR + 6,
        Math.max(
          TOP_BAR + 6,
          logicalViewport.height - TASK_BAR - previewHeight - 6,
        ),
      ),
      z,
      minimized: false,
      maximized: previewWindow?.maximized ?? false,
      text: null,
      originalText: null,
      textLoading: kind === "text",
      textError: null,
      textSaveError: null,
      textReadOnlyReason: null,
      textSaving: false,
      textConflict: false,
    });
    if (keyboardOpener) {
      setPreviewFocusRequest((current) => current + 1);
    }
    if (kind === "text") void loadPreviewText(entry, instanceId);
  }

  function closePreview() {
    if (!confirmPreviewDiscard()) return;
    const opener = previewOpenerRef.current;
    previewOpenerRef.current = null;
    cancelPreviewRequests();
    previewWindowRef.current = null;
    setPreviewWindow(null);
    window.requestAnimationFrame(() => {
      if (opener?.element.isConnected) {
        opener.element.focus();
        return;
      }
      if (opener) findEntryButton(opener.scopeId, opener.entryId)?.focus();
    });
  }

  function discardActivePreview() {
    previewOpenerRef.current = null;
    cancelPreviewRequests();
    previewWindowRef.current = null;
    setPreviewWindow(null);
  }

  function discardPreviewForEntry(entryId: string) {
    if (previewWindowRef.current?.entry.id !== entryId) return;
    discardActivePreview();
  }

  function confirmPreviewRenameTransition(entryId: string, nextName: string) {
    const current = previewWindowRef.current;
    if (!current || current.entry.id !== entryId) return true;
    if (activePreviewDiscardReason() === "saving") {
      return confirmPreviewDiscard();
    }
    const nextEntry = { ...current.entry, name: nextName };
    const nextKind = previewKindOf(nextEntry);
    const losesTextEditing =
      current.kind === "text" &&
      isEditableTextEntry(current.entry) &&
      !isEditableTextEntry(nextEntry);
    if (nextKind === current.kind && !losesTextEditing) return true;
    return confirmPreviewDiscard();
  }

  function updatePreviewAfterRename(previousId: string, entry: Entry): boolean {
    const current = previewWindowRef.current;
    if (!current || current.entry.id !== previousId) return false;
    const nextKind = previewKindOf(entry);
    if (!nextKind) {
      discardActivePreview();
      setNotice(
        t("새 이름의 파일은 미리보기를 지원하지 않아 창을 닫았습니다"),
      );
      return true;
    }

    const losesTextEditing =
      current.kind === "text" &&
      nextKind === "text" &&
      isEditableTextEntry(current.entry) &&
      !isEditableTextEntry(entry);
    if (nextKind === current.kind && entry.id === previousId) {
      const next = {
        ...current,
        entry,
        text: losesTextEditing ? current.originalText : current.text,
        textSaveError: losesTextEditing ? null : current.textSaveError,
        textConflict: losesTextEditing ? false : current.textConflict,
      };
      previewWindowRef.current = next;
      setPreviewWindow((active) =>
        active?.instanceId === current.instanceId
          ? {
              ...active,
              entry,
              text: losesTextEditing ? active.originalText : active.text,
              textSaveError: losesTextEditing ? null : active.textSaveError,
              textConflict: losesTextEditing ? false : active.textConflict,
            }
          : active,
      );
      return false;
    }

    const kindChanged = nextKind !== current.kind;
    const shouldReload = kindChanged
      ? nextKind === "text"
      : current.kind === "text" && current.textLoading;
    const instanceId = beginPreviewInstance();
    const next: PreviewWindowState = {
      ...current,
      instanceId,
      entry,
      kind: nextKind,
      text: kindChanged
        ? null
        : losesTextEditing
          ? current.originalText
          : current.text,
      originalText: kindChanged ? null : current.originalText,
      textLoading: shouldReload,
      textError: kindChanged || shouldReload ? null : current.textError,
      textReadOnlyReason: kindChanged ? null : current.textReadOnlyReason,
      textSaving: false,
      textSaveError: null,
      textConflict: false,
    };
    previewWindowRef.current = next;
    setPreviewWindow((active) =>
      active?.instanceId === current.instanceId
        ? {
            ...active,
            instanceId,
            entry,
            kind: nextKind,
            text: kindChanged
              ? null
              : losesTextEditing
                ? active.originalText
                : active.text,
            originalText: kindChanged ? null : active.originalText,
            textLoading: shouldReload,
            textError: kindChanged || shouldReload ? null : active.textError,
            textReadOnlyReason: kindChanged
              ? null
              : active.textReadOnlyReason,
            textSaving: false,
            textSaveError: null,
            textConflict: false,
          }
        : active,
    );
    if (shouldReload) void loadPreviewText(entry, instanceId);
    return false;
  }

  function focusFolderSidePreview(windowId: string) {
    window.requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(
          `[data-folder-side-preview="${windowId}"]`,
        )
        ?.focus();
    });
  }

  function showFolderSidePreview(
    windowId: string,
    entry: Entry,
  ) {
    if (previewKindOf(entry) !== "image" || !scopeWindow(windowId)) {
      return false;
    }
    setContextMenu(null);
    setDeskWindows((current) =>
      current.map((item) =>
        item.id === windowId
          ? { ...item, sidePreviewLayoutKey: entry.layoutKey }
          : item,
      ),
    );
    // 터치로 열어도 이어서 방향키로 넘길 수 있게 언제나 초점을 준다.
    focusFolderSidePreview(windowId);
    return true;
  }

  // 보던 파일이 지워지거나 걸러져 사라지면 미리보기도 닫힌 것이다.
  function sidePreviewEntryOf(item: DeskWindow) {
    return windowVisibleEntries(item).find(
      (entry) =>
        !entry.isFolder && entry.layoutKey === item.sidePreviewLayoutKey,
    );
  }

  function syncFolderSidePreview(windowId: string, entry: Entry) {
    const target = scopeWindow(windowId);
    if (windowId === ROOT_SCOPE || !target) return false;
    // 열려 있는 미리보기는 영상·문서를 골라도 닫지 않고 그 파일을 이어서 보여 준다(#45).
    const opened =
      previewKindOf(entry) === "image" ||
      (!entry.isFolder && sidePreviewEntryOf(target) !== undefined);
    setDeskWindows((current) =>
      current.map((item) =>
        item.id === windowId
          ? {
              ...item,
              sidePreviewLayoutKey: opened ? entry.layoutKey : null,
            }
          : item,
      ),
    );
    return opened;
  }

  function closeFolderSidePreview(windowId: string, entry?: Entry) {
    setDeskWindows((current) =>
      current.map((item) =>
        item.id === windowId
          ? { ...item, sidePreviewLayoutKey: null }
          : item,
      ),
    );
    if (entry) {
      window.requestAnimationFrame(() => {
        findEntryButton(windowId, entry.id)?.focus();
      });
    }
  }

  function isPreviewMedia(entry: Entry) {
    const kind = previewKindOf(entry);
    return kind === "image" || kind === "video";
  }

  // 미리보기로 넘겨 볼 파일들(폴더 제외)을 화면에 놓인 순서로. 라벨 필터(#16 C-7)로
  // 숨은 항목은 건너뛴다 — 보이는 것끼리만 넘긴다.
  function previewFiles(
    scopeId: string,
    accept: (entry: Entry) => boolean = () => true,
  ) {
    const item = scopeWindow(scopeId);
    const entries = scopeData(scopeId)?.entries ?? [];
    const files = new Map(
      (item ? windowVisibleEntries(item) : entries)
        .filter((entry) => !entry.isFolder && accept(entry))
        .map((entry) => [entry.layoutKey, entry]),
    );
    const icons = keyboardSelectableIcons(scopeId, entries).filter((icon) =>
      files.has(icon.layoutKey),
    );
    return {
      icons,
      ordered: previewRows(icons)
        .flat()
        .map((icon) => files.get(icon.layoutKey)!),
    };
  }

  function selectPreviewedEntry(scopeId: string, entry: Entry) {
    selectOnly(scopeId, entry);
    findEntryButton(scopeId, entry.id)?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }

  function moveFolderSidePreview(
    item: DeskWindow,
    entry: Entry,
    arrow: DesktopArrowKey,
  ) {
    const { icons, ordered } = previewFiles(item.id);
    const nextLayoutKey = nextPreviewKey(icons, entry.layoutKey, arrow);
    const nextEntry = ordered.find(
      (candidate) => candidate.layoutKey === nextLayoutKey,
    );
    // 맨 끝이라 넘어갈 것이 없어도 초점은 미리보기에 남긴다.
    focusFolderSidePreview(item.id);
    if (!nextEntry) return;
    setDeskWindows((current) =>
      current.map((value) =>
        value.id === item.id
          ? { ...value, sidePreviewLayoutKey: nextEntry.layoutKey }
          : value,
      ),
    );
    selectPreviewedEntry(item.id, nextEntry);
  }

  // 큰 창은 사진과 영상끼리 넘긴다 — 문서는 창 안의 뷰어가 방향키를 쓴다.
  function movePreviewWindowEntry(arrow: DesktopArrowKey) {
    if (!previewWindow?.scopeId) return;
    const { scopeId, entry } = previewWindow;
    const { icons, ordered } = previewFiles(scopeId, isPreviewMedia);
    if (!ordered.some((file) => file.layoutKey === entry.layoutKey)) return;
    const nextLayoutKey = nextPreviewKey(icons, entry.layoutKey, arrow);
    const next = ordered.find((file) => file.layoutKey === nextLayoutKey);
    const kind = next && previewKindOf(next);
    if (!next || !kind) return;
    const instanceId = beginPreviewInstance();
    setPreviewWindow((current) =>
      current
        ? { ...current, instanceId, entry: next, kind }
        : current,
    );
    selectPreviewedEntry(scopeId, next);
    // 폴더의 옆 미리보기도 같은 파일로 맞추고, 닫으면 거기서 이어서 넘기게 한다.
    const item = scopeWindow(scopeId);
    const sidePreview = item && sidePreviewEntryOf(item)
      ? document.querySelector<HTMLElement>(
          `[data-folder-side-preview="${scopeId}"]`,
        )
      : null;
    if (sidePreview) syncFolderSidePreview(scopeId, next);
    const element = sidePreview ?? findEntryButton(scopeId, next.id);
    if (element) {
      previewOpenerRef.current = { element, scopeId, entryId: next.id };
    }
  }

  // 큰 창에서 다음에 볼 사진도 미리 받아 둔다.
  function previewWindowNearby() {
    if (!previewWindow?.scopeId) return [];
    const { ordered } = previewFiles(previewWindow.scopeId, isPreviewMedia);
    const index = ordered.findIndex(
      (file) => file.layoutKey === previewWindow.entry.layoutKey,
    );
    return index < 0
      ? []
      : folderImagePreviewEntries(
          nearbyFolderImages(ordered, index, SIDE_PREVIEW_NEARBY),
        );
  }

  function openPreviewInScope(
    entry: Entry,
    scopeId: string,
    keyboardOpener?: HTMLElement,
  ) {
    if (showFolderSidePreview(scopeId, entry)) return;
    openPreview(
      entry,
      keyboardOpener ? { element: keyboardOpener, scopeId } : undefined,
      scopeId,
    );
  }

  function activateEntry(
    entry: Entry,
    scopeId: string,
    keyboardOpener?: HTMLElement,
  ) {
    if (movingEntryIdsRef.current.has(entry.id)) return;
    const action = fileActivationAction(entry, downloadFirst);
    if (action === "folder") openFolder(entry, scopeId);
    else if (action === "preview") {
      openPreviewInScope(entry, scopeId, keyboardOpener);
    }
    else downloadEntry(entry);
  }

  function openSearchResult(
    result: SearchResult,
    opener?: HTMLElement,
    respectDownloadPreference = true,
  ) {
    setContextMenu(null);
    const action = fileActivationAction(
      result.entry,
      respectDownloadPreference && downloadFirst,
    );
    if (action === "folder") {
      openFolderPath([
        ...result.breadcrumbs,
        { id: result.entry.id, name: result.entry.name },
      ]);
      return;
    }
    if (action === "preview") {
      openPreview(
        result.entry,
        opener ? { element: opener, scopeId: ROOT_SCOPE } : undefined,
      );
    } else downloadEntry(result.entry);
  }

  function openPreviewInNewTab(entry: Entry, opener?: HTMLElement) {
    window.open(previewUrl(entry), "_blank", "noopener,noreferrer");
    setContextMenu(null);
    opener?.focus();
  }

  function openOriginalLocation(result: SearchResult) {
    setContextMenu(null);
    openFolderPath(result.breadcrumbs, result.entry);
  }

  function navigateWindow(windowId: string, crumbIndex: number) {
    const item = scopeWindow(windowId);
    if (!item || crumbIndex >= item.path.length - 1) return;
    const nextPath = item.path.slice(0, crumbIndex + 1);
    showFolder(windowId, nextPath);
  }

  async function navigateAddress(windowId: string) {
    const item = scopeWindow(windowId);
    if (!item) return;
    const request = beginScopedRequest(addressRequestsRef.current, windowId);
    const currentAddress =
      addressStates[windowId]?.value ?? folderAddress(item.path);
    const requestedPath = currentAddress.trim() || "/";
    setAddressStates((current) => ({
      ...current,
      [windowId]: { value: currentAddress, busy: true, error: null },
    }));
    try {
      const result = await apiJson<{ folderId: string; crumbs: Crumb[] }>(
        apiPath(`/api/drive/path?path=${encodeURIComponent(requestedPath)}`),
        {
          method: "GET",
          cache: "no-store",
          signal: request.controller.signal,
        },
      );
      if (
        addressRequestsRef.current.get(windowId) !== request ||
        !windowsRef.current.some((windowItem) => windowItem.id === windowId)
      ) {
        return;
      }
      const nextPath = result.crumbs.length
        ? result.crumbs
        : [{ id: ROOT_ID, name: "ShareDesk" }];
      showFolder(windowId, nextPath);
    } catch (error) {
      if (
        isAbortError(error) ||
        addressRequestsRef.current.get(windowId) !== request
      ) {
        return;
      }
      setAddressStates((current) => ({
        ...current,
        [windowId]: {
          value: current[windowId]?.value ?? currentAddress,
          busy: false,
          error: errorMessage(error, t("폴더 주소를 찾지 못했습니다")),
        },
      }));
    } finally {
      finishScopedRequest(addressRequestsRef.current, windowId, request);
    }
  }

  async function openFolderNote(item: DeskWindow) {
    const folder = item.path.at(-1);
    if (!folder) return;
    setContextMenu(null);
    const instanceId = beginFolderNoteInstance();
    const controller = new AbortController();
    folderNoteLoadControllerRef.current = controller;
    const { width, height } = sizeToOpen("note");
    const x = clamp(
      item.x + 70,
      8,
      Math.max(8, logicalViewport.width - width - 8),
    );
    const y = clamp(
      item.y + 46,
      TOP_BAR + 6,
      Math.max(TOP_BAR + 6, logicalViewport.height - TASK_BAR - height - 6),
    );
    setFolderNoteWindow({
      instanceId,
      folderId: folder.id,
      folderName: folder.name,
      path: item.path,
      x,
      y,
      z: ++zRef.current,
      minimized: false,
      maximized: folderNoteWindow?.maximized ?? false,
      content: "",
      originalContent: "",
      version: null,
      loading: true,
      saving: false,
      error: null,
      conflict: false,
    });
    try {
      const result = await apiJson<{ content: string; version: string | null }>(
        apiPath(`/api/folder-note?folderId=${encodeURIComponent(folder.id)}`),
        { method: "GET", cache: "no-store", signal: controller.signal },
      );
      if (folderNoteInstanceRef.current !== instanceId) return;
      setFolderNoteWindow((current) =>
        current?.instanceId === instanceId && current.folderId === folder.id
          ? {
              ...current,
              content: result.content,
              originalContent: result.content,
              version: result.version,
              loading: false,
            }
          : current,
      );
    } catch (error) {
      if (
        isAbortError(error) ||
        folderNoteInstanceRef.current !== instanceId
      ) {
        return;
      }
      setFolderNoteWindow((current) =>
        current?.instanceId === instanceId && current.folderId === folder.id
          ? {
              ...current,
              loading: false,
              error: errorMessage(error, t("폴더 메모를 불러오지 못했습니다")),
            }
          : current,
      );
    } finally {
      if (folderNoteLoadControllerRef.current === controller) {
        folderNoteLoadControllerRef.current = null;
      }
    }
  }

  async function saveFolderNote() {
    if (!allowEdit) return;
    const note = folderNoteWindow;
    if (!note || note.loading || note.saving) return;
    setFolderNoteWindow((current) =>
      current?.instanceId === note.instanceId
        ? { ...current, saving: true, error: null, conflict: false }
        : current,
    );
    const controller = new AbortController();
    folderNoteSaveControllerRef.current = controller;
    try {
      const result = await apiJson<{ content: string; version: string | null }>(
        apiPath("/api/folder-note"),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            folderId: note.folderId,
            expectedVersion: note.version,
            content: note.content,
          }),
        },
      );
      if (folderNoteInstanceRef.current !== note.instanceId) return;
      setFolderNoteWindow((current) =>
        current?.instanceId === note.instanceId &&
        current.folderId === note.folderId
          ? (() => {
              const saved = reconcileSavedDraft(
                current.content,
                result.content,
              );
              return {
                ...current,
                content: saved.draft,
                originalContent: saved.original,
                version: result.version,
                saving: false,
                conflict: false,
              };
            })()
          : current,
      );
      setNotice(t("폴더 메모를 저장했습니다"));
    } catch (error) {
      if (
        isAbortError(error) ||
        folderNoteInstanceRef.current !== note.instanceId
      ) {
        return;
      }
      const conflict = (error as Error & { status?: number }).status === 409;
      setFolderNoteWindow((current) =>
        current?.instanceId === note.instanceId &&
        current.folderId === note.folderId
          ? {
              ...current,
              saving: false,
              conflict,
              error: conflict
                ? t("다른 사람이 먼저 메모를 바꿨습니다. 현재 글은 덮어쓰지 않았습니다.")
                : errorMessage(error, t("폴더 메모를 저장하지 못했습니다")),
            }
          : current,
      );
    } finally {
      if (folderNoteSaveControllerRef.current === controller) {
        folderNoteSaveControllerRef.current = null;
      }
    }
  }

  // 제목줄을 끌어 창을 옮긴다. 제목줄에 있는 단추를 누른 것은 옮기기가 아니다.
  function moveWindow(
    event: ReactPointerEvent<HTMLElement>,
    maximized: boolean,
    place: (at: { x: number; y: number }) => void,
  ) {
    if (maximized || (event.target as HTMLElement).closest("button")) return;
    trackWindowDrag(event, { edge: "move", onChange: place });
  }

  // 변이나 모서리를 끌어 크기를 바꾸고, 그 종류의 창을 다음에 열 때 쓰게 기억한다(#52).
  function resizeWindow(
    event: ReactPointerEvent<HTMLElement>,
    edge: ResizeEdge,
    kind: PlacedWindowKind,
    place: (rect: WindowRect) => void,
  ) {
    trackWindowDrag(event, {
      edge,
      onChange: (rect) => {
        place(rect);
        setWindowSizes((current) => ({
          ...current,
          [kind]: { width: rect.width, height: rect.height },
        }));
      },
      onEnd: (rect) => saveWindowSize(kind, rect),
    });
  }

  const placeAt =
    <T extends { x: number; y: number }>(
      set: Dispatch<SetStateAction<T | null>>,
    ) =>
    ({ x, y }: { x: number; y: number }) =>
      set((current) => (current ? { ...current, x, y } : current));

  function placeDeskWindow(windowId: string, rect: Partial<WindowRect>) {
    setDeskWindows((current) =>
      current.map((value) =>
        value.id === windowId ? { ...value, ...rect } : value,
      ),
    );
  }

  function toggleMaximize(item: DeskWindow) {
    focusWindow(item.id);
    setDeskWindows((current) =>
      current.map((value) => {
        if (value.id !== item.id) return value;
        if (value.maximized && value.restoreRect) {
          return {
            ...value,
            ...value.restoreRect,
            maximized: false,
            restoreRect: undefined,
          };
        }
        return {
          ...value,
          restoreRect: {
            x: value.x,
            y: value.y,
            width: value.width,
            height: value.height,
          },
          x: 6,
          y: TOP_BAR + 6,
          width: Math.max(390, logicalViewport.width - 12),
          height: Math.max(
            300,
            logicalViewport.height - TOP_BAR - TASK_BAR - 12,
          ),
          maximized: true,
        };
      }),
    );
  }

  function placementFor(scopeId: string, entry: Entry, index: number) {
    const transient = transientPositions[`${scopeId}:${entry.layoutKey}`];
    if (transient) return transient;
    if (scopeId === ROOT_SCOPE) {
      return (
        rootDesktopLayout.positions[entry.layoutKey] ?? defaultPlacement(index)
      );
    }
    const stored = scopeData(scopeId)?.positions[entry.layoutKey];
    if (stored) return stored;
    return defaultPlacement(index);
  }

  // 화면에 그려지는 자리. 정렬했으면 그 순서의 자리, 아니면 함께 쓰는 자리(placementFor)다.
  function boxFor(scopeId: string, entry: Entry, index: number): EntryBox {
    const arranged = arrangements.get(scopeId)?.boxes.get(entry.layoutKey);
    if (arranged) return arranged;
    const { x, y } = placementFor(scopeId, entry, index);
    return { x, y, width: ICON_WIDTH, height: ICON_HEIGHT };
  }

  function keyboardSelectableIcons(
    scopeId: string,
    entries: Entry[],
  ): DesktopSelectableIcon[] {
    return entries.map((entry, index) => ({
      layoutKey: entry.layoutKey,
      ...boxFor(scopeId, entry, index),
      order: index,
    }));
  }

  function currentKeyboardSelection(
    scopeId: string,
    icons: DesktopSelectableIcon[],
    focusLayoutKey?: string,
  ) {
    const remembered =
      keyboardSelectionRef.current?.scopeId === scopeId
        ? keyboardSelectionRef.current.state
        : null;
    return reconcileDesktopKeyboardSelection(icons, {
      selectedLayoutKeys:
        selected?.scopeId === scopeId ? selected.layoutKeys : [],
      anchorLayoutKey:
        remembered?.anchorLayoutKey ?? focusLayoutKey ?? null,
      focusLayoutKey:
        focusLayoutKey ?? remembered?.focusLayoutKey ?? null,
    });
  }

  function applyKeyboardSelection(
    scopeId: string,
    state: DesktopKeyboardSelectionState,
  ) {
    keyboardSelectionRef.current = { scopeId, state };
    setSelected(
      state.selectedLayoutKeys.length > 0
        ? { scopeId, layoutKeys: [...state.selectedLayoutKeys] }
        : null,
    );
  }

  // 우클릭하거나 끌어서 고른 것도 Shift로 이어 고를 때의 시작점이 된다.
  function selectOnly(scopeId: string, { layoutKey }: Entry) {
    applyKeyboardSelection(scopeId, {
      selectedLayoutKeys: [layoutKey],
      anchorLayoutKey: layoutKey,
      focusLayoutKey: layoutKey,
    });
  }

  function selectIconFromClick(
    scopeId: string,
    entries: Entry[],
    layoutKey: string,
    additive: boolean,
    range: boolean,
  ) {
    const icons = keyboardSelectableIcons(scopeId, entries);
    const next = range
      ? rangeDesktopSelection(
          icons,
          currentKeyboardSelection(scopeId, icons),
          layoutKey,
          additive,
        )
      : additive
      ? toggleDesktopSelectionKey(
          icons,
          currentKeyboardSelection(scopeId, icons),
          layoutKey,
        )
      : {
          selectedLayoutKeys: [layoutKey],
          anchorLayoutKey: layoutKey,
          focusLayoutKey: layoutKey,
        };
    applyKeyboardSelection(scopeId, next);
  }

  function moveSelectionWithKeyboard(
    event: Pick<
      KeyboardEvent,
      | "key"
      | "altKey"
      | "ctrlKey"
      | "metaKey"
      | "shiftKey"
      | "target"
      | "preventDefault"
      | "stopPropagation"
    >,
    scopeId: string,
    entries: Entry[],
    focusLayoutKey?: string,
  ) {
    if (
      !isDesktopArrowKey(event.key) ||
      event.altKey ||
      shouldIgnoreDesktopSelectionKeydown(event.target)
    ) {
      return false;
    }

    event.preventDefault();
    event.stopPropagation();
    const icons = keyboardSelectableIcons(scopeId, entries);
    const toggleModifier = event.ctrlKey || event.metaKey;
    const current = currentKeyboardSelection(scopeId, icons, focusLayoutKey);
    let next = moveDesktopKeyboardSelection(
      icons,
      current,
      event.key,
      {
        extend: event.shiftKey,
        additive: event.shiftKey && toggleModifier,
        preserveSelection: toggleModifier && !event.shiftKey,
      },
    );
    // 폴더 창에서는 줄 끝에서 막히지 않고 다음 줄·앞줄로 이어진다(#45).
    if (
      scopeId !== ROOT_SCOPE &&
      !event.shiftKey &&
      !toggleModifier &&
      next.focusLayoutKey &&
      next.focusLayoutKey === current.focusLayoutKey
    ) {
      const wrapped =
        nextPreviewKey(icons, next.focusLayoutKey, event.key) ??
        next.focusLayoutKey;
      next = {
        selectedLayoutKeys: [wrapped],
        anchorLayoutKey: wrapped,
        focusLayoutKey: wrapped,
      };
    }
    applyKeyboardSelection(scopeId, next);

    const nextEntry = entries.find(
      (candidate) => candidate.layoutKey === next.focusLayoutKey,
    );
    if (nextEntry) {
      syncFolderSidePreview(scopeId, nextEntry);
      window.requestAnimationFrame(() => {
        findEntryButton(scopeId, nextEntry.id)?.focus();
      });
    }
    return true;
  }

  // 아이콘에서도, 그 파일의 옆 미리보기에서도, 끌어서 고른 뒤 빈 곳에서도 같은 단축키가 먹는다.
  // 초점이 있는 아이콘이 고른 것 가운데 하나면 고른 것 전부가, 아니면 그 아이콘이 대상이다. 다만
  // Ctrl을 누른 채 선택에서 뺐거나 지나온 아이콘은 초점만 남은 자리라, 그때도 고른 것이 대상이다.
  function handleEntryShortcut(
    event: Pick<
      KeyboardEvent,
      "key" | "shiftKey" | "metaKey" | "preventDefault"
    >,
    scopeId: string,
    focused: Entry,
  ) {
    const chosen = selectedEntries(scopeId);
    const cursor =
      keyboardSelectionRef.current?.scopeId === scopeId
        ? keyboardSelectionRef.current.state
        : null;
    const passedOver =
      cursor?.focusLayoutKey === focused.layoutKey &&
      !cursor.selectedLayoutKeys.includes(focused.layoutKey);
    const targets =
      chosen.includes(focused) || passedOver ? chosen : [focused];
    const entry = targets.includes(focused) ? focused : targets.at(-1);
    if (!entry) return;
    const opener = findEntryButton(scopeId, entry.id);
    if (allowEdit && event.key === "F2") {
      event.preventDefault();
      openDialog({ kind: "rename", scopeId, entry, value: entry.name }, opener);
    }
    // 맥 자판의 delete는 Backspace로 온다 — Finder처럼 ⌘와 함께 누를 때만 받는다.
    if (
      allowEdit &&
      (event.key === "Delete" || (event.key === "Backspace" && event.metaKey))
    ) {
      event.preventDefault();
      openDialog(
        { kind: "delete", scopeId, entries: targets },
        opener,
      );
    }
    if (
      opener &&
      (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
    ) {
      event.preventDefault();
      openKeyboardMenu(opener, scopeId, entry);
    }
  }

  function moveIconSelectionWithKeyboard(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    scopeId: string,
    entries: Entry[],
    entry: Entry,
  ) {
    return moveSelectionWithKeyboard(
      event,
      scopeId,
      entries,
      entry.layoutKey,
    );
  }

  function moveRootPlaneSelectionWithKeyboard(
    event: ReactKeyboardEvent<HTMLDivElement>,
    entries: Entry[],
  ) {
    if (event.target !== event.currentTarget) return false;
    return moveSelectionWithKeyboard(event, ROOT_SCOPE, entries);
  }

  function planeDimensions(scopeId: string, entries: Entry[]) {
    const arrangement = arrangements.get(scopeId);
    if (arrangement) return arrangement;
    let width = 0;
    let height = PLANE_MIN_HEIGHT;
    entries.forEach((entry, index) => {
      const placement = placementFor(scopeId, entry, index);
      width = Math.max(width, placement.x + ICON_WIDTH + ICON_INSET_X);
      height = Math.max(height, placement.y + ICON_HEIGHT + ICON_INSET_Y);
    });
    return { width: Math.ceil(width), height: Math.ceil(height) };
  }

  function applySnapshot(
    scopeId: string,
    folderId: string,
    snapshot: LayoutSnapshot,
  ) {
    if (scopeId === ROOT_SCOPE) {
      const identityChanged = Boolean(
        rootDataRef.current.folderIdentity &&
        snapshot.folderIdentity &&
        rootDataRef.current.folderIdentity !== snapshot.folderIdentity,
      );
      invalidateLayoutSavesForIdentityChange(
        scopeId,
        rootDataRef.current.folderIdentity,
        snapshot.folderIdentity,
      );
      if (identityChanged) {
        void loadRoot(true);
        return;
      }
      setRootData((current) =>
        snapshot.folderIdentity === current.folderIdentity &&
        snapshot.revision < current.revision
          ? current
          : { ...current, ...snapshot, layoutError: null },
      );
      return;
    }
    const currentWindow = windowsRef.current.find(
      (item) => item.id === scopeId && item.path.at(-1)?.id === folderId,
    );
    const identityChanged = Boolean(
      currentWindow?.data.folderIdentity &&
      snapshot.folderIdentity &&
      currentWindow.data.folderIdentity !== snapshot.folderIdentity,
    );
    invalidateLayoutSavesForIdentityChange(
      scopeId,
      currentWindow?.data.folderIdentity ?? null,
      snapshot.folderIdentity,
    );
    if (identityChanged) {
      void loadDeskWindow(scopeId, folderId, true);
      return;
    }
    setDeskWindows((current) =>
      current.map((item) =>
        item.id === scopeId && item.path.at(-1)?.id === folderId
          ? {
              ...item,
              data:
                snapshot.folderIdentity === item.data.folderIdentity &&
                snapshot.revision < item.data.revision
                  ? item.data
                  : { ...item.data, ...snapshot, layoutError: null },
            }
          : item,
      ),
    );
  }
  applySnapshotRef.current = applySnapshot;

  function queuePlacement(
    scopeId: string,
    folderId: string,
    folderIdentity: string | null,
    generation: number,
    entry: Entry,
    placement: Placement,
    options: {
      expectedRevision?: number;
      rootCorrectionToken?: string;
      blockDrag?: boolean;
    } = {},
  ) {
    const key = `${scopeId}:${entry.layoutKey}`;
    if (
      !folderIdentity ||
      generation !== layoutSaveGeneration(scopeId) ||
      scopeFolderId(scopeId) !== folderId ||
      scopeData(scopeId)?.folderIdentity !== folderIdentity
    ) {
      setTransientPositions((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      return false;
    }
    // 저장이 끝날 때까지 옛 자리로 돌아가 보이지 않게, 놓은 자리에 바로 그린다.
    setTransientPositions((current) => ({ ...current, [key]: placement }));
    const existing = saveQueueRef.current.get(key);
    if (existing) {
      // 이미 저장이 진행 중이다 — 최신 좌표로 덮고, 끝나면 이어서 보낸다.
      existing.next = { x: placement.x, y: placement.y };
      if (!existing.inFlight) void pumpSave(key);
      return true;
    }
    saveQueueRef.current.set(key, {
      scopeId,
      folderId,
      folderIdentity,
      generation,
      entry,
      controller: null,
      next: { x: placement.x, y: placement.y },
      inFlight: false,
      baseVersion: placement.version,
      expectedRevision: options.expectedRevision,
      rootCorrectionToken: options.rootCorrectionToken,
    });
    if (options.blockDrag) savingPositionKeysRef.current.add(key);
    setSavingPositions((current) => new Set(current).add(key));
    void pumpSave(key);
    return true;
  }

  function queuePlacementBatch(
    scopeId: string,
    folderId: string,
    folderIdentity: string | null,
    generation: number,
    placements: Array<{ entry: Entry; placement: Placement }>,
    options: {
      expectedRevision?: number;
      rootCorrectionToken?: string;
      blockDrag?: boolean;
    } = {},
  ) {
    if (placements.length === 1) {
      const only = placements[0];
      return queuePlacement(
        scopeId,
        folderId,
        folderIdentity,
        generation,
        only.entry,
        only.placement,
        options,
      );
    }
    const keys = placements.map(
      ({ entry }) => `${scopeId}:${entry.layoutKey}`,
    );
    if (
      !folderIdentity ||
      generation !== layoutSaveGeneration(scopeId) ||
      scopeFolderId(scopeId) !== folderId ||
      scopeData(scopeId)?.folderIdentity !== folderIdentity ||
      keys.some((key) => saveQueueRef.current.has(key))
    ) {
      setTransientPositions((current) => {
        const next = { ...current };
        keys.forEach((key) => delete next[key]);
        return next;
      });
      return false;
    }

    const controller = new AbortController();
    const nodes = placements.map(({ entry, placement }, index) => {
      const node: LayoutSaveNode = {
        scopeId,
        folderId,
        folderIdentity,
        generation,
        entry,
        controller,
        next: null,
        inFlight: true,
        baseVersion: placement.version,
        expectedRevision: options.expectedRevision,
        rootCorrectionToken: options.rootCorrectionToken,
      };
      const key = keys[index];
      saveQueueRef.current.set(key, node);
      savingPositionKeysRef.current.add(key);
      return { key, node, placement };
    });
    setSavingPositions((current) => {
      const next = new Set(current);
      keys.forEach((key) => next.add(key));
      return next;
    });
    setTransientPositions((current) => {
      const next = { ...current };
      nodes.forEach(({ key, placement }) => {
        next[key] = placement;
      });
      return next;
    });
    void pumpBatchSave(nodes);
    return true;
  }

  // 바탕화면은 정해진 칸 안에서, 폴더 창은 끝없는 격자에 맞춘다.
  function gridCells(scopeId: string) {
    return scopeId === ROOT_SCOPE
      ? rootDesktopGrid(rootDesktopBounds)
      : undefined;
  }

  // 지금 이 폴더를 보여 주는 곳들.
  function scopesShowing(folderId: string): string[] {
    return [
      ...(folderId === ROOT_ID ? [ROOT_SCOPE] : []),
      ...windowsRef.current
        .filter((item) => item.path.at(-1)?.id === folderId)
        .map((item) => item.id),
    ];
  }

  // 끌어 옮긴 것을 아직 저장하고 있는가.
  function iconSavePending(folderId: string): boolean {
    return [...saveQueueRef.current.values()].some(
      (node) => node.folderId === folderId,
    );
  }

  // 함께 쓰는 자리를 한꺼번에 저장한다(#56). 저장을 기다리지 않고 shown 자리에 먼저 그린다. 창에
  // 묶인 저장 줄(saveQueue)을 쓰지 않아, 창을 닫거나 다른 폴더로 가도 도중에 끊기지 않는다.
  // 저장하지 못했으면 까닭을 알린다. unknown은 답을 못 받아 저장됐는지 모르는 것이다.
  async function saveSharedMoves(
    { folderId, folderIdentity }: SharedFolder,
    shown: readonly SharedMove[],
    movesToSave: () => Promise<readonly SharedMove[]>,
  ): Promise<"saved" | "rejected" | "unknown"> {
    const drawn = Object.fromEntries(
      scopesShowing(folderId).flatMap((scopeId) =>
        shown.map(({ layoutKey, x, y, version }) => [
          `${scopeId}:${layoutKey}`,
          { x, y, version },
        ]),
      ),
    );
    const keys = Object.keys(drawn);
    sharedSavesRef.current.add(folderId);
    keys.forEach((key) => savingPositionKeysRef.current.add(key));
    setSavingPositions((current) => new Set([...current, ...keys]));
    setTransientPositions((current) => ({ ...current, ...drawn }));
    let sent = false;
    try {
      const moves = await movesToSave();
      if (moves.length > 0) {
        sent = true;
        const snapshot = await apiJson<LayoutSnapshot>(
          apiPath("/api/desktop/layout"),
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              folderId,
              folderIdentity,
              updates: moves.map(({ entryId, version, x, y }) => ({
                entryId,
                expectedVersion: version,
                x,
                y,
              })),
            }),
          },
        );
        for (const scopeId of scopesShowing(folderId)) {
          applySnapshotRef.current(scopeId, folderId, snapshot);
        }
      }
      return "saved";
    } catch (error) {
      const status = (error as Error & { status?: number }).status ?? 0;
      // 한 묶음은 모두 저장되거나 하나도 저장되지 않는다.
      setNotice(
        status === 409 || status === 404
          ? t("그사이 다른 사람이 바꿔서 저장하지 않았습니다. 다시 해 주세요")
          : errorMessage(error, t("아이콘 위치를 저장하지 못했습니다")),
      );
      if (sent) void refreshFolderInstances(folderId);
      return sent && !(status >= 400 && status < 500) ? "unknown" : "rejected";
    } finally {
      sharedSavesRef.current.delete(folderId);
      keys.forEach((key) => savingPositionKeysRef.current.delete(key));
      setSavingPositions(
        (current) => new Set([...current].filter((key) => !(key in drawn))),
      );
      setTransientPositions((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([key]) => !(key in drawn)),
        ),
      );
    }
  }

  async function moveForEveryone(
    scopeId: string,
    spots: ReadonlyMap<string, Spot>,
    notice: string,
  ): Promise<boolean> {
    const data = scopeData(scopeId);
    const folderId = scopeFolderId(scopeId);
    if (!data?.folderIdentity) {
      setNotice(t("공유 배치를 불러오지 못했습니다"));
      return false;
    }
    if (sharedSavesRef.current.has(folderId) || iconSavePending(folderId)) {
      setNotice(t("앞서 옮긴 자리를 저장하는 중입니다. 잠시 뒤 다시 해 주세요"));
      return false;
    }
    const moves = movesTo(data.entries, data.positions, spots);
    if (moves.length === 0) {
      setNotice(t("이미 그렇게 놓여 있습니다"));
      return true;
    }
    if (moves.length > MAX_LAYOUT_UPDATES) {
      setNotice(t("아이콘이 너무 많아 한꺼번에 놓을 수 없습니다"));
      return false;
    }
    const folder = { folderId, folderIdentity: data.folderIdentity };
    const result = await saveSharedMoves(folder, moves, async () => moves);
    if (result === "rejected") return false;
    // 답을 못 받았어도 저장됐을 수 있어 되돌릴 길을 남긴다(undoableIn).
    setLayoutUndos((current) =>
      [{ ...folder, notice, moves: undoOf(moves) }, ...current].slice(
        0,
        REMEMBERED_UNDOS,
      ),
    );
    if (result === "unknown") return false;
    setNotice(notice, UNDO_NOTICE_MS);
    return true;
  }

  function alignIcons(fromScopeId: string) {
    closeViewMenu();
    // 루트 폴더는 창으로 열었어도 바탕화면의 자리다. 이 화면 밖에 놓인 것은 바탕화면만 안다.
    const scopeId =
      scopeFolderId(fromScopeId) === ROOT_ID ? ROOT_SCOPE : fromScopeId;
    const data = scopeData(scopeId);
    const cells = gridCells(scopeId);
    if (!data) return;
    if (cells && data.entries.length > cells.length) {
      setNotice(t("아이콘이 너무 많아 한꺼번에 놓을 수 없습니다"));
      return;
    }
    const aligned: Array<{ layoutKey: string; spot: Spot }> = [];
    const fixed: Spot[] = [];
    data.entries.forEach((entry, index) => {
      const stored = data.positions[entry.layoutKey];
      if (!stored) return;
      // 이 화면이 좁아 잠시 안쪽에 그린 아이콘은 원래 자리에 두고, 그 위에 다른 것을 놓지 않는다.
      const { x, y } = placementFor(scopeId, entry, index);
      if (stored.x === x && stored.y === y) {
        aligned.push({ layoutKey: entry.layoutKey, spot: stored });
      } else {
        fixed.push(stored);
      }
    });
    const spots = snapToGrid(
      aligned.map(({ spot }) => spot),
      { fixed, cells },
    );
    void moveForEveryone(
      scopeId,
      new Map(aligned.map(({ layoutKey }, index) => [layoutKey, spots[index]])),
      t("줄을 맞췄습니다. 모두에게 이렇게 보입니다"),
    );
  }

  async function shareOrder(scopeId: string) {
    closeViewMenu();
    const data = scopeData(scopeId);
    const folderId = scopeFolderId(scopeId);
    const view = viewOf(scopeId);
    if (!data || !view.icons) return;
    const entries = sortedBy(data.entries, view.icons);
    let spots = entries.map((_, index): Spot => gridSpot(index));
    if (folderId === ROOT_ID) {
      // 가장 작은 화면에도 있는 칸에 놓아야 누가 봐도 같은 순서다.
      const everywhere = rootDesktopGrid(ROOT_DESKTOP_BASE_BOUNDS);
      const cells =
        entries.length <= everywhere.length
          ? everywhere
          : rootDesktopGrid(rootDesktopBounds);
      if (entries.length > cells.length) {
        setNotice(t("아이콘이 너무 많아 한꺼번에 놓을 수 없습니다"));
        return;
      }
      spots = cells.slice(0, entries.length);
    }
    const moved = await moveForEveryone(
      scopeId,
      new Map(entries.map((entry, index) => [entry.layoutKey, spots[index]])),
      t("이 순서로 놓았습니다. 모두에게 이렇게 보입니다"),
    );
    // 저장된 뒤에야 정렬을 푼다. 그사이 다른 폴더로 가거나 다시 정렬했으면 건드리지 않는다.
    const viewNow =
      scopeId === ROOT_SCOPE
        ? desktopViewRef.current
        : windowsRef.current.find((item) => item.id === scopeId)?.view;
    if (moved && liveFolderId(scopeId) === folderId && viewNow === view) {
      storeView(scopeId, { ...view, icons: null });
    }
  }

  async function undoLayout(undo: LayoutUndo) {
    closeViewMenu();
    const { folderId, moves } = undo;
    if (sharedSavesRef.current.has(folderId)) return;
    // 화면에서 이미 다시 옮긴 것은 그 자리에 두고, 나머지만 먼저 되돌려 그린다.
    const scopeIds = scopesShowing(folderId);
    const data = scopeIds[0] && scopeData(scopeIds[0]);
    const shown = data
      ? unchangedSince(moves, data.entries, data.positions).filter(
          ({ layoutKey }) =>
            !scopeIds.some((scopeId) =>
              saveQueueRef.current.has(`${scopeId}:${layoutKey}`),
            ),
        )
      : [];
    let undone = 0;
    const result = await saveSharedMoves(undo, shown, async () => {
      // 방금 끌어 옮긴 것이 저장된 뒤에 읽는다. 함께 보내면 버전이 어긋나 통째로 거부된다.
      while (iconSavePending(folderId)) {
        await new Promise((resolve) => window.setTimeout(resolve, 100));
      }
      const now = await fetchFolder(folderId, new AbortController().signal);
      if (now.layoutError) throw new Error(now.layoutError);
      const unchanged = unchangedSince(moves, now.entries, now.positions);
      undone = unchanged.length;
      return unchanged;
    });
    // 저장하지 못했으면 기록을 남겨 두어 다시 누를 수 있게 한다.
    if (result !== "saved") return;
    setLayoutUndos((current) => current.filter((value) => value !== undo));
    setNotice(
      undone > 0
        ? t("앞의 자리로 되돌렸습니다")
        : t("되돌릴 것이 없습니다"),
    );
  }

  function selectSnapDrops(snap: boolean) {
    setSnapDrops(snap);
    closeViewMenu();
    try {
      window.localStorage.setItem(SNAP_TO_GRID_STORAGE_KEY, String(snap));
    } catch {
      // 저장이 막혀도 현재 탭에서는 선택을 유지한다.
    }
  }

  // 함께 쓰는 자리를 바꿀 수 있는 사람에게, 아이콘으로 볼 때만 준다.
  function sharedLayoutActions(scopeId: string): SharedLayoutActions | null {
    if (!allowUpload || viewOf(scopeId).details) return null;
    const data = scopeData(scopeId);
    const undo =
      data &&
      undoableIn(
        layoutUndos,
        scopeFolderId(scopeId),
        data.entries,
        data.positions,
      );
    return {
      snap: snapDrops,
      onSnap: selectSnapDrops,
      onAlign: () => alignIcons(scopeId),
      onShareOrder: () => void shareOrder(scopeId),
      onUndo: undo ? () => void undoLayout(undo) : null,
    };
  }

  queueRootDesktopCorrectionsRef.current = (
    corrections,
    expectedRevision,
    correctionToken,
  ) => {
    const entriesByLayoutKey = new Map(
      rootData.entries.map((entry) => [entry.layoutKey, entry]),
    );
    const placements = corrections.flatMap((correction) => {
      const entry = entriesByLayoutKey.get(correction.layoutKey);
      const key = `${ROOT_SCOPE}:${correction.layoutKey}`;
      if (
        !entry ||
        saveQueueRef.current.has(key) ||
        movingEntryIdsRef.current.has(entry.id)
      ) {
        return [];
      }
      return [{ entry, placement: correction.placement }];
    });
    if (placements.length === 0) return false;
    return queuePlacementBatch(
      ROOT_SCOPE,
      ROOT_ID,
      rootData.folderIdentity,
      layoutSaveGeneration(ROOT_SCOPE),
      placements,
      {
        expectedRevision,
        rootCorrectionToken: correctionToken,
        blockDrag: true,
      },
    );
  };

  async function pumpBatchSave(
    nodes: Array<{
      key: string;
      node: LayoutSaveNode;
      placement: Placement;
    }>,
  ) {
    const first = nodes[0];
    if (!first) return;
    try {
      for (
        let offset = 0;
        offset < nodes.length;
        offset += MAX_LAYOUT_UPDATES
      ) {
        const chunk = nodes.slice(offset, offset + MAX_LAYOUT_UPDATES);
        const snapshot = await apiJson<LayoutSnapshot>(apiPath("/api/desktop/layout"), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          signal: first.node.controller?.signal,
          body: JSON.stringify({
            folderId: first.node.folderId,
            folderIdentity: first.node.folderIdentity,
            expectedRevision: first.node.expectedRevision,
            updates: chunk.map(({ node, placement }) => ({
              entryId: node.entry.id,
              expectedVersion: node.baseVersion,
              x: placement.x,
              y: placement.y,
            })),
          }),
        });
        if (!chunk.every(({ key, node }) => isActiveSave(key, node))) return;
        if (
          snapshot.folderIdentity !== first.node.folderIdentity ||
          scopeFolderId(first.node.scopeId) !== first.node.folderId ||
          scopeData(first.node.scopeId)?.folderIdentity !==
            first.node.folderIdentity
        ) {
          cancelLayoutSaves(first.node.scopeId);
          return;
        }
        applySnapshot(first.node.scopeId, first.node.folderId, snapshot);
        chunk.forEach(({ key, node }) => finishSave(key, node));
      }
    } catch (error) {
      const activeNodes = nodes.filter(({ key, node }) =>
        isActiveSave(key, node),
      );
      if (activeNodes.length === 0 || isAbortError(error)) return;
      activeNodes.forEach(({ key, node }) => finishSave(key, node));
      if ((error as Error & { status?: number }).status === 409) {
        setNotice(t("다른 사람이 먼저 옮긴 위치를 반영했습니다"));
        if (scopeFolderId(first.node.scopeId) === first.node.folderId) {
          if (first.node.scopeId === ROOT_SCOPE) await loadRoot(true);
          else {
            await loadDeskWindow(
              first.node.scopeId,
              first.node.folderId,
              true,
            );
          }
        }
        deferRootDesktopCorrectionRetry(first.node);
      } else {
        setNotice(errorMessage(error, t("아이콘 위치를 저장하지 못했습니다")));
        deferRootDesktopCorrectionRetry(first.node);
      }
    }
  }

  function isActiveSave(key: string, node: LayoutSaveNode) {
    return (
      saveQueueRef.current.get(key) === node &&
      layoutSaveGeneration(node.scopeId) === node.generation
    );
  }

  function deferRootDesktopCorrectionRetry(node: LayoutSaveNode) {
    const token = node.rootCorrectionToken;
    if (!token || rootDesktopCorrectionAttemptRef.current !== token) return;
    if (rootDesktopCorrectionRetryRef.current.token !== token) {
      resetRootDesktopCorrectionRetry(token);
    }
    const retry = rootDesktopCorrectionRetryRef.current;
    if (retry.retried || retry.timer !== null) return;
    retry.timer = window.setTimeout(() => {
      const current = rootDesktopCorrectionRetryRef.current;
      if (current.token !== token) return;
      current.timer = null;
      current.retried = true;
      if (rootDesktopCorrectionAttemptRef.current !== token) return;
      rootDesktopCorrectionAttemptRef.current = "";
      setRootDesktopCorrectionRetryTick((value) => value + 1);
    }, ROOT_DESKTOP_CORRECTION_RETRY_MS);
  }

  function finishSave(key: string, node: LayoutSaveNode) {
    if (saveQueueRef.current.get(key) !== node) return;
    saveQueueRef.current.delete(key);
    savingPositionKeysRef.current.delete(key);
    setSavingPositions((current) => {
      const next = new Set(current);
      next.delete(key);
      return next;
    });
    if (!draggingKeysRef.current.has(key)) {
      setTransientPositions((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  }

  async function pumpSave(key: string) {
    const node = saveQueueRef.current.get(key);
    if (!node || node.inFlight || !node.next) return;
    const coords = node.next;
    node.next = null;
    node.inFlight = true;
    const controller = new AbortController();
    node.controller = controller;
    try {
      const snapshot = await apiJson<LayoutSnapshot>(apiPath("/api/desktop/layout"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          folderId: node.folderId,
          folderIdentity: node.folderIdentity,
          expectedRevision: node.expectedRevision,
          updates: [
            {
              entryId: node.entry.id,
              expectedVersion: node.baseVersion,
              x: coords.x,
              y: coords.y,
            },
          ],
        }),
      });
      if (!isActiveSave(key, node)) return;
      node.inFlight = false;
      node.controller = null;
      if (
        snapshot.folderIdentity !== node.folderIdentity ||
        scopeFolderId(node.scopeId) !== node.folderId ||
        scopeData(node.scopeId)?.folderIdentity !== node.folderIdentity
      ) {
        cancelLayoutSaves(node.scopeId);
        return;
      }
      node.baseVersion =
        snapshot.positions[node.entry.layoutKey]?.version ??
        node.baseVersion + 1;
      applySnapshot(node.scopeId, node.folderId, snapshot);
      if (node.next) {
        void pumpSave(key);
        return;
      }
      finishSave(key, node);
    } catch (error) {
      if (!isActiveSave(key, node) || isAbortError(error)) return;
      node.inFlight = false;
      node.controller = null;
      finishSave(key, node);
      if ((error as Error & { status?: number }).status === 409) {
        setNotice(t("다른 사람이 먼저 옮긴 위치를 반영했습니다"));
        if (scopeFolderId(node.scopeId) === node.folderId) {
          if (node.scopeId === ROOT_SCOPE) await loadRoot(true);
          else await loadDeskWindow(node.scopeId, node.folderId, true);
        }
        deferRootDesktopCorrectionRetry(node);
      } else {
        setNotice(errorMessage(error, t("아이콘 위치를 저장하지 못했습니다")));
        deferRootDesktopCorrectionRetry(node);
      }
    }
  }

  // 포인터 아래의 이동 대상(폴더 아이콘, 다른 창의 캔버스, 휴지통)을 찾는다.
  // 끌리는 아이콘은 pointer-events: none이라 히트테스트에 걸리지 않는다.
  function findMoveTarget(
    clientX: number,
    clientY: number,
    sourceScopeId: string,
    sourceFolderId: string,
    entries: Entry[],
  ): InternalDropTarget | null {
    const element = document.elementFromPoint(clientX, clientY);
    if (!element) return null;
    if (element.closest("[data-drop-trash]")) {
      return { kind: "trash", highlightKey: "trash" };
    }
    const icon = element.closest<HTMLElement>("[data-drop-folder]");
    if (icon?.dataset.dropFolder && icon.dataset.dropScope) {
      const folderId = icon.dataset.dropFolder;
      if (!entries.some((entry) => entry.id === folderId)) {
        return {
          kind: "folder",
          folderId,
          highlightKey: `icon:${icon.dataset.dropScope}:${folderId}`,
        };
      }
      return null;
    }
    const canvas = element.closest<HTMLElement>("[data-canvas-scope]");
    const canvasScope = canvas?.dataset.canvasScope;
    const canvasFolder = canvas?.dataset.canvasFolder;
    if (
      canvasScope &&
      canvasFolder &&
      canvasScope !== sourceScopeId &&
      canvasFolder !== sourceFolderId &&
      !entries.some((entry) => entry.id === canvasFolder)
    ) {
      return {
        kind: "folder",
        folderId: canvasFolder,
        highlightKey: `canvas:${canvasScope}`,
      };
    }
    return null;
  }

  // 활동 기록용 위치 이름 — 확실히 알 때만 채우고, 모르면 생략된다.
  // 루트, 열린 창의 경로 조각, 화면에 로드된 목록 순으로 찾는다.
  function locationNameForActivity(folderId: string): string | null {
    if (folderId === ROOT_ID) return "바탕화면";
    for (const item of windowsRef.current) {
      const crumb = item.path.find((part) => part.id === folderId);
      if (crumb?.name) return crumb.name;
      const hit = item.data.entries.find(
        (candidate) => candidate.id === folderId,
      );
      if (hit?.name) return hit.name;
    }
    const rootHit = rootData.entries.find(
      (candidate) => candidate.id === folderId,
    );
    return rootHit?.name ?? null;
  }

  async function moveEntry(
    sourceScopeId: string,
    entry: Entry,
    targetFolderId: string,
    announce = true,
  ) {
    if (!allowEdit) return false;
    if (
      entry.isFolder &&
      !confirmPreviewLifecycleChange(entry)
    ) {
      return false;
    }
    const transientKey = `${sourceScopeId}:${entry.layoutKey}`;
    if (!entry.version) {
      setTransientPositions((current) => {
        const next = { ...current };
        delete next[transientKey];
        return next;
      });
      if (announce) {
        setNotice(t("항목 정보가 오래되어 옮기지 못했습니다 — 잠시 후 다시 시도해 주세요"));
      }
      await refreshScope(sourceScopeId, true);
      return false;
    }
    if (movingEntryIdsRef.current.has(entry.id)) return false;
    const sourceFolderId = scopeFolderId(sourceScopeId);
    const affectedFolderIds = [...new Set([sourceFolderId, targetFolderId])];
    const releaseFolders = holdFolders(affectedFolderIds);
    movingEntryIdsRef.current.add(entry.id);
    setSelected((current) =>
      removeSelectedLayoutKeys(current, sourceScopeId, [entry.layoutKey]),
    );
    setContextMenu(null);
    setTransientPositions((current) => {
      const next = { ...current };
      delete next[transientKey];
      return next;
    });
    removeFolderEntry(sourceFolderId, entry.id);
    upsertFolderEntry(targetFolderId, entry);
    try {
      const body = await apiJson<{ entry: Entry }>(apiPath("/api/drive/move"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: entry.id,
          targetFolderId,
          expectedVersion: entry.version,
          // 활동 기록의 "어디서 → 어디로" 표시용 (표시 전용, 없으면 생략)
          fromName: locationNameForActivity(scopeFolderId(sourceScopeId)),
          toName: locationNameForActivity(targetFolderId),
        }),
      });
      cancelFolderListRequests(sourceFolderId);
      cancelFolderListRequests(targetFolderId);
      if (entry.isFolder) {
        closeWindowsContainingFolder(entry.id);
      } else if (body.entry.id !== entry.id) {
        updatePreviewAfterRename(entry.id, body.entry);
        if (previewOpenerRef.current?.entryId === entry.id) {
          previewOpenerRef.current = null;
        }
      }
      removeFolderEntry(sourceFolderId, entry.id);
      movingEntryIdsRef.current.delete(entry.id);
      updateFolderEntries(targetFolderId, (entries) =>
        sortedEntries(confirmedMoveEntries(entries, entry.id, body.entry)),
      );
      const foldersToRefresh = releaseFolders();
      if (announce) {
        setNotice(t("‘{name}’ 항목을 옮겼습니다", { name: entry.name }));
      }
      if (foldersToRefresh.length > 0) {
        void refreshFolders(foldersToRefresh);
      }
      return true;
    } catch (error) {
      const failureKind = classifyMoveFailure(error);
      if (failureKind === "definitive") {
        movingEntryIdsRef.current.delete(entry.id);
        removeFolderEntry(targetFolderId, entry.id);
        upsertFolderEntry(sourceFolderId, entry);
      } else {
        if (entry.isFolder) {
          closeWindowsContainingFolder(entry.id);
        } else {
          discardPreviewForEntry(entry.id);
        }
        if (announce) {
          setNotice(
            t("‘{name}’ 항목의 실제 위치를 확인하고 있습니다", {
              name: entry.name,
            }),
          );
        }
      }
      affectedFolderIds.forEach((folderId) =>
        foldersNeedingRefreshRef.current.add(folderId),
      );
      const foldersToRefresh = releaseFolders();
      if (failureKind === "definitive") {
        if (announce) setNotice(errorMessage(error, t("옮기지 못했습니다")));
        await refreshFolders(foldersToRefresh);
        return false;
      }
      // 묶음으로 옮기는 중이면 폴더를 묶음이 잡고 있다. 여기서 풀리기를 기다리면 서로를
      // 기다리며 멈춘다 — 실제 위치는 묶음이 다 끝난 뒤 한꺼번에 다시 읽는다.
      if (!announce) {
        movingEntryIdsRef.current.delete(entry.id);
        return false;
      }

      let refreshed = false;
      try {
        while (true) {
          await waitForFoldersIdle(affectedFolderIds);
          const startedVersions = folderMutationSnapshot(affectedFolderIds);
          refreshed = await refreshFolders(affectedFolderIds);
          if (
            refreshed ||
            !shouldRetryFolderReconciliation(
              affectedFolderIds,
              pendingFolderMutationsRef.current,
              startedVersions,
              folderMutationVersionsRef.current,
            )
          ) {
            break;
          }
        }
      } finally {
        movingEntryIdsRef.current.delete(entry.id);
      }
      if (announce) {
        setNotice(
          refreshed
            ? t("‘{name}’ 항목의 원본과 대상 폴더를 다시 불러왔습니다", {
                name: entry.name,
              })
            : t("‘{name}’ 항목의 이동 결과를 확인하지 못했습니다 — 새로고침해 주세요", {
                name: entry.name,
              }),
        );
      }
      return false;
    }
  }

  async function trashDraggedEntry(
    sourceScopeId: string,
    entry: Entry,
    announce = true,
  ) {
    if (!allowEdit) return false;
    if (
      !confirmPreviewLifecycleChange(entry)
    ) {
      return false;
    }
    if (movingEntryIdsRef.current.has(entry.id)) return false;
    const sourceFolderId = scopeFolderId(sourceScopeId);
    const transientKey = `${sourceScopeId}:${entry.layoutKey}`;
    const releaseFolder = holdFolders([sourceFolderId]);
    movingEntryIdsRef.current.add(entry.id);
    setSelected((current) =>
      removeSelectedLayoutKeys(current, sourceScopeId, [entry.layoutKey]),
    );
    setContextMenu(null);
    setTransientPositions((current) => {
      const next = { ...current };
      delete next[transientKey];
      return next;
    });
    removeFolderEntry(sourceFolderId, entry.id);

    let succeeded = false;
    try {
      await apiJson(apiPath("/api/drive/delete"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: entry.id }),
      });
      if (entry.isFolder) {
        closeWindowsContainingFolder(entry.id);
      } else {
        discardPreviewForEntry(entry.id);
      }
      succeeded = true;
      if (announce) {
        setNotice(t("‘{name}’을 휴지통에 넣었습니다", { name: entry.name }));
      }
      if (trashWindow && announce) {
        setTrashWindow((current) =>
          current ? { ...current, loading: true } : current,
        );
        void loadTrash();
      }
    } catch (error) {
      if (classifyMoveFailure(error) === "definitive") {
        upsertFolderEntry(sourceFolderId, entry);
      } else if (entry.isFolder) {
        closeWindowsContainingFolder(entry.id);
      } else {
        discardPreviewForEntry(entry.id);
      }
      if (announce) {
        setNotice(errorMessage(error, t("휴지통에 넣지 못했습니다")));
      }
      foldersNeedingRefreshRef.current.add(sourceFolderId);
    } finally {
      movingEntryIdsRef.current.delete(entry.id);
      foldersNeedingRefreshRef.current.add(sourceFolderId);
      // 지우는 사이 창이 다른 폴더로 갔을 수 있다. 창이 아니라 그 폴더를 다시 읽는다.
      if (releaseFolder().length > 0) await refreshFolders([sourceFolderId]);
    }
    return succeeded;
  }

  // 묶음이 끝날 때까지 폴더를 잡아 둔다. 나눠 보내는 사이에 목록이 갱신되면 아직 차례가
  // 오지 않은 항목이 되살아나 보인다. 성공한 수를 돌려준다.
  async function runFolderBatch(
    folderIds: string[],
    entries: Entry[],
    task: (entry: Entry) => Promise<boolean>,
  ) {
    const releaseFolders = holdFolders(folderIds);
    try {
      return (await runLimited(entries, task)).filter(Boolean).length;
    } finally {
      releaseFolders();
    }
  }

  // 고른 것은 차례를 기다리지 않고 바로 자리에서 치운다.
  function clearFromFolder(scopeId: string, entries: Entry[]) {
    const ids = new Set(entries.map((entry) => entry.id));
    updateFolderEntries(scopeFolderId(scopeId), (current) =>
      current.filter((entry) => !ids.has(entry.id)),
    );
    setSelected(null);
    setContextMenu(null);
  }

  async function moveDraggedEntries(
    sourceScopeId: string,
    entries: Entry[],
    targetFolderId: string,
  ) {
    const sourceFolderId = scopeFolderId(sourceScopeId);
    const folderIds = [...new Set([sourceFolderId, targetFolderId])];
    clearFromFolder(sourceScopeId, entries);
    const succeeded = await runFolderBatch(folderIds, entries, (entry) =>
      moveEntry(sourceScopeId, entry, targetFolderId, false),
    );
    await waitForFoldersIdle(folderIds);
    const refreshed = await refreshFolders(folderIds);
    if (refreshed) {
      folderIds.forEach((folderId) =>
        foldersNeedingRefreshRef.current.delete(folderId),
      );
    }
    setNotice(
      batchMutationNotice("move", entries.length, succeeded, refreshed, t),
    );
  }

  async function trashDraggedEntries(sourceScopeId: string, entries: Entry[]) {
    const sourceFolderId = scopeFolderId(sourceScopeId);
    clearFromFolder(sourceScopeId, entries);
    const succeeded = await runFolderBatch([sourceFolderId], entries, (entry) =>
      trashDraggedEntry(sourceScopeId, entry, false),
    );
    await waitForFoldersIdle([sourceFolderId]);
    const refreshed = await refreshFolders([sourceFolderId]);
    if (refreshed) foldersNeedingRefreshRef.current.delete(sourceFolderId);
    setNotice(
      batchMutationNotice("trash", entries.length, succeeded, refreshed, t),
    );
    if (trashWindow) {
      setTrashWindow((current) =>
        current ? { ...current, loading: true } : current,
      );
      void loadTrash();
    }
  }

  async function loadTrash() {
    try {
      const body = await apiJson<{ entries: TrashEntry[] }>(
        apiPath("/api/drive/trash"),
        { method: "GET" },
      );
      setTrashWindow((current) =>
        current
          ? {
              ...current,
              entries: body.entries,
              loading: false,
              error: null,
            }
          : current,
      );
    } catch (error) {
      setTrashWindow((current) =>
        current
          ? {
              ...current,
              loading: false,
              error: errorMessage(error, t("휴지통을 불러오지 못했습니다")),
            }
          : current,
      );
    }
  }

  function openTrash() {
    setContextMenu(null);
    const z = ++zRef.current;
    const { width, height } = sizeToOpen("trash");
    setTrashWindow((current) => {
      if (current) return { ...current, z, minimized: false };
      return {
        x: clamp(
          (logicalViewport.width - width) / 2 + 60,
          8,
          Math.max(8, logicalViewport.width - width - 8),
        ),
        y: clamp(
          TOP_BAR + 52,
          TOP_BAR + 6,
          Math.max(
            TOP_BAR + 6,
            logicalViewport.height - TASK_BAR - height - 6,
          ),
        ),
        z,
        minimized: false,
        maximized: false,
        entries: [],
        loading: true,
        error: null,
        busyId: null,
        confirmId: null,
      };
    });
    void loadTrash();
  }

  function focusTrashWindow() {
    const z = ++zRef.current;
    setTrashWindow((current) =>
      current ? { ...current, z, minimized: false } : current,
    );
  }

  function focusPreviewWindow() {
    const z = ++zRef.current;
    setPreviewWindow((current) =>
      current ? { ...current, z, minimized: false } : current,
    );
  }

  function focusFolderNoteWindow() {
    const z = ++zRef.current;
    setFolderNoteWindow((current) =>
      current ? { ...current, z, minimized: false } : current,
    );
  }

  async function refreshEverything() {
    const jobs: Promise<boolean>[] = [loadRoot(true)];
    for (const item of windowsRef.current) {
      const folderId = item.path.at(-1)?.id;
      if (folderId && !item.minimized) {
        jobs.push(loadDeskWindow(item.id, folderId, true));
      }
    }
    await Promise.all(jobs);
  }

  // 상단 바 새로고침(#33). 폴링 주기(목록 30초·채팅 최대 60초·접속자 30초)를
  // 기다리지 않고 한 번에 다 읽는다. 하나가 실패해도 나머지는 끝까지 간다 —
  // 각 함수가 자기 오류를 화면에 알리므로 여기서는 삼킨다.
  async function refreshAll() {
    if (refreshing) return;
    setRefreshing(true);
    // 채팅·최근 파일은 tick으로 먼저 깨운다 — 목록 갱신이 끝나길 기다리면 그만큼
    // 늦어진다. 접속자는 POST 하나로 수·명단이 같이 온다(readPresence와 같은 스냅숏).
    setRefreshTick((current) => current + 1);
    try {
      await Promise.allSettled([
        refreshEverything(),
        refreshFolderBadgesRef.current(),
        refreshPresence(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  async function trashAction(
    action: "restore" | "purge" | "empty",
    target?: TrashEntry,
  ) {
    if (!allowEdit) return;
    const busyId = target?.id ?? "__empty__";
    setTrashWindow((current) =>
      current ? { ...current, busyId, confirmId: null } : current,
    );
    try {
      const result = await apiJson<{ warning?: string | null }>(
        apiPath("/api/drive/trash"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            id: target?.id,
            version: target?.version,
            targets: target
              ? undefined
              : (trashWindow?.entries ?? []).map(({ id, version }) => ({
                  id,
                  version,
                })),
          }),
        },
      );
      // 다시 읽기를 기다리지 않고 바로 뺀다.
      if (target) {
        setTrashWindow((current) =>
          current
            ? {
                ...current,
                entries: current.entries.filter(
                  (entry) => entry.id !== target.id,
                ),
              }
            : current,
        );
      }
      setNotice(
        result.warning ??
          (action === "restore"
            ? t("복원했습니다")
            : action === "purge"
              ? t("완전히 삭제했습니다")
              : t("휴지통을 비웠습니다")),
      );
      if (action === "restore") await refreshEverything();
    } catch (error) {
      setNotice(errorMessage(error, t("휴지통 작업에 실패했습니다")));
    } finally {
      setTrashWindow((current) =>
        current ? { ...current, busyId: null, loading: true } : current,
      );
      await loadTrash();
    }
  }


  function startSelectionRectangle(
    event: ReactPointerEvent<HTMLDivElement>,
    scopeId: string,
    entries: Entry[],
  ) {
    if (
      event.button !== 0 ||
      event.pointerType !== "mouse" ||
      (event.target as HTMLElement).closest("[data-desktop-entry]")
    ) {
      return;
    }
    const plane = event.currentTarget;
    // 끌어 고른 뒤 누른 키가 전에 누른 아이콘이 아니라 고른 것에 먹게 한다.
    plane.focus({ preventScroll: true });
    const bounds = plane.getBoundingClientRect();
    const pointerId = event.pointerId;
    const startX = (event.clientX - bounds.left) / uiScale;
    const startY = (event.clientY - bounds.top) / uiScale;
    const additive = event.ctrlKey || event.metaKey;
    const initialSelection = selected;
    const candidates = keyboardSelectableIcons(scopeId, entries);
    let moved = false;

    event.preventDefault();
    setContextMenu(null);
    keyboardSelectionRef.current = null;
    if (!additive) setSelected(null);

    const onMove = (next: PointerEvent) => {
      if (!isDragPointer(pointerId, next.pointerId)) return;
      const currentX = (next.clientX - bounds.left) / uiScale;
      const currentY = (next.clientY - bounds.top) / uiScale;
      if (!moved && Math.hypot(currentX - startX, currentY - startY) < 3) {
        return;
      }
      if (!moved) {
        moved = true;
        suppressedCanvasClickRef.current.add(scopeId);
      }
      const rectangle = {
        x: Math.min(startX, currentX),
        y: Math.min(startY, currentY),
        width: Math.abs(currentX - startX),
        height: Math.abs(currentY - startY),
      };
      setSelectionRectangle({ scopeId, ...rectangle });
      setSelected(
        selectLayoutsInRectangle(
          initialSelection,
          scopeId,
          candidates,
          rectangle,
          additive,
        ),
      );
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onCancel);
      setSelectionRectangle(null);
    };
    const onEnd = (next: PointerEvent) => {
      if (!isDragPointer(pointerId, next.pointerId)) return;
      cleanup();
      if (moved) {
        window.setTimeout(
          () => suppressedCanvasClickRef.current.delete(scopeId),
          0,
        );
      }
    };
    const onCancel = (next: PointerEvent) => {
      if (!isDragPointer(pointerId, next.pointerId)) return;
      cleanup();
      setSelected(initialSelection);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onCancel);
  }

  function startIconDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    scopeId: string,
    entry: Entry,
    index: number,
  ) {
    if (event.button !== 0) return;
    // 배치 저장(레이아웃 PATCH) 권한이 없으면 드래그 시작 자체를 막는다.
    if (!allowUpload) return;
    const canvas = scopeCanvas(scopeId);
    if (!canvas) return;
    const data = scopeData(scopeId);
    // 손가락으로는 언제나 하나만 끈다.
    const dragEntries =
      event.pointerType === "touch" ? [entry] : selectedBatch(scopeId, entry);
    const dragNodes = dragEntries.map((candidate) => {
      const candidateIndex =
        data?.entries.findIndex(
          (current) => current.layoutKey === candidate.layoutKey,
        ) ?? -1;
      return {
        entry: candidate,
        transientKey: `${scopeId}:${candidate.layoutKey}`,
        startPlacement: placementFor(
          scopeId,
          candidate,
          candidateIndex >= 0 ? candidateIndex : index,
        ),
      };
    });
    if (
      dragNodes.some(
        (node) =>
          savingPositionKeysRef.current.has(node.transientKey) ||
          movingEntryIdsRef.current.has(node.entry.id),
      )
    ) {
      return;
    }
    const transientKey = `${scopeId}:${entry.layoutKey}`;
    const transientKeys = new Set(
      dragNodes.map((node) => node.transientKey),
    );
    const folderId = scopeFolderId(scopeId);
    const folderIdentity = data?.folderIdentity ?? null;
    const saveGeneration = layoutSaveGeneration(scopeId);
    const startX = event.clientX;
    const startY = event.clientY;
    const pointerId = event.pointerId;
    const dragThreshold =
      event.pointerType === "touch" ||
      window.matchMedia("(pointer: coarse)").matches
        ? 12
        : 5;
    let moved = false;
    let lastClientX = startX;
    let lastClientY = startY;
    let moveTarget: InternalDropTarget | null = null;
    event.preventDefault();

    const onMove = (next: PointerEvent) => {
      if (!isDragPointer(pointerId, next.pointerId)) return;
      lastClientX = next.clientX;
      lastClientY = next.clientY;
      const dx = next.clientX - startX;
      const dy = next.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < dragThreshold) return;
      moved = true;
      if (dragEntries.length === 1) selectOnly(scopeId, entry);
      setDraggingKeys(transientKeys);
      draggingKeysRef.current = transientKeys;
      setDragGhost({
        entry,
        count: dragEntries.length,
        clientX: next.clientX,
        clientY: next.clientY,
      });
      // 폴더로 이동·휴지통 넣기는 편집 권한이 필요하다 — 배치만 저장한다.
      moveTarget = allowEdit
        ? findMoveTarget(
            next.clientX,
            next.clientY,
            scopeId,
            folderId,
            dragEntries,
          )
        : null;
      setDropTargetKey(moveTarget?.highlightKey ?? null);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onCancel);
      setDraggingKeys(new Set());
      draggingKeysRef.current = new Set();
      setDropTargetKey(null);
      setDragGhost(null);
    };
    const onEnd = (next: PointerEvent) => {
      const action = dragTerminalAction(
        "pointerup",
        isDragPointer(pointerId, next.pointerId),
        moved,
      );
      if (action === "ignore") return;
      cleanup();
      if (action !== "commit") return;
      suppressedClickRef.current.add(transientKey);
      window.setTimeout(
        () => suppressedClickRef.current.delete(transientKey),
        0,
      );
      if (moveTarget) {
        if (moveTarget.kind === "trash") {
          if (dragEntries.length === 1) {
            void trashDraggedEntry(scopeId, entry);
          } else {
            void trashDraggedEntries(scopeId, dragEntries);
          }
        } else {
          if (dragEntries.length === 1) {
            void moveEntry(scopeId, entry, moveTarget.folderId);
          } else {
            void moveDraggedEntries(scopeId, dragEntries, moveTarget.folderId);
          }
        }
        return;
      }
      if (arrangements.has(scopeId)) {
        // 끄는 동안 앞선 저장이 끝났으면 그 임시 자리가 남아 있다.
        setTransientPositions((current) => {
          const next = { ...current };
          for (const key of transientKeys) {
            if (!saveQueueRef.current.has(key)) delete next[key];
          }
          return next;
        });
        if (!viewOf(scopeId).details) {
          setNotice(t("정렬해서 보는 중이라 자리는 바뀌지 않습니다"));
        }
        return;
      }
      const deltaX = logicalPointerDelta(lastClientX - startX, uiScale);
      const deltaY = logicalPointerDelta(lastClientY - startY, uiScale);
      const movedRootPlacements =
        scopeId === ROOT_SCOPE
          ? moveRootDesktopGroup(
              dragNodes.map((node) => node.startPlacement),
              deltaX,
              deltaY,
              {
                reserveSidebar: true,
                bounds: rootDesktopBoundsRef.current,
              },
            )
          : null;
      const dropped = dragNodes.map(
        (node, nodeIndex) =>
          movedRootPlacements?.[nodeIndex] ?? {
            ...node.startPlacement,
            x: clamp(
              node.startPlacement.x + deltaX,
              0,
              MAX_LOGICAL_COORDINATE,
            ),
            y: clamp(
              node.startPlacement.y + deltaY,
              0,
              MAX_LOGICAL_COORDINATE,
            ),
          },
      );
      const spots = snapDrops
        ? snapToGrid(dropped, {
            fixed: (data?.entries ?? []).flatMap((candidate, candidateIndex) =>
              dragEntries.includes(candidate)
                ? []
                : [placementFor(scopeId, candidate, candidateIndex)],
            ),
            cells: gridCells(scopeId),
          })
        : dropped;
      queuePlacementBatch(
        scopeId,
        folderId,
        folderIdentity,
        saveGeneration,
        dragNodes.map((node, nodeIndex) => ({
          entry: node.entry,
          placement: { ...dropped[nodeIndex], ...spots[nodeIndex] },
        })),
      );
    };
    const onCancel = (next: PointerEvent) => {
      const action = dragTerminalAction(
        "pointercancel",
        isDragPointer(pointerId, next.pointerId),
        moved,
      );
      if (action === "ignore") return;
      cleanup();
      if (action !== "discard") return;
      setTransientPositions((current) => {
        const updated = { ...current };
        transientKeys.forEach((key) => delete updated[key]);
        return updated;
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onCancel);
  }

  function openContextMenu(
    event: React.MouseEvent,
    scopeId: string,
    entry?: Entry,
  ) {
    event.preventDefault();
    event.stopPropagation();
    if (entry && movingEntryIdsRef.current.has(entry.id)) return;
    if (scopeData(scopeId)?.loading) return;
    const width = 210;
    // 선택 안에서 연 메뉴만 일괄 다운로드 줄을 얹는다 — 선택 밖 항목을 누르면
    // 아래에서 선택이 그 항목 하나로 바뀌므로 여기서도 0이 된다.
    const batchDownload = entry
      ? selectedDownloadTargets(scopeId, entry).length
      : 0;
    // 항목 메뉴는 미리보기/다운로드 분리, 바탕화면 메뉴는 배경 4종이 추가됐다.
    const height = entry
      ? entryContextMenuHeight(scopeId, entry, batchDownload)
      : desktopContextMenuHeight(allowUpload, allowEdit);
    const target = event.target as HTMLElement;
    const activeElement =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setContextMenu({
      x: Math.max(
        8,
        Math.min(
          logicalClientCoordinate(event.clientX, uiScale),
          logicalViewport.width - width - 8,
        ),
      ),
      y: Math.max(
        8,
        Math.min(
          logicalClientCoordinate(event.clientY, uiScale),
          logicalViewport.height - height - 8,
        ),
      ),
      scopeId,
      entry,
      batchDownload,
      opener:
        target.closest<HTMLElement>("button, a, [tabindex]") ?? activeElement,
    });
    if (
      entry &&
      !(
        selected?.scopeId === scopeId &&
        selected.layoutKeys.includes(entry.layoutKey)
      )
    ) {
      selectOnly(scopeId, entry);
    }
  }

  function openSearchContextMenu(
    event: React.MouseEvent,
    result: SearchResult,
  ) {
    event.preventDefault();
    event.stopPropagation();
    const width = 210;
    const height = searchContextMenuHeight(result.entry, allowEdit);
    const target = event.target as HTMLElement;
    setContextMenu({
      x: Math.max(
        8,
        Math.min(
          logicalClientCoordinate(event.clientX, uiScale),
          logicalViewport.width - width - 8,
        ),
      ),
      y: Math.max(
        8,
        Math.min(
          logicalClientCoordinate(event.clientY, uiScale),
          logicalViewport.height - height - 8,
        ),
      ),
      scopeId: ROOT_SCOPE,
      entry: result.entry,
      searchResult: result,
      opener: target.closest<HTMLElement>("button, [tabindex]"),
    });
  }

  function openSearchKeyboardMenu(target: HTMLElement, result: SearchResult) {
    const rect = target.getBoundingClientRect();
    const height = searchContextMenuHeight(result.entry, allowEdit);
    setContextMenu({
      x: Math.min(
        logicalClientCoordinate(rect.left + 24, uiScale),
        logicalViewport.width - 218,
      ),
      y: Math.max(
        8,
        Math.min(
          logicalClientCoordinate(rect.top + 32, uiScale),
          logicalViewport.height - height - 8,
        ),
      ),
      scopeId: ROOT_SCOPE,
      entry: result.entry,
      searchResult: result,
      opener: target,
    });
  }

  function openKeyboardMenu(
    target: HTMLElement,
    scopeId: string,
    entry: Entry,
  ) {
    const rect = target.getBoundingClientRect();
    const menuHeight = entryContextMenuHeight(
      scopeId,
      entry,
      selectedDownloadTargets(scopeId, entry).length,
    );
    setContextMenu({
      x: Math.min(
        logicalClientCoordinate(rect.left + 24, uiScale),
        logicalViewport.width - 218,
      ),
      y: Math.max(
        8,
        Math.min(
          logicalClientCoordinate(rect.top + 32, uiScale),
          logicalViewport.height - menuHeight - 8,
        ),
      ),
      scopeId,
      entry,
      batchDownload: selectedDownloadTargets(scopeId, entry).length,
      opener: target,
    });
    if (selectedBatch(scopeId, entry).length === 1) selectOnly(scopeId, entry);
  }

  function openShareDialog(entry: Entry) {
    shareDialogOpenerRef.current = contextMenu?.opener ?? null;
    setContextMenu(null);
    setShareEntry(entry);
  }

  function closeShareDialog() {
    const opener = shareDialogOpenerRef.current;
    shareDialogOpenerRef.current = null;
    setShareEntry(null);
    window.requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus();
    });
  }

  function openShareLinkDialog(entry: Entry) {
    shareLinkOpenerRef.current = contextMenu?.opener ?? null;
    setContextMenu(null);
    setShareLinkEntry(entry);
  }

  // 속성(#14) — 현 폴더의 상대 주소를 절대 주소로 취급해 보여주고, 나머지
  // (올린 사람·내려받은 기록)는 서버에서 지금 값을 읽어 온다.
  function addressFor(crumbs: Crumb[], entry: Entry) {
    const base = folderAddress(crumbs);
    return base === "/" ? `/${entry.name}` : `${base}/${entry.name}`;
  }

  function scopeAddress(scopeId: string, entry: Entry) {
    return addressFor(
      scopeId === ROOT_SCOPE ? [] : (scopeWindow(scopeId)?.path ?? []),
      entry,
    );
  }

  function openProperties(entry: Entry, address: string) {
    propertiesOpenerRef.current = contextMenu?.opener ?? null;
    setContextMenu(null);
    setProperties({
      entry,
      address,
      loading: true,
      data: null,
      error: null,
    });
    void apiJson<EntryProperties>(
      apiPath(`/api/drive/properties?id=${encodeURIComponent(entry.id)}`),
      { cache: "no-store" },
    )
      .then((data) => {
        setProperties((current) =>
          current && current.entry.id === entry.id
            ? { ...current, loading: false, data }
            : current,
        );
      })
      .catch((error: unknown) => {
        setProperties((current) =>
          current && current.entry.id === entry.id
            ? {
                ...current,
                loading: false,
                error: errorMessage(error, t("속성을 읽지 못했습니다")),
              }
            : current,
        );
      });
  }

  function closeProperties() {
    const opener = propertiesOpenerRef.current;
    propertiesOpenerRef.current = null;
    setProperties(null);
    window.requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus();
    });
  }

  function closeShareLinkDialog() {
    const opener = shareLinkOpenerRef.current;
    shareLinkOpenerRef.current = null;
    setShareLinkEntry(null);
    window.requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus();
    });
  }

  async function createFastShareLink(entry: Entry) {
    setContextMenu(null);
    try {
      const body = await apiJson<{ link?: ShareLink }>(
        apiPath("/api/drive/share-link"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: entry.id, expiresInHours: 1 }),
        },
      );
      if (!body.link?.linkId) {
        throw new Error(t("공유 링크를 만들지 못했습니다"));
      }
      setShareLinksRevision((current) => current + 1);
      const url = shareUrl(body.link.linkId);
      try {
        await navigator.clipboard.writeText(url);
        setNotice(t("1시간 공유 링크를 만들어 복사했습니다."));
      } catch {
        setNotice(url);
      }
    } catch (error) {
      setNotice(errorMessage(error, t("공유 링크를 만들지 못했습니다")));
    }
  }

  // 사이드바의 링크(#27)는 새 탭을 열고 칸을 닫는다. 칸이 사라지면 키보드 포커스가
  // body로 떨어지므로 남아 있는 손잡이로 돌려놓는다(창을 여는 버튼들은 창이 포커스를 받는다).
  function closeSidebarAfterLink() {
    setSidebarOpen(false);
    sidebarHandleRef.current?.focus();
  }

  function openQuickLinkWindow() {
    setSidebarOpen(false);
    setQuickLinkWindow((current) => ({
      minimized: false,
      maximized: current?.maximized ?? false,
      z: ++zRef.current,
    }));
  }

  function openChatWindow() {
    setChatWindow({ minimized: false, z: ++zRef.current });
    setChatUnread(0);
  }

  function openShareLinksWindow() {
    setSidebarOpen(false);
    setShareLinksWindow((current) => ({
      minimized: false,
      maximized: current?.maximized ?? false,
      z: ++zRef.current,
    }));
  }

  function focusQuickLinkWindow() {
    setQuickLinkWindow((current) =>
      current
        ? { ...current, minimized: false, z: ++zRef.current }
        : current,
    );
  }

  function focusShareLinksWindow() {
    setShareLinksWindow((current) =>
      current
        ? { ...current, minimized: false, z: ++zRef.current }
        : current,
    );
  }

  function openDeskImportWindow() {
    setSidebarOpen(false);
    setDeskImportWindow((current) => ({
      minimized: false,
      maximized: current?.maximized ?? false,
      z: ++zRef.current,
    }));
  }

  function focusDeskImportWindow() {
    setDeskImportWindow((current) =>
      current
        ? { ...current, minimized: false, z: ++zRef.current }
        : current,
    );
  }

  function openRecentWindow() {
    setSidebarOpen(false);
    setRecentWindow((current) => ({
      minimized: false,
      maximized: current?.maximized ?? false,
      z: ++zRef.current,
    }));
  }

  function focusRecentWindow() {
    setRecentWindow((current) =>
      current
        ? { ...current, minimized: false, z: ++zRef.current }
        : current,
    );
  }

  // 최근 파일 줄의 위치 열기 — 검색의 "원래 위치"와 같은 길. 바탕화면에 있으면
  // 이 창을 내리지 않고(기간·목록 유지) 모든 창 뒤로 보낸다.
  function revealRecentLocation(location: SearchResult) {
    if (location.parentId === ROOT_ID) {
      setRecentWindow((current) =>
        current ? { ...current, z: BACK_WINDOW_Z } : current,
      );
    }
    openOriginalLocation(location);
  }

  function focusChatWindow() {
    setChatWindow((current) => ({
      ...current,
      minimized: false,
      z: ++zRef.current,
    }));
    setChatUnread(0);
  }

  async function loadUpdateStatus() {
    updateControllerRef.current?.abort();
    const controller = new AbortController();
    const requestId = updateRequestIdRef.current + 1;
    updateControllerRef.current = controller;
    updateRequestIdRef.current = requestId;
    // 끝난 실행 기록은 재확인 때 지워서 다음 실행 버튼을 다시 무장한다.
    setUpdateRun((prev) =>
      prev &&
      (prev.phase === "done" ||
        prev.phase === "failed" ||
        prev.phase === "stalled")
        ? null
        : prev,
    );
    setUpdatePanel({ loading: true, status: null, loadError: null });
    try {
      const status = await apiJson<UpdateStatusResponse>(apiPath("/api/admin/update"), {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });
      if (
        updateRequestIdRef.current !== requestId ||
        updateControllerRef.current !== controller
      ) {
        return;
      }
      setUpdateStatus(status);
      setUpdatePanel({ loading: false, status, loadError: null });
      // 다른 기기·이전 세션에서 시작한 실행이 달리는 중이면 진행 표시를 이어받는다.
      const activeRun = status.run;
      if (
        status.canDispatch &&
        activeRun &&
        (activeRun.status === "queued" || activeRun.status === "in_progress")
      ) {
        // 정체(15분) 판정이 실행의 실제 경과 시간을 반영하도록 시작 시각은
        // GitHub가 기록한 실행 생성 시각을 쓴다.
        const createdAt = Date.parse(activeRun.createdAt);
        setUpdateRun(
          (prev) =>
            prev ?? {
              phase: "running",
              startedVersion: status.currentVersion,
              targetVersion: status.latestVersion,
              error: null,
              htmlUrl: activeRun.htmlUrl,
              startedAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
            },
        );
      }
    } catch (error) {
      if (
        controller.signal.aborted ||
        updateRequestIdRef.current !== requestId ||
        updateControllerRef.current !== controller
      ) {
        return;
      }
      setUpdateStatus(null);
      setUpdatePanel({
        loading: false,
        status: null,
        loadError: errorMessage(error, t("업데이트 상태를 확인하지 못했습니다")),
      });
    } finally {
      if (updateControllerRef.current === controller) {
        updateControllerRef.current = null;
      }
    }
  }

  // 원클릭 업데이트 시작: 서버가 GitHub 워크플로를 실행하고, 이후 진행은 폴링이 이어받는다.
  // agreeToStar는 관리자가 확인 창에서 별 남기기에 동의했다는 뜻이다.
  async function startUpdate(agreeToStar = false) {
    const status = updatePanel?.status;
    if (!status) return;
    updateRunControllerRef.current?.abort();
    const controller = new AbortController();
    const requestId = updateRunRequestIdRef.current + 1;
    updateRunControllerRef.current = controller;
    updateRunRequestIdRef.current = requestId;
    // 실행 버튼 연타를 막기 위해 응답을 기다리지 않고 바로 시작 상태로 바꾼다.
    setUpdateRun({
      phase: "starting",
      startedVersion: status.currentVersion,
      targetVersion: status.latestVersion,
      error: null,
      htmlUrl: null,
      startedAt: Date.now(),
    });
    try {
      await apiJson<{ ok: boolean; workflowUrl: string | null }>(
        apiPath("/api/admin/update"),
        {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ star: agreeToStar }),
          signal: controller.signal,
        },
      );
      if (agreeToStar) {
        // 서버가 별을 남기고 실행했으니 다시 시도 때 또 묻지 않는다.
        setUpdateStatus((prev) => (prev ? { ...prev, starred: true } : prev));
        setUpdatePanel((prev) =>
          prev?.status
            ? { ...prev, status: { ...prev.status, starred: true } }
            : prev,
        );
      }
    } catch (error) {
      if (
        controller.signal.aborted ||
        updateRunRequestIdRef.current !== requestId ||
        updateRunControllerRef.current !== controller
      ) {
        return;
      }
      const failure = error as {
        status?: number;
        body?: { starRequired?: unknown; starPageUrl?: unknown } | null;
      };
      // 아직 별을 안 눌렀으면 실패로 남기지 않고 동의 창을 띄운다.
      if (failure.status === 409 && failure.body?.starRequired === true) {
        setUpdateRun(null);
        setStarConsent({
          starPageUrl: resolveStarPageUrl(failure.body.starPageUrl),
        });
        return;
      }
      // 이미 진행 중(409)이면 실패가 아니라 그 실행을 이어받아 표시한다.
      if (failure.status === 409) {
        setUpdateRun(null);
        void loadUpdateStatus();
        return;
      }
      setUpdateRun({
        phase: "failed",
        startedVersion: status.currentVersion,
        targetVersion: status.latestVersion,
        error: errorMessage(error, t("업데이트를 시작하지 못했습니다")),
        htmlUrl: null,
        startedAt: Date.now(),
      });
    } finally {
      if (updateRunControllerRef.current === controller) {
        updateRunControllerRef.current = null;
      }
    }
  }

  // 업데이트 시작 진입점. "별을 눌렀다"고 확인된 경우에만 동의 창 없이
  // 실행한다 — 안 눌렀거나 확인할 수 없으면(권한·토큰 문제 포함) 동의를
  // 먼저 받는다. 서버 게이트와 같은 규칙이다.
  function requestUpdate(opener?: HTMLElement | null) {
    const status = updatePanel?.status;
    if (!status) return;
    starConsentOpenerRef.current =
      opener ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    if (status.starred !== true) {
      setStarConsent({ starPageUrl: STAR_PAGE_URL });
      return;
    }
    void startUpdate();
  }

  function closeStarConsent() {
    setStarConsent(null);
    const opener = starConsentOpenerRef.current;
    starConsentOpenerRef.current = null;
    window.requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus();
    });
  }

  function confirmStarConsent() {
    starConsentOpenerRef.current = null;
    setStarConsent(null);
    void startUpdate(true);
    // 실행이 시작되면 눌렀던 버튼이 사라지므로 포커스를 업데이트 창 안에 남긴다.
    window.requestAnimationFrame(() => {
      updateDialogRef.current
        ?.querySelector<HTMLElement>("[data-update-initial-focus]")
        ?.focus();
    });
  }

  function handleStarConsentKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeStarConsent();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        DIALOG_FOCUSABLE_SELECTOR,
      ),
    );
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable.at(-1)!;
    const active = document.activeElement;
    if (
      event.shiftKey &&
      (active === first || !event.currentTarget.contains(active))
    ) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (active === last || !event.currentTarget.contains(active))
    ) {
      event.preventDefault();
      first.focus();
    }
  }

  function openUpdatePanel(opener: HTMLElement) {
    if (!isAdmin) return;
    updateDialogOpenerRef.current = opener;
    setContextMenu(null);
    void loadUpdateStatus();
  }

  function closeUpdatePanel() {
    updateRequestIdRef.current += 1;
    updateControllerRef.current?.abort();
    updateControllerRef.current = null;
    setStarConsent(null);
    starConsentOpenerRef.current = null;
    setUpdatePanel(null);
    const opener = updateDialogOpenerRef.current;
    updateDialogOpenerRef.current = null;
    window.requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus();
    });
  }

  function handleUpdateDialogKeyDown(
    event: React.KeyboardEvent<HTMLElement>,
  ) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeUpdatePanel();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        DIALOG_FOCUSABLE_SELECTOR,
      ),
    );
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable.at(-1)!;
    const active = document.activeElement;
    if (
      event.shiftKey &&
      (active === first || !event.currentTarget.contains(active))
    ) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (active === last || !event.currentTarget.contains(active))
    ) {
      event.preventDefault();
      first.focus();
    }
  }

  function openDialog(nextDialog: DialogState, opener?: HTMLElement | null) {
    // 새 폴더는 업로드 권한, 이름 바꾸기·삭제는 편집 권한이 필요하다.
    if (nextDialog.kind === "create" ? !allowUpload : !allowEdit) return;
    const activeElement =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialogOpenerRef.current = opener ?? activeElement;
    setDialog(nextDialog);
  }

  function closeDialog() {
    setDialog(null);
  }

  function openFeedbackDialog(opener: HTMLElement) {
    if (!canSendFeedback) return;
    feedbackDialogOpenerRef.current = opener;
    setFeedbackError(null);
    setFeedbackOpen(true);
  }

  function closeFeedbackDialog() {
    if (feedbackBusy) return;
    setFeedbackOpen(false);
  }

  function handleFeedbackDialogKeyDown(
    event: React.KeyboardEvent<HTMLElement>,
  ) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeFeedbackDialog();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        DIALOG_FOCUSABLE_SELECTOR,
      ),
    );
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable.at(-1)!;
    const active = document.activeElement;
    if (
      event.shiftKey &&
      (active === first || !event.currentTarget.contains(active))
    ) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (active === last || !event.currentTarget.contains(active))
    ) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleDialogKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!dialogBusy) closeDialog();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        DIALOG_FOCUSABLE_SELECTOR,
      ),
    );
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable.at(-1)!;
    const active = document.activeElement;
    if (
      event.shiftKey &&
      (active === first || !event.currentTarget.contains(active))
    ) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (active === last || !event.currentTarget.contains(active))
    ) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleContextMenuKeyDown(
    event: React.KeyboardEvent<HTMLDivElement>,
  ) {
    if (event.key === "Escape") {
      event.preventDefault();
      const opener = contextMenu?.opener;
      setContextMenu(null);
      window.requestAnimationFrame(() => {
        if (opener?.isConnected) opener.focus();
      });
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      return;
    }
    event.preventDefault();
    // 옆으로 펼친 메뉴 안에 있으면 그 안에서만 돈다.
    const menu =
      document.activeElement?.closest('[role="menu"]') ?? event.currentTarget;
    const items = Array.from(
      menu.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])'),
    ).filter((item) => item.closest('[role="menu"]') === menu);
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    let nextIndex = currentIndex;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = items.length - 1;
    if (event.key === "ArrowDown") {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
    }
    if (event.key === "ArrowUp") {
      nextIndex =
        currentIndex < 0
          ? items.length - 1
          : (currentIndex - 1 + items.length) % items.length;
    }
    items[nextIndex]?.focus();
  }

  function requestUpload(scopeId: string) {
    if (!allowUpload) return;
    uploadScopeRef.current = scopeId;
    setContextMenu(null);
    fileInputRef.current?.click();
  }

  async function discardPendingUpload(record: PendingUpload) {
    if (activeTransfersRef.current.has(record.id)) return;
    try {
      await pendingUploadFlowRef.current!.remove(record.id);
    } catch (error) {
      setNotice(errorMessage(error, t("업로드 기록을 지우지 못했습니다")));
    }
  }

  async function resumePendingUpload(record: PendingUpload, file: File) {
    if (!allowUpload || activeTransfersRef.current.has(record.id)) return;
    const flow = pendingUploadFlowRef.current!;
    if (!flow.isTrusted(record)) {
      await flow.remove(record.id).catch(() => undefined);
      return;
    }
    const updateTransfer = (transferred: number, total: number) => {
      reportTransferProgress({
        id: record.id,
        kind: "upload",
        name: record.name,
        transferred,
        total,
      });
    };
    updateTransfer(record.uploadedBytes, record.size);
    // 업로드 목록에 실패로 남아 있던 줄이면 함께 움직인다(#42).
    patchUploadItem(record.id, { status: "uploading", error: null });
    let resumed = false;
    try {
      const resumable = await flow.checkReservation(record);
      if (resumable === "reservation-expired") {
        setNotice(t("업로드 예약이 만료되어 처음부터 다시 올려야 합니다 · {name}", {
          name: record.name,
        }));
        return;
      }
      markOwnUpload(await flow.resume(record, file, updateTransfer), null);
      resumed = true;
      // 전송하는 동안 창이 닫혔을 수도 있으므로 현재 창 목록을 확인한다.
      const folderWindow = windowsRef.current.find((item) => item.path.at(-1)?.id === record.parentId);
      if (folderWindow) {
        await refreshScope(folderWindow.id);
      } else if (record.parentId === ROOT_ID) {
        await refreshScope(ROOT_SCOPE);
      }
      setNotice(t("{name} 업로드를 이어받아 완료했습니다", { name: record.name }));
    } catch (error) {
      setNotice(t(errorMessage(error, t("업로드에 실패했습니다"))));
    } finally {
      patchUploadItem(record.id, resumed
        ? { status: "done" }
        : { status: "failed", error: "업로드에 실패했습니다" });
      reportTransferProgress(null, record.id);
    }
  }

  // 내가 이 브라우저에서 올린 버전은 NEW 배지에서 뺀다(#16 C-2) — 목록에 올린 사람이 없어서다.
  // at은 그 버전의 modifiedAt(서버 시각). 모르면 null — 목록에서 처음 볼 때 채운다.
  function markOwnUpload(id: string | null, at: number | null) {
    if (id) updateNewBadges((state) => rememberOwnUpload(state, id, at));
  }

  // prepared: 묶음 업로드(#42)가 이미 받아 둔 세션. 없으면 여기서 하나를 받는다.
  async function uploadOne(
    file: File,
    folderId: string,
    prepared?: { id: string; session: UploadSession; onTransferred: () => void },
  ) {
    const mimeType = file.type || "application/octet-stream";
    const transferId = prepared?.id ?? crypto.randomUUID();
    const updateTransfer = (transferred: number, total: number) => {
      reportTransferProgress({
        id: transferId,
        kind: "upload",
        name: file.name,
        transferred,
        total,
      });
    };
    updateTransfer(0, file.size);
    try {
      const session = prepared?.session ?? await apiJson<UploadSession>(apiPath("/api/drive/upload-session"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentId: folderId,
          name: file.name,
          mimeType,
          size: file.size,
        }),
      });
      if (session.mode === "direct") {
        const flow = pendingUploadFlowRef.current!;
        const record = flow.createRecord({
          // 세션을 받기 전부터 보고한 전송 id로 중복 재개도 막는다.
          id: transferId,
          sessionUrl: session.url,
          reservationId: session.reservationId ?? null,
          parentId: folderId,
          file,
        });
        const uploadedId = await flow.uploadDirect(record, file, updateTransfer, {
          persist: true,
          onTransferred: prepared?.onTransferred,
        });
        markOwnUpload(uploadedId, null);
        return uploadedId;
      }
      const response = await uploadWithProgress(
        proxyUploadPath(folderId, file.name, session.reservationId),
        "POST",
        file,
        mimeType,
        updateTransfer,
      );
      if (response.status === 401) {
        router.replace("/");
        throw new Error(t("세션이 만료되었습니다"));
      }
      const body = uploadResponseBody(response.responseText);
      if (response.status < 200 || response.status >= 300) {
        throw new Error(body?.error ?? t("업로드에 실패했습니다"));
      }
      const uploadedId = body?.entry?.id ?? null;
      markOwnUpload(uploadedId, entryTime(body?.entry));
      return uploadedId;
    } finally {
      reportTransferProgress(null, transferId);
    }
  }

  function writeUploadItems(items: UploadItem[]) {
    uploadItemsRef.current = items;
    setUploadItems(items);
  }

  function patchUploadItem(id: string, patch: Partial<UploadItem>) {
    writeUploadItems(uploadItemsRef.current.map((item) =>
      item.id === id ? { ...item, ...patch } : item,
    ));
  }

  // 올라간 파일을 나머지를 기다리지 않고 보여 준다. 잇달아 끝나면 모아서 한 번 읽는다.
  function refreshAfterUpload(folderId: string) {
    const pending = uploadRefreshRef.current;
    pending.folders.add(folderId);
    if (pending.timer !== null) return;
    pending.timer = window.setTimeout(() => {
      pending.timer = null;
      const folders = [...pending.folders];
      pending.folders.clear();
      for (const id of folders) {
        // 올리는 동안 창을 닫거나 옮겨 갔을 수 있어 지금 그 폴더를 보는 창만 읽는다.
        if (id === ROOT_ID) void refreshScope(ROOT_SCOPE, true);
        for (const item of windowsRef.current) {
          if (item.path.at(-1)?.id === id) void refreshScope(item.id, true);
        }
      }
    }, 1_200);
  }

  // 모두 끝나면 실패한 파일의 "이름: 이유" 목록을 돌려준다.
  async function uploadMany(targets: Array<{ file: File; parentId: string }>) {
    if (!targets.length) return [];
    const items = targets.map(({ file, parentId }): UploadItem => ({
      id: crypto.randomUUID(),
      file,
      parentId,
      status: "queued",
      error: null,
    }));
    // 앞 묶음이 다 끝났으면 새 목록으로 시작한다 — 실패한 것은 다시 시도할 수 있게 남긴다.
    const kept = uploadItemsRef.current.some(uploadIsActive)
      ? uploadItemsRef.current
      : uploadItemsRef.current.filter((item) => item.status === "failed");
    writeUploadItems([...kept, ...items]);
    setUploadPanelOpen(true);
    const outcomes = await uploadQueue.add(items, {
      prepare: (group) => requestUploadSessions(
        (path, body) => apiJsonRef.current(apiPath(path), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
        group,
      ).catch((error: unknown) => group.map(() =>
        new Error(errorMessage(error, "업로드에 실패했습니다")),
      )).then((sessions) => {
        sessions.forEach((session, index) => {
          if (session instanceof Error) {
            patchUploadItem(group[index].id, { status: "failed", error: session.message });
          }
        });
        return sessions;
      }),
      send: async (item, session, release) => {
        patchUploadItem(item.id, { status: "uploading" });
        try {
          await uploadOne(item.file, item.parentId, {
            id: item.id,
            session,
            onTransferred: () => {
              patchUploadItem(item.id, { status: "finishing" });
              refreshAfterUpload(item.parentId);
              release();
            },
          });
          patchUploadItem(item.id, { status: "done" });
          refreshAfterUpload(item.parentId);
        } catch (error) {
          patchUploadItem(item.id, { status: "failed", error: errorMessage(error, "업로드에 실패했습니다") });
          throw error;
        }
      },
    });
    return outcomes.flatMap((outcome) => outcome.ok
      ? []
      : [`${outcome.target.file.name}: ${t(errorMessage(outcome.error, t("실패")))}`]);
  }

  async function retryUpload(item: UploadItem) {
    // 일부라도 올라갔으면 처음부터가 아니라 멈춘 자리부터 잇는다.
    const record = pendingUploads.find((pending) => pending.id === item.id);
    if (record) {
      await resumePendingUpload(record, item.file);
      return;
    }
    writeUploadItems(uploadItemsRef.current.filter((current) => current.id !== item.id));
    await uploadMany([item]);
  }

  function closeUploadPanel() {
    setUploadPanelOpen(false);
    writeUploadItems(uploadItemsRef.current.filter(uploadIsActive));
  }

  async function uploadFiles(files: FileList | File[], scopeId: string) {
    if (!allowUpload) return;
    const list = Array.from(files);
    if (!list.length) return;
    const folderId = scopeFolderId(scopeId);
    const failed = await uploadMany(list.map((file) => ({ file, parentId: folderId })));
    setNotice(
      failed.length
        ? t("일부 파일을 올리지 못했습니다 · {failures}", {
            failures: failed.join(" / "),
          })
        : t("{count}개 파일을 올렸습니다", { count: list.length }),
    );
  }

  // 같은 이름의 폴더가 이미 있으면 새로 만들지 않고 그 폴더 안으로 병합한다.
  async function ensureUploadFolder(parentId: string, name: string) {
    try {
      const created = await apiJson<{ entry: Entry }>(apiPath("/api/drive/mkdir"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentId, name }),
      });
      return created.entry.id;
    } catch (error) {
      if (!isFolderExistsConflict(error)) throw error;
      const listing = await apiJson<{ entries: Entry[] }>(
        apiPath(`/api/drive/list?folderId=${encodeURIComponent(parentId)}`),
        { cache: "no-store" },
      );
      // 같은 이름의 파일 때문에 난 충돌이면 못 찾는다 — 원래 오류를 그대로 남긴다.
      const existing = matchExistingFolder(listing.entries ?? [], name);
      if (!existing) throw error;
      return existing;
    }
  }

  // 폴더를 드롭했을 때. 부모 폴더부터 순서대로 만든 뒤 파일을 제자리에 올린다.
  async function uploadDroppedTree(
    roots: readonly FileSystemEntry[],
    scopeId: string,
  ) {
    if (!allowUpload) return;
    setNotice(t("폴더를 읽는 중입니다"));
    let collected;
    try {
      collected = await collectDroppedTree(roots);
    } catch (error) {
      setNotice(errorMessage(error, t("드롭한 폴더를 읽지 못했습니다")));
      return;
    }
    const plan = planFolderUpload(collected);
    if (!plan.folders.length && !plan.files.length) {
      setNotice(
        plan.skipped
          ? t("점(.)으로 시작하는 이름이라 {count}개를 건너뛰었습니다", {
              count: plan.skipped,
            })
          : t("올릴 항목이 없습니다"),
      );
      return;
    }

    const folderIds = new Map<string, string>([
      [folderPathKey([]), scopeFolderId(scopeId)],
    ]);
    const folderFailures: string[] = [];
    let createdFolders = 0;
    let blockedFolders = 0;
    for (const path of plan.folders) {
      const parentId = folderIds.get(folderPathKey(path.slice(0, -1)));
      // 상위 폴더를 못 만들었으면 그 아래는 만들 곳이 없다 — 개수만 센다.
      if (parentId === undefined) {
        blockedFolders += 1;
        continue;
      }
      const name = path[path.length - 1];
      try {
        folderIds.set(
          folderPathKey(path),
          await ensureUploadFolder(parentId, name),
        );
        createdFolders += 1;
      } catch (error) {
        folderFailures.push(`${path.join("/")}: ${errorMessage(error, t("실패"))}`);
      }
    }

    const { ready, blocked } = resolveUploadTargets(plan.files, folderIds);
    // 만든 폴더부터 보여 주고, 파일은 묶음 업로드가 이어서 채운다.
    if (createdFolders) void refreshScope(scopeId, true);
    const fileFailures = await uploadMany(ready);
    const uploaded = ready.length - fileFailures.length;

    const parts = [
      t("폴더 {folders}개와 파일 {files}개를 올렸습니다", {
        folders: createdFolders,
        files: uploaded,
      }),
    ];
    if (plan.skipped) {
      parts.push(
        t("점(.)으로 시작하는 이름이라 {count}개를 건너뛰었습니다", {
          count: plan.skipped,
        }),
      );
    }
    if (folderFailures.length) {
      parts.push(
        t("일부 폴더를 만들지 못했습니다 · {failures}", {
          failures: folderFailures.join(" / "),
        }),
      );
    }
    if (fileFailures.length) {
      parts.push(
        t("일부 파일을 올리지 못했습니다 · {failures}", {
          failures: fileFailures.join(" / "),
        }),
      );
    }
    if (blockedFolders) {
      parts.push(
        t("상위 폴더를 만들지 못해 하위 폴더 {count}개를 건너뛰었습니다", {
          count: blockedFolders,
        }),
      );
    }
    if (blocked) {
      parts.push(
        t("상위 폴더를 만들지 못해 {count}개 파일을 건너뛰었습니다", {
          count: blocked,
        }),
      );
    }
    setNotice(parts.join(" · "));
    await refreshScope(scopeId);
  }

  async function createNotepad(scopeId: string) {
    // 만들자마자 내용을 저장해야 하는 기능이라 편집 권한 기준으로 연다.
    // 올리기 가능 역할이 만들면 본인이 채우지도 지우지도 못하는 빈 파일이 남는다.
    if (!allowEdit) return;
    const data = scopeData(scopeId);
    if (!data || data.loading) return;
    const name = nextNotepadName(data.entries.map((entry) => entry.name));
    const file = new File([""], name, { type: "text/plain" });
    const folderId = scopeFolderId(scopeId);
    setContextMenu(null);
    let uploadedId: string | null;
    try {
      uploadedId = await uploadOne(file, folderId);
    } catch (error) {
      setNotice(errorMessage(error, t("새 메모장을 만들지 못했습니다")));
      return;
    }
    // 올리거나 목록을 읽는 사이 같은 창에서 다른 폴더로 갔으면, 그 폴더를 읽는 요청을 끊지 않고
    // 만들었다고만 알린다.
    const leftFolder = () => {
      if (liveFolderId(scopeId) === folderId) return false;
      setNotice(t("‘{name}’ 메모장을 만들었습니다", { name }));
      return true;
    };
    if (leftFolder()) return;
    const request = beginScopedRequest(listRequestsRef.current, scopeId);
    const mutationVersion = folderMutationVersionsRef.current.get(folderId) ?? 0;
    try {
      const fresh = await fetchFolder(folderId, request.controller.signal);
      const currentFolderId = liveFolderId(scopeId);
      const currentData =
        scopeId === ROOT_SCOPE
          ? rootDataRef.current
          : windowsRef.current.find((item) => item.id === scopeId)?.data;
      const staleResult =
        listRequestsRef.current.get(scopeId) !== request ||
        (pendingFolderMutationsRef.current.get(folderId) ?? 0) > 0 ||
        (folderMutationVersionsRef.current.get(folderId) ?? 0) !==
          mutationVersion ||
        currentFolderId !== folderId ||
        !currentData ||
        Boolean(
          currentData.folderIdentity &&
          fresh.folderIdentity &&
          currentData.folderIdentity !== fresh.folderIdentity,
        );
      if (staleResult) {
        foldersNeedingRefreshRef.current.add(folderId);
        setNotice(
          t("‘{name}’ 메모장은 만들었습니다 — 최신 목록을 다시 불러옵니다", {
            name,
          }),
        );
        if (
          currentFolderId === folderId &&
          (pendingFolderMutationsRef.current.get(folderId) ?? 0) === 0
        ) {
          const refresh =
            scopeId === ROOT_SCOPE
              ? loadRoot(true)
              : loadDeskWindow(scopeId, folderId, true);
          void refresh.then((refreshed) => {
            if (refreshed) foldersNeedingRefreshRef.current.delete(folderId);
          });
        }
        return;
      }
      const entry = fresh.entries.find((value) =>
        uploadedId ? value.id === uploadedId : value.name === name,
      );
      if (!entry) {
        setNotice(
          t("‘{name}’ 메모장은 만들었지만 바로 열지 못했습니다 — 새로고침해 주세요", {
            name,
          }),
        );
        void refreshScope(scopeId, true);
        return;
      }
      mergeFreshFolderData(folderId, fresh);
      openPreview(entry);
      setNotice(t("‘{name}’ 메모장을 만들었습니다", { name }));
    } catch {
      if (leftFolder()) return;
      setNotice(
        t("‘{name}’ 메모장은 만들었지만 목록을 새로고치지 못했습니다 — 새로고침해 주세요", {
          name,
        }),
      );
      void refreshScope(scopeId, true);
    } finally {
      finishScopedRequest(listRequestsRef.current, scopeId, request);
    }
  }

  function openNicknameDialog() {
    setNicknameDraft(nickname ?? "");
    setNicknameError(null);
    setNicknameStage(nickname === null ? "edit" : "confirm");
    setNicknameOpen(true);
  }

  async function submitNickname(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (nicknameBusy || !nicknameDraft.trim()) return;
    setNicknameBusy(true);
    setNicknameError(null);
    try {
      const body = await apiJson<{ user: { nickname: string | null } }>(
        apiPath("/api/me/nickname"),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nickname: nicknameDraft }),
        },
      );
      setNickname(body.user.nickname);
      setNicknameOpen(false);
    } catch (error) {
      setNicknameError(
        error instanceof Error ? error.message : t("요청에 실패했습니다"),
      );
    } finally {
      setNicknameBusy(false);
    }
  }

  async function submitFeedback(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !canSendFeedback ||
      feedbackBusy ||
      !feedbackDraft.subject.trim() ||
      !feedbackDraft.message.trim()
    ) {
      return;
    }
    setFeedbackBusy(true);
    setFeedbackError(null);
    const submittedDraft = feedbackDraft;
    const feedbackId =
      feedbackRequestIdRef.current ?? window.crypto.randomUUID();
    feedbackRequestIdRef.current = feedbackId;
    try {
      const result = await apiJson<{ ok?: boolean }>(apiPath("/api/feedback"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feedbackId,
          subject: feedbackDraft.subject,
          message: feedbackDraft.message,
        }),
      });
      if (result.ok !== true) {
        throw new Error(t("피드백을 보내지 못했습니다"));
      }
      if (feedbackRequestIdRef.current === feedbackId) {
        feedbackRequestIdRef.current = null;
        setFeedbackDraft((current) =>
          current.subject === submittedDraft.subject &&
          current.message === submittedDraft.message
            ? { subject: "", message: "" }
            : current,
        );
        setFeedbackOpen(false);
      }
      setNotice(t("피드백을 보냈습니다"));
    } catch (error) {
      if (feedbackRequestIdRef.current === feedbackId) {
        setFeedbackError(errorMessage(error, t("피드백을 보내지 못했습니다")));
      }
    } finally {
      setFeedbackBusy(false);
    }
  }

  function summarizeNames(entries: Entry[]) {
    const names = entries.slice(0, 3).map((entry) => entry.name).join(", ");
    return entries.length > 3
      ? t("{names} 외 {count}개", { names, count: entries.length - 3 })
      : names;
  }

  // 확인하면 기다리지 않고 바로 치우고, 결과는 알림으로 알린다(#51). 실패하면 제자리에 돌아온다.
  function trashFromDialog(scopeId: string, entries: Entry[]) {
    const visible = shownEntries(scopeId);
    const ids = new Set(entries.map((entry) => entry.id));
    const first = visible.findIndex((entry) => ids.has(entry.id));
    // 지운 자리의 다음 항목, 없으면 앞 항목에서 키보드로 이어 간다.
    const neighbor = [
      ...visible.slice(first + 1),
      ...visible.slice(0, Math.max(0, first)).reverse(),
    ].find((entry) => !ids.has(entry.id));
    // 곧 사라질 아이콘으로 포커스를 되돌리지 않는다.
    dialogOpenerRef.current = null;
    closeDialog();
    void (entries.length === 1
      ? trashDraggedEntry(scopeId, entries[0])
      : trashDraggedEntries(scopeId, entries));
    focusAfterDelete(scopeId, neighbor?.id);
  }

  async function submitDialog() {
    if (!dialog || dialogBusy) return;
    if (dialog.kind === "create" ? !allowUpload : !allowEdit) return;
    if (dialog.kind === "delete") {
      trashFromDialog(dialog.scopeId, dialog.entries);
      return;
    }
    if (
      dialog.kind === "rename" &&
      dialog.entry.isFolder &&
      !confirmPreviewLifecycleChange(dialog.entry)
    ) {
      return;
    }
    if (
      dialog.kind === "rename" &&
      !dialog.entry.isFolder &&
      !confirmPreviewRenameTransition(dialog.entry.id, dialog.value.trim())
    ) {
      return;
    }
    setDialogBusy(true);
    try {
      const folderId = scopeFolderId(dialog.scopeId);
      if (dialog.kind === "create") {
        await apiJson(apiPath("/api/drive/mkdir"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ parentId: folderId, name: dialog.value }),
        });
        setNotice(
          t("‘{name}’ 폴더를 만들었습니다", { name: dialog.value.trim() }),
        );
      } else {
        const result = await apiJson<{ entry: Entry }>(apiPath("/api/drive/rename"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: dialog.entry.id,
            name: dialog.value,
            expectedVersion: dialog.entry.version,
          }),
        });
        const renamedName = result.entry?.name ?? dialog.value.trim();
        if (dialog.entry.isFolder) {
          if (result.entry.id !== dialog.entry.id) {
            closeWindowsContainingFolder(dialog.entry.id);
          } else {
            updateRenamedFolder(dialog.entry.id, {
              id: result.entry.id,
              name: renamedName,
            });
          }
        }
        let previewClosed = false;
        if (!dialog.entry.isFolder) {
          previewClosed = updatePreviewAfterRename(
            dialog.entry.id,
            result.entry,
          );
          if (
            result.entry.id !== dialog.entry.id &&
            previewOpenerRef.current?.entryId === dialog.entry.id
          ) {
            previewOpenerRef.current = null;
          }
        }
        if (!previewClosed) setNotice(t("이름을 바꿨습니다"));
      }
      const scopeId = dialog.scopeId;
      closeDialog();
      setContextMenu(null);
      setSelected(null);
      await refreshScope(scopeId);
    } catch (error) {
      if (
        dialog.kind === "rename" &&
        classifyMoveFailure(error) === "uncertain"
      ) {
        if (dialog.entry.isFolder) {
          closeWindowsContainingFolder(dialog.entry.id);
        }
        await refreshScope(dialog.scopeId, true);
      }
      setNotice(errorMessage(error, t("작업을 마치지 못했습니다")));
    } finally {
      setDialogBusy(false);
    }
  }

  async function logout() {
    if (!confirmPreviewDiscard()) return;
    if (activePreviewDiscardReason()) discardActivePreview();
    await fetch(apiPath("/api/presence"), {
      method: "DELETE",
      cache: "no-store",
      keepalive: true,
    }).catch(() => undefined);
    // 이 브라우저에 남긴 NEW 배지 기록(#16 C-2 — 키에 이메일이 들어 있다)을 지운다.
    clearNewBadgeStores();
    await fetch(apiPath("/api/auth"), { method: "DELETE" });
    router.replace("/");
    router.refresh();
  }

  // 폴더 아이콘 배지(#16 C-2)의 재료 — 그 폴더가 창으로 열려 있으면 창의 최신 목록,
  // 아니면 배지용으로 따로 받아 둔 목록.
  function badgeChildEntries(folderId: string): Entry[] {
    const open = deskWindows.find(
      (item) =>
        item.path.at(-1)?.id === folderId &&
        !item.data.loading &&
        !item.data.error,
    );
    return open ? open.data.entries : (badgeChildren[folderId]?.entries ?? []);
  }

  function renderCanvas(scopeId: string) {
    const data = scopeData(scopeId) ?? blankFolder(false);
    const isRoot = scopeId === ROOT_SCOPE;
    const setCanvasRef = (element: HTMLDivElement | null) => {
      if (isRoot) return;
      if (element) windowCanvasRefs.current.set(scopeId, element);
      else windowCanvasRefs.current.delete(scopeId);
    };
    const dimensions = isRoot ? null : planeDimensions(scopeId, data.entries);
    // 라벨 필터(#16 C-7) — 폴더 창에서만. 숨긴 항목은 자리(저장된 위치)를 비워 둘 뿐
    // 옮기지 않고, 끌어 고르기·키보드 이동·범위 선택에도 걸리지 않는다.
    const scopeItem = isRoot ? null : scopeWindow(scopeId);
    const visibleEntries = shownEntries(scopeId);
    // 정렬했거나 자세히 보는 중이면 그 순서대로, 아니면 함께 쓰는 자리에 그린다(#56·#57).
    const arrangement = arrangements.get(scopeId);
    const columns = arrangement?.columns ?? null;
    // 바탕화면의 칸에 다 놓지 못하면 아래로 이어지고, 그때만 스크롤한다.
    const rootOverflows =
      isRoot &&
      arrangement !== undefined &&
      arrangement.height > rootDesktopBounds.height;
    const visibleKeys = scopeItem?.labelFilter
      ? new Set(visibleEntries.map((entry) => entry.layoutKey))
      : null;
    // NEW 점의 기준(#16 C-2) — 바탕화면은 탭에서 처음, 창은 이 폴더를 처음 받은 순간의 기준.
    const newBaseline = isRoot
      ? (rootNewBaseline?.at ?? null)
      : (scopeItem?.newBaseline?.at ?? null);

    return (
      <div
        className={`${styles.iconCanvas} ${
          isRoot ? styles.rootCanvas : styles.windowCanvas
        } ${columns ? styles.detailsCanvas : ""} ${
          rootOverflows ? styles.rootScrolls : ""
        } ${dragOverScope === scopeId ? styles.dropActive : ""} ${
          dropTargetKey === `canvas:${scopeId}` ? styles.moveTargetCanvas : ""
        }`}
        data-canvas-scope={scopeId}
        data-canvas-folder={scopeFolderId(scopeId)}
        style={
          columns
            ? ({
                "--detail-columns": detailTemplate(columns),
                "--detail-width": `${columnsWidth(columns)}px`,
              } as CSSProperties)
            : undefined
        }
        onClick={() => {
          if (suppressedCanvasClickRef.current.delete(scopeId)) return;
          keyboardSelectionRef.current = null;
          setSelected(null);
          setContextMenu(null);
        }}
        onContextMenu={(event) => openContextMenu(event, scopeId)}
        onDragOver={(event) => {
          if (!allowUpload) return;
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setDragOverScope(scopeId);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragOverScope(null);
          }
        }}
        onDrop={(event) => {
          if (!allowUpload || data.loading) return;
          // 드롭 순간에 동기로 읽어야 한다 — 핸들러가 끝나면 items가 비워진다.
          const directoryRoots = droppedDirectoryEntries(event.dataTransfer);
          if (!directoryRoots && !event.dataTransfer.files.length) return;
          event.preventDefault();
          setDragOverScope(null);
          if (directoryRoots) {
            void uploadDroppedTree(directoryRoots, scopeId);
            return;
          }
          void uploadFiles(event.dataTransfer.files, scopeId);
        }}
        aria-label={isRoot ? t("공유 바탕화면") : t("폴더 내용")}
        aria-busy={data.loading}
      >
        {columns && scopeItem && (
          <DetailsHeader
            t={t}
            columns={columns}
            order={scopeItem.view.rows}
            onSort={(key) =>
              changeView(
                scopeId,
                withOrder(
                  scopeItem.view,
                  pressSortKey(scopeItem.view.rows, key),
                ),
              )
            }
          />
        )}
        <div
          ref={isRoot ? rootCanvasRef : setCanvasRef}
          className={styles.iconPlane}
          tabIndex={isRoot ? 0 : -1}
          data-keyboard-canvas={isRoot ? "root" : undefined}
          role={isRoot ? "group" : undefined}
          aria-label={isRoot ? t("공유 바탕화면 아이콘") : undefined}
          aria-keyshortcuts={
            isRoot ? "ArrowLeft ArrowRight ArrowUp ArrowDown" : undefined
          }
          style={
            columns && dimensions
              ? { height: dimensions.height + DETAILS_FREE_HEIGHT }
              : dimensions
                ? { width: dimensions.width, height: dimensions.height }
                : {
                    width: "100%",
                    height: rootOverflows ? arrangement.height : "100%",
                  }
          }
          onPointerDown={(event) =>
            startSelectionRectangle(event, scopeId, visibleEntries)
          }
          onKeyDown={(event) => {
            if (isRoot) {
              moveRootPlaneSelectionWithKeyboard(event, visibleEntries);
            }
          }}
        >
          {(arrangement?.entries ?? data.entries).map((entry, index) => {
          if (visibleKeys && !visibleKeys.has(entry.layoutKey)) return null;
          const position = boxFor(scopeId, entry, index);
          const key = `${scopeId}:${entry.layoutKey}`;
          const moving = movingEntryIdsRef.current.has(entry.id);
          const active =
            selected?.scopeId === scopeId &&
            selected.layoutKeys.includes(entry.layoutKey);
          const style = (
            columns
              ? { top: position.y }
              : { left: position.x, top: position.y }
          ) as CSSProperties;
          const cellsId = `cells-${scopeId}-${entry.layoutKey}`;
          const isNew = isNewEntry(entry, newBaseline, ownUploads);
          const newCount =
            entry.isFolder && newBadges
              ? countNewEntries(
                  badgeChildEntries(entry.id),
                  folderSeenAt(newBadges, entry.id),
                  ownUploads,
                )
              : 0;
          const newCountText = newBadgeText(newCount);
          // 파일 라벨 색(#16 C-7) — 폴더는 아이콘 자체가 그 색이라 띠를 따로 두지 않는다.
          const fileLabel = entry.isFolder
            ? null
            : (folderColors[entry.layoutKey] ?? null);
          return (
            <div
              key={entry.layoutKey}
              className={`${styles.desktopIcon} ${
                columns ? styles.detailRow : ""
              } ${active ? styles.iconSelected : ""} ${
                savingPositions.has(key) || moving ? styles.iconSaving : ""
              } ${draggingKeys.has(key) ? styles.iconDragging : ""} ${
                entry.isFolder &&
                dropTargetKey === `icon:${scopeId}:${entry.id}`
                  ? styles.dropTargetIcon
                  : ""
              }`}
              style={style}
              data-drop-folder={entry.isFolder ? entry.id : undefined}
              data-drop-scope={entry.isFolder ? scopeId : undefined}
              data-desktop-entry="true"
              onClick={(event) => event.stopPropagation()}
              onContextMenu={(event) => openContextMenu(event, scopeId, entry)}
            >
              <button
                type="button"
                className={styles.iconMain}
                title={entry.name}
                aria-label={`${entry.isFolder ? t("폴더") : t("파일")} ${entry.name}${
                  fileLabel
                    ? `, ${t("라벨 색")} ${t(FOLDER_COLOR_LABELS[fileLabel])}`
                    : ""
                }${
                  newCountText
                    ? `, ${t("새 파일 {count}개", { count: newCount })}`
                    : isNew
                      ? `, ${t("새 파일")}`
                      : ""
                }`}
                aria-pressed={active}
                aria-busy={savingPositions.has(key) || moving}
                aria-describedby={columns ? cellsId : undefined}
                data-entry-id={entry.id}
                disabled={moving}
                onPointerDown={(event) =>
                  startIconDrag(event, scopeId, entry, index)
                }
                onClick={(event) => {
                  event.stopPropagation();
                  if (suppressedClickRef.current.has(key)) return;
                  if (window.matchMedia("(pointer: coarse)").matches) {
                    activateEntry(entry, scopeId, event.currentTarget);
                  } else {
                    selectIconFromClick(
                      scopeId,
                      visibleEntries,
                      entry.layoutKey,
                      event.ctrlKey || event.metaKey,
                      event.shiftKey,
                    );
                    const sidePreviewOpened = syncFolderSidePreview(
                      scopeId,
                      entry,
                    );
                    if (sidePreviewOpened) focusFolderSidePreview(scopeId);
                    else event.currentTarget.focus();
                    setContextMenu(null);
                  }
                }}
                onDoubleClick={(event) => {
                  event.stopPropagation();
                  if (!suppressedClickRef.current.has(key)) {
                    activateEntry(entry, scopeId, event.currentTarget);
                  }
                }}
                onKeyDown={(event) => {
                  if (
                    moveIconSelectionWithKeyboard(
                      event,
                      scopeId,
                      visibleEntries,
                      entry,
                    )
                  ) {
                    return;
                  }
                  if (event.key === "Enter") {
                    event.preventDefault();
                    activateEntry(entry, scopeId, event.currentTarget);
                  }
                  handleEntryShortcut(event, scopeId, entry);
                }}
              >
                <span
                  className={columns ? styles.detailName : styles.iconLabel}
                >
                <span className={styles.iconGlyph}>
                  <EntryThumbnail
                    entry={entry}
                    size={columns ? 20 : 54}
                    folderColor={
                      entry.isFolder
                        ? (folderColors[entry.layoutKey] ?? null)
                        : null
                    }
                    shared={
                      scopeId === ROOT_SCOPE && publicFolderIdSet.has(entry.id)
                    }
                  />
                  {/* 안 본 새 파일(#16 C-2): 파일은 모서리 amber 점, 폴더는 개수 배지 */}
                  {isNew && (
                    <span className={styles.newDot} aria-hidden="true" />
                  )}
                  {newCountText && (
                    <span className={styles.newCount} aria-hidden="true">
                      {newCountText}
                    </span>
                  )}
                  {fileLabel && (
                    <span
                      className={styles.colorLabel}
                      data-color={fileLabel}
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span className={styles.iconName}>{entry.name}</span>
                </span>
                {columns && (
                  <DetailCells
                    id={cellsId}
                    locale={locale}
                    entry={entry}
                    columns={columns}
                    uploader={uploaderName(data, entry)}
                  />
                )}
              </button>
              {!entry.isFolder && (
                <button
                  type="button"
                  className={styles.iconDownload}
                  title={t("원본 내려받기")}
                  aria-label={t("{name} 원본 내려받기", { name: entry.name })}
                  disabled={moving}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    downloadEntry(entry);
                  }}
                >
                  ↓
                </button>
              )}
              <button
                type="button"
                className={styles.iconMore}
                aria-label={t("{name} 메뉴", { name: entry.name })}
                disabled={moving}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => openContextMenu(event, scopeId, entry)}
              >
                ···
              </button>
            </div>
          );
          })}
          {selectionRectangle?.scopeId === scopeId && (
            <div
              className={styles.selectionRectangle}
              data-testid={`selection-rectangle-${scopeId}`}
              style={{
                left: selectionRectangle.x,
                top: selectionRectangle.y,
                width: selectionRectangle.width,
                height: selectionRectangle.height,
              }}
              aria-hidden="true"
            />
          )}
        </div>

        {data.loading && data.entries.length === 0 && (
          <div className={styles.canvasMessage} role="status">
            <span className={styles.loadingPixels} aria-hidden="true">
              ▪ ▪ ▫
            </span>
            <strong>{isRoot ? t("책상 정리 중") : t("폴더 여는 중")}</strong>
            <span>{t("잠시만 기다려 주세요")}</span>
          </div>
        )}

        {!data.loading && data.error && (
          <div className={styles.canvasMessage} role="alert">
            <span className={styles.brokenPaper} aria-hidden="true" />
            <strong>{t("불러오지 못했어요")}</strong>
            <span>{t(data.error)}</span>
            <button type="button" onClick={() => void refreshScope(scopeId)}>
              {t("다시 시도")}
            </button>
          </div>
        )}

        {(data.stale || data.layoutError) && (
          <div className={styles.layoutWarning} role="status">
            {data.stale
              ? t("연결이 끊겨 마지막으로 본 목록입니다")
              : t("공유 배치를 불러오지 못해 자동으로 정렬했습니다")}
          </div>
        )}

        {dragOverScope === scopeId && (
          <div className={styles.dropOverlay}>
            <strong>{t("여기에 놓아 주세요")}</strong>
            <span>
              {t("{target}에 업로드합니다", {
                target: isRoot ? t("공유 바탕화면") : t("이 폴더"),
              })}
            </span>
          </div>
        )}
      </div>
    );
  }

  const renderViewMenu = (scopeId: string) => (
    <ViewMenu
      t={t}
      view={viewOf(scopeId)}
      onChange={(view) => changeView(scopeId, view)}
      onOpenDetails={scopeId === ROOT_SCOPE ? openDesktopDetails : undefined}
      layout={sharedLayoutActions(scopeId)}
    />
  );

  // 지금 떠 있는 알림이 말하는 그 변경.
  const noticeUndo = layoutUndos.find((undo) => undo.notice === notice);
  const contextMenuBatch = contextMenu?.entry
    ? selectedBatch(contextMenu.scopeId, contextMenu.entry)
    : [];
  const activeSelections = selected ? selectedEntries(selected.scopeId) : [];
  const downloadSummary = downloadQueueSummary(downloadItems);
  const sentUploadBytes = (id: string) =>
    activeTransfers.find((transfer) => transfer.id === id)?.transferred ?? 0;
  const uploadProgress = uploadSummary(uploadItems, sentUploadBytes);
  const previewReadOnlyReason = previewWindow
    ? previewTextReadOnlyReason(previewWindow, allowEdit)
    : null;
  const topManagedWindowZ = Math.max(
    0,
    ...deskWindows
      .filter((item) => !item.minimized)
      .map((item) => item.z),
    searchWindow && !searchWindow.minimized ? searchWindow.z : 0,
    trashWindow && !trashWindow.minimized ? trashWindow.z : 0,
    previewWindow && !previewWindow.minimized ? previewWindow.z : 0,
    folderNoteWindow && !folderNoteWindow.minimized
      ? folderNoteWindow.z
      : 0,
    quickLinkWindow && !quickLinkWindow.minimized ? quickLinkWindow.z : 0,
    shareLinksWindow && !shareLinksWindow.minimized
      ? shareLinksWindow.z
      : 0,
    deskImportWindow && !deskImportWindow.minimized
      ? deskImportWindow.z
      : 0,
    recentWindow && !recentWindow.minimized ? recentWindow.z : 0,
    chatWindow && !chatWindow.minimized ? chatWindow.z : 0,
  );

  // 창 제목줄·빈 곳·버튼을 눌러 초점이 미리보기나 아이콘을 떠나도 키가 계속 먹게,
  // 아무도 쓰지 않은 키는 맨 앞 창이 받는다(#45). 전체 선택과 고른 것 지우기도 여기서 한다(#51).
  const handleUnclaimedKey = useEffectEvent((event: KeyboardEvent) => {
    if (
      narrow ||
      event.defaultPrevented ||
      event.altKey ||
      shouldIgnoreDesktopSelectionKeydown(event.target) ||
      contextMenu ||
      document.querySelector('[aria-modal="true"]')
    ) {
      return;
    }
    const target = event.target as HTMLElement;
    const inside = (area: Element | null | undefined) =>
      target === document.body || Boolean(area?.contains(target));
    if (
      previewWindow &&
      !previewWindow.minimized &&
      previewWindow.z === topManagedWindowZ
    ) {
      // 영상의 재생 막대를 만지는 중이면 방향키는 되감기·빨리감기다.
      if (!inside(previewRef.current) || target.closest("video, audio")) return;
      if (previewWindow.kind !== "image" && previewWindow.kind !== "video") return;
      if (!isDesktopArrowKey(event.key)) return;
      event.preventDefault();
      movePreviewWindowEntry(event.key);
      return;
    }
    const topWindow = deskWindows.find(
      (value) => !value.minimized && value.z === topManagedWindowZ,
    );
    const item =
      topWindow &&
      inside(document.querySelector(`[data-folder-window="${topWindow.id}"]`))
        ? topWindow
        : null;
    // 바탕화면은 그 위를 눌렀거나, 열린 창이 하나도 없을 때 받는다.
    const onRoot =
      rootCanvasRef.current?.contains(target) ||
      (target === document.body && topManagedWindowZ === 0);
    const scopeId = item?.id ?? (onRoot ? ROOT_SCOPE : null);
    if (!scopeId) return;
    const entries = shownEntries(scopeId);

    if (
      (event.ctrlKey || event.metaKey) &&
      !event.shiftKey &&
      event.key.toLowerCase() === "a"
    ) {
      event.preventDefault();
      const layoutKeys = entries.map((entry) => entry.layoutKey);
      applyKeyboardSelection(scopeId, {
        selectedLayoutKeys: layoutKeys,
        anchorLayoutKey: layoutKeys[0] ?? null,
        focusLayoutKey: layoutKeys[0] ?? null,
      });
      return;
    }
    if (isDesktopArrowKey(event.key)) {
      const previewed = item && sidePreviewEntryOf(item);
      if (previewed && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        moveFolderSidePreview(item, previewed, event.key);
      } else {
        moveSelectionWithKeyboard(event, scopeId, entries);
      }
      return;
    }
    // 아이콘에 딸린 ↓·메뉴 단추에 초점이 있으면 그 아이콘에서 누른 것과 같다.
    const iconId = target
      .closest("[data-desktop-entry]")
      ?.querySelector<HTMLElement>("[data-entry-id]")?.dataset.entryId;
    const focused =
      entries.find((entry) => entry.id === iconId) ??
      selectedEntries(scopeId).at(-1);
    if (focused) handleEntryShortcut(event, scopeId, focused);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleUnclaimedKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // 좁은 화면에서는 자유 배치 캔버스 대신 세로 목록을 쓴다. 데스크탑은 1280x720
  // 논리 좌표를 화면에 맞춰 축소하는데, 세로 모바일에서는 그 배율이 0.3까지
  // 떨어져 글자를 읽을 수 없다. 훅 순서를 지키려고 모든 훅 뒤에서 갈라진다.
  if (narrow) {
    return (
      <MobileFilesView
        locale={locale}
        userEmail={userEmail}
        rootId={ROOT_ID}
        allowUpload={allowUpload}
        allowEdit={allowEdit}
        isGuest={isGuest}
        adminHref={adminHref}
      />
    );
  }

  return (
    <main
      className={styles.viewport}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        className={styles.desktop}
        data-testid="scaled-desktop-stage"
        data-desk
        data-ui-scale={uiScale.toFixed(4)}
        style={{
          width: logicalViewport.width,
          height: logicalViewport.height,
          transform: `scale(${uiScale})`,
        }}
      >
      <div
        className={`${styles.wallpaper} ${styles.deskWallpaper}`}
        style={{ backgroundImage: `url(${wallpaper.src})` }}
        aria-hidden="true"
      >
        {wallpaper.scene && (
          <AnimatedWallpaper
            key={wallpaper.id}
            src={wallpaper.src}
            scene={wallpaper.scene}
          />
        )}
      </div>

      <header className={styles.topBar}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <strong>ShareDesk</strong>
          <span className={styles.desktopLabel}>{t("공유 바탕화면")}</span>
          {/* 새 버전 알림은 로고 옆에서 — 트레이가 아니라 여기다. 누르면
              업데이트 창이 열린다(자동 업데이트 중에도 즉시 실행 가능). */}
          {isAdmin && updateAvailable && (
            <button
              type="button"
              className={styles.brandUpdate}
              aria-haspopup="dialog"
              aria-label={t("업데이트, 새 버전 {version} 있음", {
                version: updateStatus?.latestVersion ?? "",
              })}
              title={t("업데이트, 새 버전 {version} 있음", {
                version: updateStatus?.latestVersion ?? "",
              })}
              onClick={(event) => openUpdatePanel(event.currentTarget)}
            >
              <span aria-hidden="true">★</span>
              <span>{t("새 버전")}</span>
            </button>
          )}
        </div>
        {allowMemberLocale && (
          <LanguageMenu
            locale={locale}
            wrapperClassName={styles.languageArea}
            className={styles.connection}
            menuClassName={`${styles.contextMenu} ${styles.languageMenu}`}
            itemClassName={styles.menuItem}
          />
        )}
        <div className={styles.presenceArea}>
          <button
            type="button"
            className={styles.connection}
            aria-expanded={presence.open}
            aria-controls="presence-panel"
            onClick={() => {
              setPresence((current) => ({ ...current, open: !current.open }));
              if (!presence.open) void readPresence();
            }}
          >
            <span
              className={`${styles.liveDot} ${
                presence.error ? styles.liveDotError : ""
              }`}
              aria-hidden="true"
            />
            <span>
              {presence.error
                ? t("접속 확인 실패")
                : presence.count > 0
                  ? t("접속자 · {count}명", { count: presence.count })
                  : presence.loading
                    ? t("접속 인원 확인 중")
                    : t("현재 접속자 없음")}
            </span>
          </button>
          {presence.open && (
            <div
              id="presence-panel"
              className={styles.presencePanel}
              role="status"
            >
              <strong>{t("현재 접속 인원")}</strong>
              {presence.error ? (
                <>
                  <p>{t(presence.error)}</p>
                  <button type="button" onClick={() => void refreshPresence()}>
                    {t("다시 확인")}
                  </button>
                </>
              ) : presence.members.length > 0 ? (
                <ul>
                  {presence.members.map((member, index) => (
                    <li
                      className={styles.presenceMember}
                      key={`${member.name}:${index}`}
                    >
                      <div className={styles.memberHeading}>
                        <span className={styles.memberDot} aria-hidden="true" />
                        <span title={member.name}>{member.name}</span>
                        {member.isSelf && <em>{t("나")}</em>}
                      </div>
                      {member.transfers.length > 0 && (
                        <div className={styles.memberTransfers}>
                          <span>
                            {t("올리는 중 {count}개", {
                              count: member.transfers.filter(
                                (item) => item.kind === "upload",
                              ).length,
                            })}
                            {" · "}
                            {t("받는 중 {count}개", {
                              count: member.transfers.filter(
                                (item) => item.kind === "download",
                              ).length,
                            })}
                          </span>
                          {member.transfers.map((transfer) => (
                            <div className={styles.transferRow} key={transfer.id}>
                              <span aria-hidden="true">
                                {transfer.kind === "upload" ? "↑" : "↓"}
                              </span>
                              <span title={transfer.name}>{transfer.name}</span>
                              <span>{transferProgressText(transfer)}</span>
                              {transfer.total !== null && transfer.total > 0 && (
                                <progress
                                  value={transfer.transferred}
                                  max={transfer.total}
                                  aria-label={t("{name} 진행률", {
                                    name: transfer.name,
                                  })}
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  {presence.loading
                    ? t("확인하고 있습니다")
                    : t("접속 중인 사람이 없습니다")}
                </p>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          className={`${styles.connection} ${styles.refreshButton}`}
          aria-label={t("새로고침")}
          title={t("새로고침")}
          aria-busy={refreshing}
          disabled={refreshing}
          onClick={() => void refreshAll()}
        >
          <span className={styles.refreshGlyph} aria-hidden="true">
            ↻
          </span>
        </button>
      </header>

      {renderCanvas(ROOT_SCOPE)}

      {deskWindows.map((item) => {
        if (item.minimized) return null;
        const currentFolder = item.path.at(-1);
        const active = item.z === topManagedWindowZ;
        const chosen = selectedEntries(item.id);
        const addressState = addressStates[item.id] ?? {
          value: folderAddress(item.path),
          busy: false,
          error: null,
        };
        // 라벨 필터(#16 C-7) — 보이는 항목만 세고 옆 미리보기도 그 안에서 넘긴다. 칩은 이 폴더의
        // 파일 라벨 색만(색 입힌 하위 폴더만 있으면 줄이 생기지 않는다), 고른 색은 비어도 남긴다.
        const labelFilter = item.labelFilter;
        const visibleEntries = windowVisibleEntries(item);
        const labelColors = labelColorsInUse(
          item.data.entries,
          folderColors,
          labelFilter,
        );
        const shownCount = visibleEntries.length;
        const sidePreviewEntries = item.sidePreviewLayoutKey
          ? previewFiles(item.id).ordered
          : [];
        const sidePreviewEntry = item.sidePreviewLayoutKey
          ? sidePreviewEntries.find(
              (entry) => entry.layoutKey === item.sidePreviewLayoutKey,
            ) ?? null
          : null;
        const sidePreviewIndex = sidePreviewEntry
          ? sidePreviewEntries.findIndex(
              (entry) => entry.layoutKey === sidePreviewEntry.layoutKey,
            )
          : -1;
        return (
          <section
            key={item.id}
            className={`${styles.folderWindow} ${
              active ? styles.activeWindow : ""
            } ${item.maximized ? styles.maximizedWindow : ""} ${
              labelColors.length > 0 ? styles.folderWindowWithLabels : ""
            }`}
            style={{
              left: item.x,
              top: item.y,
              width: item.width,
              height: item.height,
              zIndex: item.z,
            }}
            data-folder-window={item.id}
            aria-label={t("{name} 창", { name: currentFolder?.name ?? t("폴더") })}
            onPointerDown={() => focusWindow(item.id)}
          >
            <div
              className={styles.windowTitlebar}
              onPointerDown={(event) => {
                enterWindow(item.id);
                moveWindow(event, item.maximized, ({ x, y }) =>
                  placeDeskWindow(item.id, { x, y }),
                );
              }}
              onDoubleClick={(event) => {
                if (!(event.target as HTMLElement).closest("button")) {
                  toggleMaximize(item);
                }
              }}
            >
              <span className={styles.miniFolder} aria-hidden="true" />
              <strong>{currentFolder?.name ?? t("폴더")}</strong>
              {item.data.loading && (
                <span className={styles.titleLoading}>{t("여는 중")}</span>
              )}
              <div className={styles.windowControls}>
                <button
                  type="button"
                  aria-label={t("최소화")}
                  onClick={() =>
                    setDeskWindows((current) =>
                      current.map((value) =>
                        value.id === item.id
                          ? { ...value, minimized: true }
                          : value,
                      ),
                    )
                  }
                >
                  <span className={styles.minimizeGlyph} />
                </button>
                <button
                  type="button"
                  aria-label={item.maximized ? t("복원") : t("최대화")}
                  onClick={() => toggleMaximize(item)}
                >
                  <span className={styles.maximizeGlyph} />
                </button>
                <button
                  type="button"
                  aria-label={t("닫기")}
                  className={styles.closeButton}
                  onClick={() => closeWindow(item.id)}
                >
                  <span className={styles.closeGlyph} />
                </button>
              </div>
            </div>

            <div className={styles.windowToolbar}>
              <button
                type="button"
                className={styles.pixelButton}
                disabled={item.path.length <= 1}
                aria-label={t("뒤로")}
                onClick={() => navigateWindow(item.id, item.path.length - 2)}
              >
                ←
              </button>
              <form
                className={styles.addressBar}
                aria-label={t("폴더 주소")}
                onSubmit={(event) => {
                  event.preventDefault();
                  void navigateAddress(item.id);
                }}
              >
                <input
                  data-testid={`folder-address-${item.id}`}
                  aria-label={t("폴더 주소 입력")}
                  aria-invalid={addressState.error ? true : undefined}
                  value={addressState.value}
                  disabled={addressState.busy}
                  spellCheck={false}
                  onChange={(event) =>
                    setAddressStates((current) => ({
                      ...current,
                      [item.id]: {
                        value: event.target.value,
                        busy: false,
                        error: null,
                      },
                    }))
                  }
                />
                {addressState.error && (
                  <span className={styles.addressError} role="alert">
                    {addressState.error}
                  </span>
                )}
              </form>
              <form
                className={styles.folderSearch}
                role="search"
                aria-label={t("{name} 안에서 검색", {
                  name: currentFolder?.name ?? t("이 폴더"),
                })}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!currentFolder) return;
                  void runSearch(
                    folderSearchQueries[item.id] ?? "",
                    currentFolder.id,
                    item.path,
                  );
                }}
              >
                <input
                  type="search"
                  data-testid={`folder-search-${item.id}`}
                  value={folderSearchQueries[item.id] ?? ""}
                  placeholder={t("이 폴더 검색")}
                  aria-label={t("이 폴더와 하위 폴더 검색어")}
                  spellCheck={false}
                  onChange={(event) =>
                    setFolderSearchQueries((current) => ({
                      ...current,
                      [item.id]: event.target.value,
                    }))
                  }
                />
                <button type="submit">{t("검색")}</button>
              </form>
              <button
                type="button"
                className={styles.toolbarAction}
                data-view-menu-button={item.id}
                aria-haspopup="menu"
                aria-expanded={
                  contextMenu?.viewOnly === true &&
                  contextMenu.scopeId === item.id
                }
                onClick={(event) =>
                  toggleViewMenu(item.id, event.currentTarget)
                }
              >
                {t("보기·정렬")}
              </button>
              {allowUpload && (
                <button
                  type="button"
                  className={styles.toolbarAction}
                  disabled={item.data.loading}
                  onClick={(event) =>
                    openDialog(
                      { kind: "create", scopeId: item.id, value: "" },
                      event.currentTarget,
                    )
                  }
                >
                  {t("+ 폴더")}
                </button>
              )}
              <button
                type="button"
                className={`${styles.toolbarAction} ${styles.folderNoteButton}`}
                data-testid={`folder-note-${item.id}`}
                onClick={() => void openFolderNote(item)}
              >
                <span className={styles.folderNoteGlyph} aria-hidden="true" />
                {t("폴더 메모")}
              </button>
            </div>

            {labelColors.length > 0 && (
              <div
                className={styles.labelFilterRow}
                role="group"
                aria-label={t("라벨로 거르기")}
                data-testid={`label-filter-${item.id}`}
              >
                <span className={styles.labelFilterTitle} aria-hidden="true">
                  {t("라벨로 거르기")}
                </span>
                <button
                  type="button"
                  className={styles.labelChip}
                  aria-pressed={labelFilter === null}
                  onClick={() => pressLabelFilter(item.id, null)}
                >
                  {t("모두")}
                </button>
                {labelColors.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={styles.labelChip}
                    aria-pressed={labelFilter === color}
                    onClick={() => pressLabelFilter(item.id, color)}
                  >
                    <span
                      className={styles.labelChipSwatch}
                      data-color={color}
                      aria-hidden="true"
                    />
                    {t(FOLDER_COLOR_LABELS[color])}
                  </button>
                ))}
              </div>
            )}

            <div
              className={`${styles.windowBody} ${
                sidePreviewEntry ? styles.windowBodyWithPreview : ""
              }`}
              style={
                sidePreviewWidth
                  ? ({
                      "--side-preview-width": `${sidePreviewWidth}px`,
                    } as CSSProperties)
                  : undefined
              }
            >
              {renderCanvas(item.id)}
              {sidePreviewEntry && (
                <aside
                  className={styles.folderSidePreview}
                  data-folder-side-preview={item.id}
                  tabIndex={0}
                  aria-label={t("{name} 폴더 미리보기", {
                    name: sidePreviewEntry.name,
                  })}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.preventDefault();
                      event.stopPropagation();
                      closeFolderSidePreview(item.id, sidePreviewEntry);
                    }
                    if (event.target !== event.currentTarget) return;
                    handleEntryShortcut(event, item.id, sidePreviewEntry);
                    if (event.key === "Enter") {
                      event.preventDefault();
                      event.stopPropagation();
                      openPreview(
                        sidePreviewEntry,
                        { element: event.currentTarget, scopeId: item.id },
                        item.id,
                      );
                    }
                  }}
                >
                  <header className={styles.folderSidePreviewHeader}>
                    <EntryThumbnail entry={sidePreviewEntry} size={18} />
                    <strong title={sidePreviewEntry.name}>
                      {sidePreviewEntry.name}
                    </strong>
                    <button
                      type="button"
                      title={t("원본 내려받기")}
                      aria-label={t("원본 내려받기")}
                      onClick={() => downloadEntry(sidePreviewEntry)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={t("이전 파일")}
                      aria-keyshortcuts="ArrowLeft"
                      disabled={sidePreviewIndex <= 0}
                      onClick={() =>
                        moveFolderSidePreview(item, sidePreviewEntry, "ArrowLeft")
                      }
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      aria-label={t("다음 파일")}
                      aria-keyshortcuts="ArrowRight"
                      disabled={
                        sidePreviewIndex < 0 ||
                        sidePreviewIndex >= sidePreviewEntries.length - 1
                      }
                      onClick={() =>
                        moveFolderSidePreview(item, sidePreviewEntry, "ArrowRight")
                      }
                    >
                      →
                    </button>
                    <button
                      type="button"
                      aria-label={t("폴더 미리보기 닫기")}
                      onClick={() =>
                        closeFolderSidePreview(item.id, sidePreviewEntry)
                      }
                    >
                      ×
                    </button>
                  </header>
                  <div className={styles.folderSidePreviewBody}>
                    {/* 원본 크기와 무관하게 폴더 미리보기 영역에 맞춘다. */}
                    {previewKindOf(sidePreviewEntry) === "image" ? (
                      <SidePreviewImage
                        key={`${sidePreviewEntry.id}:${sidePreviewEntry.modifiedAt}`}
                        entry={sidePreviewEntry}
                        originalSrc={previewUrl(sidePreviewEntry)}
                        nearby={folderImagePreviewEntries(
                          nearbyFolderImages(
                            sidePreviewEntries,
                            sidePreviewIndex,
                            SIDE_PREVIEW_NEARBY,
                          ),
                        )}
                      />
                    ) : (
                      <EntryThumbnail entry={sidePreviewEntry} size={160} />
                    )}
                  </div>
                  <footer className={styles.folderSidePreviewStatus}>
                    <span>
                      {sidePreviewIndex + 1} / {sidePreviewEntries.length}
                    </span>
                    <span>{t(formatSize(sidePreviewEntry.size))}</span>
                  </footer>
                </aside>
              )}
              {sidePreviewEntry && (
                <SidePreviewResizer
                  label={t("미리보기 너비 조절")}
                  onCommit={selectSidePreviewWidth}
                />
              )}
            </div>

            <footer className={styles.windowStatus}>
              <span>
                {t("{count}개 항목", { count: shownCount })}
                {/* 정렬해서 보는 중이면 함께 쓰는 자리가 아니라는 것이 늘 보이게 한다(#56). */}
                {!item.view.details && item.view.icons
                  ? ` · ${t(SORT_LABELS[item.view.icons.key])} ${
                      item.view.icons.descending ? "▼" : "▲"
                    }`
                  : ""}
              </span>
              {chosen.length > 0 ? (
                <span className={styles.selectedMeta}>
                  {chosen.length === 1
                    ? `${chosen[0].name} · ${t(formatSize(chosen[0].size))} · ${formatDateTime(chosen[0].modifiedAt) || t("수정일 없음")}`
                    : t("{count}개 항목 선택", {
                        count: chosen.length,
                      })}
                </span>
              ) : null}
            </footer>
            {!item.maximized && (
              <ResizeEdges
                onStart={(event, edge) =>
                  resizeWindow(event, edge, "folder", (rect) =>
                    placeDeskWindow(item.id, rect),
                  )
                }
              />
            )}
          </section>
        );
      })}

      {searchWindow && !searchWindow.minimized && (
        <section
          className={`${styles.folderWindow} ${styles.searchWindow} ${
            searchWindow.z === topManagedWindowZ ? styles.activeWindow : ""
          } ${searchWindow.maximized ? styles.utilityMaximized : ""}`}
          style={{
            ...(searchWindow.maximized
              ? {}
              : {
                  left: searchWindow.x,
                  top: searchWindow.y,
                  ...windowSizeStyle(sizeToOpen("search")),
                }),
            zIndex: searchWindow.z,
          }}
          aria-label={t("{query} 검색 결과 창", { query: searchWindow.query })}
          onPointerDown={focusSearchWindow}
        >
          <div
            className={styles.windowTitlebar}
            onPointerDown={(event) =>
              moveWindow(event, searchWindow.maximized, placeAt(setSearchWindow))
            }
          >
            <span className={styles.searchGlyph} aria-hidden="true" />
            <strong>
              {t("검색 결과 — {query}", { query: searchWindow.query })}
            </strong>
            {searchWindow.loading && (
              <span className={styles.titleLoading}>{t("찾는 중")}</span>
            )}
            <div className={styles.windowControls}>
              <button
                type="button"
                aria-label={t("최소화")}
                onClick={() =>
                  setSearchWindow((current) =>
                    current ? { ...current, minimized: true } : current,
                  )
                }
              >
                <span className={styles.minimizeGlyph} />
              </button>
              <button
                type="button"
                aria-label={searchWindow.maximized ? t("복원") : t("최대화")}
                onClick={() =>
                  setSearchWindow((current) =>
                    current
                      ? {
                          ...current,
                          maximized: !current.maximized,
                          z: ++zRef.current,
                        }
                      : current,
                  )
                }
              >
                <span className={styles.maximizeGlyph} />
              </button>
              <button
                type="button"
                aria-label={t("검색 결과 닫기")}
                className={styles.closeButton}
                onClick={closeSearchWindow}
              >
                <span className={styles.closeGlyph} />
              </button>
            </div>
          </div>

          <div className={`${styles.windowToolbar} ${styles.searchToolbar}`}>
            <span className={styles.virtualFolderBadge}>
              <span className={styles.miniFolder} aria-hidden="true" />
              {t("가상 검색결과")}
            </span>
            <span
              className={styles.searchScopePath}
              title={folderAddress(searchWindow.scopePath)}
            >
              {t("범위: {path} 및 하위 폴더", {
                path: folderAddress(searchWindow.scopePath),
              })}
            </span>
          </div>

          <div className={`${styles.windowBody} ${styles.searchWindowBody}`}>
            {searchWindow.loading ? (
              <div className={styles.canvasMessage} role="status">
                <span className={styles.loadingPixels} aria-hidden="true">
                  ▪ ▪ ▫
                </span>
                <strong>{t("파일 이름을 찾고 있어요")}</strong>
                <span>{t("폴더와 하위 폴더를 살펴보고 있습니다")}</span>
              </div>
            ) : searchWindow.error ? (
              <div className={styles.canvasMessage} role="alert">
                <span className={styles.brokenPaper} aria-hidden="true" />
                <strong>{t("검색하지 못했어요")}</strong>
                <span>{t(searchWindow.error)}</span>
                <button
                  type="button"
                  onClick={() =>
                    void runSearch(
                      searchWindow.query,
                      searchWindow.scopeFolderId,
                      searchWindow.scopePath,
                    )
                  }
                >
                  {t("다시 시도")}
                </button>
              </div>
            ) : searchWindow.results.length === 0 ? (
              <div className={styles.canvasMessage} role="status">
                <span className={styles.searchEmptyGlyph} aria-hidden="true">
                  ?
                </span>
                <strong>{t("검색 결과가 없습니다")}</strong>
                <span>{t("다른 파일 이름으로 찾아보세요")}</span>
              </div>
            ) : (
              <ul className={styles.searchResults}>
                {searchWindow.results.map((result) => (
                  <li
                    key={`${result.entry.id}:${result.path}`}
                    className={styles.searchResult}
                    onContextMenu={(event) =>
                      openSearchContextMenu(event, result)
                    }
                  >
                    <button
                      type="button"
                      className={styles.searchResultMain}
                      title={result.path}
                      onDoubleClick={(event) =>
                        openSearchResult(result, event.currentTarget)
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          openSearchResult(result, event.currentTarget);
                        }
                        if (
                          event.key === "ContextMenu" ||
                          (event.shiftKey && event.key === "F10")
                        ) {
                          event.preventDefault();
                          openSearchKeyboardMenu(event.currentTarget, result);
                        }
                      }}
                    >
                      <EntryThumbnail entry={result.entry} size={40} />
                      <span className={styles.searchResultText}>
                        <strong>{result.entry.name}</strong>
                        <span className={styles.searchResultPath}>
                          {result.path}
                        </span>
                      </span>
                    </button>
                    <div className={styles.searchResultActions}>
                      <button
                        type="button"
                        onClick={(event) =>
                          openSearchResult(result, event.currentTarget)
                        }
                      >
                        {result.entry.isFolder ? t("폴더 열기") : t("열기")}
                      </button>
                      {!result.entry.isFolder && (
                        <button
                          type="button"
                          onClick={() => downloadEntry(result.entry)}
                        >
                          {t("다운로드")}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openOriginalLocation(result)}
                      >
                        {t("원래 위치")}
                      </button>
                      <button
                        type="button"
                        className={styles.searchResultMore}
                        aria-label={t("{name} 검색 결과 메뉴", {
                          name: result.entry.name,
                        })}
                        onClick={(event) =>
                          openSearchContextMenu(event, result)
                        }
                      >
                        ···
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <footer className={styles.windowStatus}>
            <span>
              {t("{count}개 검색 결과", { count: searchWindow.results.length })}
            </span>
            <span>
              {searchWindow.truncated
                ? t("일부 결과만 표시했습니다")
                : t("{count}개 항목 확인", { count: searchWindow.explored })}
            </span>
          </footer>
          {!searchWindow.maximized && (
            <ResizeEdges
              onStart={(event, edge) =>
                resizeWindow(event, edge, "search", placeAt(setSearchWindow))
              }
            />
          )}
        </section>
      )}

      {trashWindow && !trashWindow.minimized && (
        <section
          className={`${styles.folderWindow} ${styles.trashWindow} ${
            trashWindow.z === topManagedWindowZ ? styles.activeWindow : ""
          } ${trashWindow.maximized ? styles.utilityMaximized : ""}`}
          style={{
            ...(trashWindow.maximized
              ? {}
              : {
                  left: trashWindow.x,
                  top: trashWindow.y,
                  ...windowSizeStyle(sizeToOpen("trash")),
                }),
            zIndex: trashWindow.z,
          }}
          aria-label={t("휴지통 창")}
          onPointerDown={focusTrashWindow}
        >
          <div
            className={styles.windowTitlebar}
            onPointerDown={(event) =>
              moveWindow(event, trashWindow.maximized, placeAt(setTrashWindow))
            }
          >
            <span className={styles.trashGlyph} aria-hidden="true" />
            <strong>{t("휴지통")}</strong>
            {trashWindow.loading && (
              <span className={styles.titleLoading}>{t("여는 중")}</span>
            )}
            <div className={styles.windowControls}>
              <button
                type="button"
                aria-label={t("최소화")}
                onClick={() =>
                  setTrashWindow((current) =>
                    current ? { ...current, minimized: true } : current,
                  )
                }
              >
                <span className={styles.minimizeGlyph} />
              </button>
              <button
                type="button"
                aria-label={trashWindow.maximized ? t("복원") : t("최대화")}
                onClick={() =>
                  setTrashWindow((current) =>
                    current
                      ? {
                          ...current,
                          maximized: !current.maximized,
                          z: ++zRef.current,
                        }
                      : current,
                  )
                }
              >
                <span className={styles.maximizeGlyph} />
              </button>
              <button
                type="button"
                aria-label={t("닫기")}
                className={styles.closeButton}
                onClick={() => setTrashWindow(null)}
              >
                <span className={styles.closeGlyph} />
              </button>
            </div>
          </div>

          <div className={styles.trashBody}>
            {trashWindow.error && (
              <p className={styles.trashMessage} role="alert">
                {t(trashWindow.error)}
              </p>
            )}
            {!trashWindow.error &&
              !trashWindow.loading &&
              trashWindow.entries.length === 0 && (
                <p className={styles.trashMessage}>
                  {t("휴지통이 비어 있어요.")}
                  <small>{t("삭제한 항목은 여기에 30일 동안 보관됩니다.")}</small>
                </p>
              )}
            <ul className={styles.trashList}>
              {trashWindow.entries.map((entry) => (
                <li key={entry.id} className={styles.trashRow}>
                  <PixelFileIcon entry={entry} size={30} />
                  <div className={styles.trashInfo}>
                    <span className={styles.trashName} title={entry.name}>
                      {entry.name}
                    </span>
                    <span className={styles.trashMeta}>
                      {t(formatSize(entry.size))} ·{" "}
                      {entry.trashedAt
                        ? t("{date} 삭제", {
                            date: formatDate(entry.trashedAt, dateLocale),
                          })
                        : t("휴지통 보관 중")}
                    </span>
                  </div>
                  {allowEdit && trashWindow.confirmId === entry.id ? (
                    <span className={styles.trashActions}>
                      <button
                        type="button"
                        className={styles.trashDanger}
                        disabled={trashWindow.busyId !== null}
                        onClick={() =>
                          void trashAction("purge", entry)
                        }
                      >
                        {t("삭제 확인")}
                      </button>
                      <button
                        type="button"
                        disabled={trashWindow.busyId !== null}
                        onClick={() =>
                          setTrashWindow((current) =>
                            current ? { ...current, confirmId: null } : current,
                          )
                        }
                      >
                        {t("취소")}
                      </button>
                    </span>
                  ) : allowEdit ? (
                    <span className={styles.trashActions}>
                      <button
                        type="button"
                        disabled={trashWindow.busyId !== null}
                        onClick={() => void trashAction("restore", entry)}
                      >
                        {trashWindow.busyId === entry.id ? "…" : t("복원")}
                      </button>
                      <button
                        type="button"
                        className={styles.trashDanger}
                        disabled={trashWindow.busyId !== null}
                        onClick={() =>
                          setTrashWindow((current) =>
                            current
                              ? { ...current, confirmId: entry.id }
                              : current,
                          )
                        }
                      >
                        {t("완전 삭제")}
                      </button>
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>

          <footer
            className={`${styles.windowStatus} ${styles.trashFooter}`}
          >
            <span className={styles.trashSummary}>
              {t("{count}개 항목 · 30일 후 자동 삭제", {
                count: trashWindow.entries.length,
              })}
            </span>
            {allowEdit &&
              trashWindow.entries.length > 0 &&
              (trashWindow.confirmId === "__empty__" ? (
                <span className={styles.trashActions}>
                  <button
                    type="button"
                    className={styles.trashDanger}
                    disabled={trashWindow.busyId !== null}
                    onClick={() => void trashAction("empty")}
                  >
                    {t("모두 삭제 확인")}
                  </button>
                  <button
                    type="button"
                    disabled={trashWindow.busyId !== null}
                    onClick={() =>
                      setTrashWindow((current) =>
                        current ? { ...current, confirmId: null } : current,
                      )
                    }
                  >
                    {t("취소")}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className={styles.trashDanger}
                  disabled={trashWindow.busyId !== null}
                  onClick={() =>
                    setTrashWindow((current) =>
                      current
                        ? { ...current, confirmId: "__empty__" }
                        : current,
                    )
                  }
                >
                  {t("비우기…")}
                </button>
              ))}
          </footer>
          {!trashWindow.maximized && (
            <ResizeEdges
              onStart={(event, edge) =>
                resizeWindow(event, edge, "trash", placeAt(setTrashWindow))
              }
            />
          )}
        </section>
      )}

      {previewWindow && !previewWindow.minimized && (
        <section
          ref={previewRef}
          className={`${styles.folderWindow} ${styles.previewWindow} ${
            previewWindow.z === topManagedWindowZ ? styles.activeWindow : ""
          } ${previewWindow.maximized ? styles.utilityMaximized : ""}`}
          style={{
            ...(previewWindow.maximized
              ? {}
              : {
                  left: previewWindow.x,
                  top: previewWindow.y,
                  ...windowSizeStyle(sizeToOpen("preview")),
                }),
            zIndex: previewWindow.z,
          }}
          role="dialog"
          aria-label={t("{name} 미리보기", { name: previewWindow.entry.name })}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            closePreview();
          }}
          onPointerDown={focusPreviewWindow}
        >
          <div
            className={styles.windowTitlebar}
            onPointerDown={(event) =>
              moveWindow(event, previewWindow.maximized, placeAt(setPreviewWindow))
            }
          >
            <EntryThumbnail entry={previewWindow.entry} size={16} />
            <strong className={styles.previewTitle}>
              {previewWindow.entry.name}
            </strong>
            <div className={styles.windowControls}>
              <button
                type="button"
                aria-label={t("최소화")}
                onClick={() =>
                  setPreviewWindow((current) =>
                    current ? { ...current, minimized: true } : current,
                  )
                }
              >
                <span className={styles.minimizeGlyph} />
              </button>
              <button
                type="button"
                aria-label={previewWindow.maximized ? t("복원") : t("최대화")}
                onClick={() =>
                  setPreviewWindow((current) =>
                    current
                      ? {
                          ...current,
                          maximized: !current.maximized,
                          z: ++zRef.current,
                        }
                      : current,
                  )
                }
              >
                <span className={styles.maximizeGlyph} />
              </button>
              <button
                type="button"
                aria-label={t("닫기")}
                data-preview-initial-focus
                className={styles.closeButton}
                onClick={closePreview}
              >
                <span className={styles.closeGlyph} />
              </button>
            </div>
          </div>

          <div
            className={`${styles.previewBody} ${
              previewWindow.kind === "text" ? styles.previewBodyText : ""
            }`}
          >
            {previewWindow.kind === "image" && (
              <div className={styles.previewImage}>
                <SidePreviewImage
                  key={`${previewWindow.entry.id}:${previewWindow.entry.modifiedAt}`}
                  entry={previewWindow.entry}
                  originalSrc={previewUrl(previewWindow.entry)}
                  nearby={previewWindowNearby()}
                  thenOriginal
                />
              </div>
            )}
            {previewWindow.kind === "video" && (
              <video
                src={previewUrl(previewWindow.entry)}
                controls
                className={styles.previewMedia}
              />
            )}
            {previewWindow.kind === "audio" && (
              <audio
                src={previewUrl(previewWindow.entry)}
                controls
                className={styles.previewAudio}
              />
            )}
            {previewWindow.kind === "pdf" && (
              <iframe
                src={previewUrl(previewWindow.entry)}
                title={previewWindow.entry.name}
                className={styles.previewFrame}
              />
            )}
            {previewWindow.kind === "text" &&
              (previewWindow.textLoading ? (
                <p className={styles.trashMessage} role="status">
                  {t("여는 중…")}
                </p>
              ) : previewWindow.textError ? (
                <p className={styles.trashMessage} role="alert">
                  {t(previewWindow.textError)}
                </p>
              ) : (
                <div className={styles.textEditor}>
                  {previewReadOnlyReason && (
                    <p className={styles.editorWarning} role="status">
                      {t(previewReadOnlyReason)}
                    </p>
                  )}
                  <textarea
                    className={styles.previewText}
                    aria-label={t("{name} 내용", {
                      name: previewWindow.entry.name,
                    })}
                    value={previewWindow.text ?? ""}
                    readOnly={!!previewReadOnlyReason}
                    onChange={(event) =>
                      setPreviewWindow((current) =>
                        current
                          ? {
                              ...current,
                              text: event.target.value,
                              textSaveError: null,
                              textConflict: false,
                            }
                          : current,
                      )
                    }
                  />
                  {previewWindow.textSaveError && (
                    <p
                      className={styles.editorWarning}
                      role={previewWindow.textConflict ? "alert" : "status"}
                    >
                      {previewWindow.textSaveError}
                    </p>
                  )}
                </div>
              ))}
          </div>

          <footer className={styles.windowStatus}>
            <span>
              {t(formatSize(previewWindow.entry.size))} ·{" "}
              {t(formatDate(previewWindow.entry.modifiedAt, dateLocale))}
            </span>
            <span className={styles.previewActions}>
              {previewWindow.kind === "text" && (
                <button
                  type="button"
                  className={styles.editorSave}
                  disabled={
                    previewWindow.textLoading ||
                    previewWindow.textSaving ||
                    !!previewWindow.textError ||
                    !!previewReadOnlyReason ||
                    previewWindow.text === previewWindow.originalText
                  }
                  onClick={() => void savePreviewText()}
                >
                  {previewWindow.textSaving ? t("저장 중…") : t("저장")}
                </button>
              )}
              <button
                type="button"
                className={styles.previewDownload}
                onClick={() => downloadEntry(previewWindow.entry)}
              >
                {t("↓ 다운로드")}
              </button>
            </span>
          </footer>
          {!previewWindow.maximized && (
            <ResizeEdges
              onStart={(event, edge) =>
                resizeWindow(event, edge, "preview", placeAt(setPreviewWindow))
              }
            />
          )}
        </section>
      )}

      {folderNoteWindow && !folderNoteWindow.minimized && (
        <section
          className={`${styles.folderWindow} ${styles.noteWindow} ${
            folderNoteWindow.z === topManagedWindowZ ? styles.activeWindow : ""
          } ${folderNoteWindow.maximized ? styles.utilityMaximized : ""}`}
          style={{
            ...(folderNoteWindow.maximized
              ? {}
              : {
                  left: folderNoteWindow.x,
                  top: folderNoteWindow.y,
                  ...windowSizeStyle(sizeToOpen("note")),
                }),
            zIndex: folderNoteWindow.z,
          }}
          role="dialog"
          aria-label={t("{name} 폴더 메모", {
            name: folderNoteWindow.folderName,
          })}
          data-testid="folder-note-window"
          onPointerDown={focusFolderNoteWindow}
        >
          <div
            className={styles.windowTitlebar}
            onPointerDown={(event) =>
              moveWindow(event, folderNoteWindow.maximized, placeAt(setFolderNoteWindow))
            }
          >
            <span className={styles.folderNoteGlyph} aria-hidden="true" />
            <strong>
              {t("{name} · 폴더 메모", { name: folderNoteWindow.folderName })}
            </strong>
            <div className={styles.windowControls}>
              <button
                type="button"
                aria-label={t("최소화")}
                onClick={() =>
                  setFolderNoteWindow((current) =>
                    current ? { ...current, minimized: true } : current,
                  )
                }
              >
                <span className={styles.minimizeGlyph} />
              </button>
              <button
                type="button"
                aria-label={
                  folderNoteWindow.maximized ? t("복원") : t("최대화")
                }
                onClick={() =>
                  setFolderNoteWindow((current) =>
                    current
                      ? {
                          ...current,
                          maximized: !current.maximized,
                          z: ++zRef.current,
                        }
                      : current,
                  )
                }
              >
                <span className={styles.maximizeGlyph} />
              </button>
              <button
                type="button"
                aria-label={t("닫기")}
                className={styles.closeButton}
                onClick={closeFolderNote}
              >
                <span className={styles.closeGlyph} />
              </button>
            </div>
          </div>
          <div className={styles.noteBody}>
            {folderNoteWindow.loading ? (
              <p className={styles.noteMessage} role="status">
                {t("메모를 여는 중…")}
              </p>
            ) : folderNoteWindow.error && !folderNoteWindow.conflict ? (
              <p className={styles.noteMessage} role="alert">
                {t(folderNoteWindow.error)}
              </p>
            ) : (
              <>
                {!allowEdit && (
                  <p className={styles.editorWarning} role="status">
                    {t(ROLE_READONLY_REASON)}
                  </p>
                )}
                <textarea
                  value={folderNoteWindow.content}
                  aria-label={t("폴더 메모 내용")}
                  readOnly={!allowEdit}
                  onChange={(event) =>
                    setFolderNoteWindow((current) =>
                      current
                        ? {
                            ...current,
                            content: event.target.value,
                            error: null,
                            conflict: false,
                          }
                        : current,
                    )
                  }
                />
                {folderNoteWindow.error && (
                  <p className={styles.editorWarning} role="alert">
                    {t(folderNoteWindow.error)}
                  </p>
                )}
              </>
            )}
          </div>
          <footer className={styles.windowStatus}>
            <span>
              {folderNoteWindow.content === folderNoteWindow.originalContent
                ? t("저장됨")
                : t("저장하지 않은 변경 있음")}
            </span>
            {allowEdit && (
              <button
                type="button"
                className={styles.editorSave}
                disabled={
                  folderNoteWindow.loading ||
                  folderNoteWindow.saving ||
                  !!(folderNoteWindow.error && !folderNoteWindow.conflict) ||
                  folderNoteWindow.content === folderNoteWindow.originalContent
                }
                onClick={() => void saveFolderNote()}
              >
                {folderNoteWindow.saving ? t("저장 중…") : t("저장")}
              </button>
            )}
          </footer>
          {!folderNoteWindow.maximized && (
            <ResizeEdges
              onStart={(event, edge) =>
                resizeWindow(event, edge, "note", placeAt(setFolderNoteWindow))
              }
            />
          )}
        </section>
      )}

      {quickLinkWindow && (
        <QuickLinkWindow
          locale={locale}
          minimized={quickLinkWindow.minimized}
          maximized={quickLinkWindow.maximized}
          zIndex={quickLinkWindow.z}
          active={quickLinkWindow.z === topManagedWindowZ}
          onClose={() => setQuickLinkWindow(null)}
          onMinimize={() =>
            setQuickLinkWindow((current) =>
              current ? { ...current, minimized: true } : current,
            )
          }
          onToggleMaximize={() =>
            setQuickLinkWindow((current) =>
              current ? { ...current, maximized: !current.maximized } : current,
            )
          }
          onDesktopChanged={() => void refreshScope(ROOT_SCOPE)}
          linksRevision={shareLinksRevision}
          onLinksChanged={() => setShareLinksRevision((current) => current + 1)}
          onNotice={setNotice}
          onActivate={focusQuickLinkWindow}
        />
      )}

      {!isGuest && (
        <ChatPanel
          locale={locale}
          minimized={chatWindow.minimized}
          zIndex={chatWindow.z}
          active={chatWindow.z === topManagedWindowZ}
          onMinimize={() =>
            setChatWindow((current) => ({ ...current, minimized: true }))
          }
          onUnreadChange={setChatUnread}
          onActivate={focusChatWindow}
          refreshTick={refreshTick}
        />
      )}

      {allowUpload && shareLinksWindow && !shareLinksWindow.minimized && (
        <ShareLinksWindow
          locale={locale}
          maximized={shareLinksWindow.maximized}
          zIndex={shareLinksWindow.z}
          active={shareLinksWindow.z === topManagedWindowZ}
          onClose={() => setShareLinksWindow(null)}
          onMinimize={() =>
            setShareLinksWindow((current) =>
              current ? { ...current, minimized: true } : current,
            )
          }
          onToggleMaximize={() =>
            setShareLinksWindow((current) =>
              current ? { ...current, maximized: !current.maximized } : current,
            )
          }
          linksRevision={shareLinksRevision}
          onLinksChanged={() => setShareLinksRevision((current) => current + 1)}
          onNotice={setNotice}
          onActivate={focusShareLinksWindow}
        />
      )}

      {allowUpload && deskImportWindow && !deskImportWindow.minimized && (
        <DeskImportWindow
          locale={locale}
          maximized={deskImportWindow.maximized}
          zIndex={deskImportWindow.z}
          active={deskImportWindow.z === topManagedWindowZ}
          // 받은 파일은 바탕화면에 도착한다 — 데스크에는 열린 폴더 창이 여럿일
          // 수 있어 "지금 폴더"가 하나로 정해지지 않는다.
          parentId={ROOT_ID}
          onClose={() => setDeskImportWindow(null)}
          onMinimize={() =>
            setDeskImportWindow((current) =>
              current ? { ...current, minimized: true } : current,
            )
          }
          onToggleMaximize={() =>
            setDeskImportWindow((current) =>
              current ? { ...current, maximized: !current.maximized } : current,
            )
          }
          onNotice={setNotice}
          onImported={() => router.refresh()}
          onActivate={focusDeskImportWindow}
        />
      )}

      {/* 최근 파일(#16 C-1) — 보기 전용 멤버도 쓴다(올리기 권한과 무관). */}
      {recentWindow && !recentWindow.minimized && (
        <RecentFilesWindow
          locale={locale}
          maximized={recentWindow.maximized}
          zIndex={recentWindow.z}
          active={recentWindow.z === topManagedWindowZ}
          newBadges={newBadges}
          ownUploads={ownUploads}
          onClose={() => setRecentWindow(null)}
          onMinimize={() =>
            setRecentWindow((current) =>
              current ? { ...current, minimized: true } : current,
            )
          }
          onToggleMaximize={() =>
            setRecentWindow((current) =>
              current ? { ...current, maximized: !current.maximized } : current,
            )
          }
          onActivate={focusRecentWindow}
          onReveal={revealRecentLocation}
          onOpen={openSearchResult}
          onContextMenu={openSearchContextMenu}
          refreshTick={refreshTick}
          onKeyboardMenu={openSearchKeyboardMenu}
        />
      )}

      {allowUpload && (
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className={styles.hiddenInput}
          onChange={(event) => {
            if (event.target.files) {
              void uploadFiles(event.target.files, uploadScopeRef.current);
            }
            event.target.value = "";
          }}
        />
      )}
      {allowUpload && (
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
              setNotice(t("선택한 파일이 이어받을 업로드와 다릅니다 · {name}", {
                name: record.name,
              }));
              return;
            }
            void resumePendingUpload(record, file);
          }}
        />
      )}

      <button
        type="button"
        className={`${styles.trashLauncher} ${
          dropTargetKey === "trash" ? styles.trashDropTarget : ""
        }`}
        data-drop-trash="true"
        aria-label={t("휴지통 열기")}
        onClick={openTrash}
      >
        <TrashCanIcon />
        <span>{t("휴지통")}</span>
      </button>

      <button
        type="button"
        ref={sidebarHandleRef}
        className={`${styles.sidebarHandle} ${
          sidebarOpen ? styles.sidebarHandleOpen : ""
        }`}
        aria-expanded={sidebarOpen}
        aria-controls="desk-sidebar"
        aria-label={sidebarOpen ? t("부가 기능 닫기") : t("부가 기능 열기")}
        title={sidebarOpen ? t("부가 기능 닫기") : t("부가 기능 열기")}
        onClick={() => setSidebarOpen((current) => !current)}
      >
        <span aria-hidden="true">{sidebarOpen ? "»" : "«"}</span>
      </button>
      {sidebarOpen && (
        <aside
          id="desk-sidebar"
          ref={sidebarRef}
          className={styles.sidebar}
          aria-label={t("부가 기능")}
        >
          {/* 최근 파일(#16 C-1)은 멤버면 역할과 무관하게 연다. 접속 키 손님은
              API가 막으므로(403) 항목을 두지 않는다. */}
          {!isGuest && (
            <nav className={styles.sidebarActions} aria-label={t("파일 기록")}>
              <button type="button" onClick={openRecentWindow}>
                <span aria-hidden="true">◷</span>
                {t("최근 파일")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  setCliTokenOpen(true);
                }}
              >
                <span aria-hidden="true">⌨</span>
                {t("CLI 연결")}
              </button>
            </nav>
          )}
          {allowUpload && (
            <nav className={styles.sidebarActions} aria-label={t("링크와 받기")}>
              <button type="button" onClick={openQuickLinkWindow}>
                <span aria-hidden="true">↗</span>
                {t("간이 링크 만들기")}
              </button>
              <button type="button" onClick={openShareLinksWindow}>
                <span aria-hidden="true">☍</span>
                {t("생성된 링크")}
              </button>
              <button type="button" onClick={openDeskImportWindow}>
                <span aria-hidden="true">⇱</span>
                {t("다른 데스크에서 받기")}
              </button>
            </nav>
          )}
          <section
            className={styles.sidebarPublic}
            aria-label={t("공개 폴더 입장")}
          >
            <strong>{t("공개 폴더 입장")}</strong>
            {publicFolders.length === 0 ? (
              <p>{t("입장할 수 있는 공개 폴더가 없습니다.")}</p>
            ) : (
              <ul>
                {publicFolders.map((folder) => (
                  <li key={folder.id}>
                    <a href={folder.url}>{folder.name}</a>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {/* 배경은 개인 설정이라 관리자 설정에 갈 수 없는 참여자도 여기서 고른다(#53). */}
          <section
            className={styles.sidebarWallpapers}
            aria-label={t("내 배경")}
          >
            <strong>
              {t("내 배경")}
              <span>{t(wallpaper.name)}</span>
            </strong>
            <div role="group" aria-label={t("내 배경")}>
              {WALLPAPERS.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  title={t(choice.name)}
                  aria-label={
                    choice.scene
                      ? `${t(choice.name)} · ${t("움직임")}`
                      : t(choice.name)
                  }
                  aria-pressed={choice.id === wallpaperId}
                  data-animated={choice.scene ? "true" : undefined}
                  style={{
                    backgroundImage: `url(${wallpaperThumb(choice.id)})`,
                  }}
                  onClick={() => chooseWallpaper(choice.id)}
                />
              ))}
            </div>
          </section>
          {/* 데스크톱 위젯(#27) — 링크 대상은 src/lib/widget-download.ts가 정한다. */}
          <section
            className={styles.sidebarWidget}
            aria-label={t("데스크톱 위젯")}
          >
            <strong>{t("데스크톱 위젯")}</strong>
            <p>{t("바탕화면 구석에 작은 데스크를 띄웁니다. 설치는 선택입니다.")}</p>
            <a
              href={WIDGET_DOWNLOAD.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={closeSidebarAfterLink}
            >
              <span aria-hidden="true">⇩</span>
              {t("위젯 내려받기")}
              <span className={styles.sidebarWidgetHint}>
                {WIDGET_DOWNLOAD.hint}
              </span>
            </a>
            <a
              href={widgetGuideUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={closeSidebarAfterLink}
            >
              <span aria-hidden="true">?</span>
              {t("위젯 안내")}
            </a>
          </section>
        </aside>
      )}

      <footer className={styles.taskBar}>
        <form
          className={styles.desktopSearch}
          role="search"
          aria-label={t("공유 바탕화면 전체 검색")}
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch(rootSearchQuery, ROOT_ID, [
              { id: ROOT_ID, name: "ShareDesk" },
            ]);
          }}
        >
          <input
            type="search"
            value={rootSearchQuery}
            placeholder={t("전체 파일 검색")}
            aria-label={t("전체 파일 검색어")}
            spellCheck={false}
            onChange={(event) => setRootSearchQuery(event.target.value)}
          />
          <button type="submit">{t("검색")}</button>
        </form>
        <div className={styles.windowTasks} aria-label={t("열린 창")}>
          {deskWindows.map((item) => (
            <button
              type="button"
              key={item.id}
              className={`${styles.taskButton} ${
                !item.minimized &&
                item.z === topManagedWindowZ
                  ? styles.activeTask
                  : ""
              }`}
              onClick={() => {
                focusWindow(item.id);
                enterWindow(item.id);
              }}
            >
              <span className={styles.miniFolder} aria-hidden="true" />
              <span className={styles.taskTitle}>{item.path.at(-1)?.name}</span>
            </button>
          ))}
          {searchWindow && (
            <button
              type="button"
              className={`${styles.taskButton} ${
                !searchWindow.minimized &&
                searchWindow.z === topManagedWindowZ
                  ? styles.activeTask
                  : ""
              }`}
              onClick={focusSearchWindow}
            >
              <span className={styles.searchGlyph} aria-hidden="true" />
              <span className={styles.taskTitle}>
                {t("검색: {query}", { query: searchWindow.query })}
              </span>
            </button>
          )}
          {trashWindow && (
            <button
              type="button"
              className={`${styles.taskButton} ${
                !trashWindow.minimized &&
                trashWindow.z === topManagedWindowZ
                  ? styles.activeTask
                  : ""
              }`}
              onClick={focusTrashWindow}
            >
              <span className={styles.trashGlyph} aria-hidden="true" />
              <span className={styles.taskTitle}>{t("휴지통")}</span>
            </button>
          )}
          {previewWindow && (
            <button
              type="button"
              className={`${styles.taskButton} ${
                !previewWindow.minimized &&
                previewWindow.z === topManagedWindowZ
                  ? styles.activeTask
                  : ""
              }`}
              onClick={focusPreviewWindow}
            >
              <EntryThumbnail entry={previewWindow.entry} size={18} />
              <span className={styles.taskTitle}>{previewWindow.entry.name}</span>
            </button>
          )}
          {folderNoteWindow && (
            <button
              type="button"
              className={`${styles.taskButton} ${
                !folderNoteWindow.minimized &&
                folderNoteWindow.z === topManagedWindowZ
                  ? styles.activeTask
                  : ""
              }`}
              onClick={focusFolderNoteWindow}
            >
              <span className={styles.folderNoteGlyph} aria-hidden="true" />
              <span className={styles.taskTitle}>
                {t("{name} 메모", { name: folderNoteWindow.folderName })}
              </span>
            </button>
          )}
          {quickLinkWindow && (
            <button
              type="button"
              className={`${styles.taskButton} ${!quickLinkWindow.minimized && quickLinkWindow.z === topManagedWindowZ ? styles.activeTask : ""}`}
              onClick={focusQuickLinkWindow}
            >
              <span aria-hidden="true">↗</span>
              <span className={styles.taskTitle}>{t("간이 링크 만들기")}</span>
            </button>
          )}
          {allowUpload && shareLinksWindow && (
            <button
              type="button"
              className={`${styles.taskButton} ${!shareLinksWindow.minimized && shareLinksWindow.z === topManagedWindowZ ? styles.activeTask : ""}`}
              onClick={focusShareLinksWindow}
            >
              <span aria-hidden="true">☍</span>
              <span className={styles.taskTitle}>{t("생성된 링크")}</span>
            </button>
          )}
          {allowUpload && deskImportWindow && (
            <button
              type="button"
              className={`${styles.taskButton} ${!deskImportWindow.minimized && deskImportWindow.z === topManagedWindowZ ? styles.activeTask : ""}`}
              onClick={focusDeskImportWindow}
            >
              <span aria-hidden="true">⇱</span>
              <span className={styles.taskTitle}>
                {t("다른 데스크에서 받기")}
              </span>
            </button>
          )}
          {recentWindow && (
            <button
              type="button"
              className={`${styles.taskButton} ${!recentWindow.minimized && recentWindow.z === topManagedWindowZ ? styles.activeTask : ""}`}
              onClick={focusRecentWindow}
            >
              <span aria-hidden="true">◷</span>
              <span className={styles.taskTitle}>{t("최근 파일")}</span>
            </button>
          )}
        </div>
        {!isGuest && (
          <button
            type="button"
            className={`${styles.taskButton} ${styles.chatTaskButton} ${!chatWindow.minimized && chatWindow.z === topManagedWindowZ ? styles.activeTask : ""} ${chatUnread > 0 ? styles.chatTaskUnread : ""}`}
            aria-label={
              chatUnread > 0
                ? t("읽지 않은 메시지 {count}개", { count: chatUnread })
                : t("채팅")
            }
            onClick={openChatWindow}
          >
            <span aria-hidden="true">▤</span>
            <span className={styles.taskTitle}>{t("채팅")}</span>
            {chatUnread > 0 && (
              <span className={styles.chatUnreadBadge} aria-hidden="true">
                {chatUnread > 99 ? "99+" : chatUnread}
              </span>
            )}
          </button>
        )}
        {activeTransfers.length > 0 && (
          <div className={styles.uploadChip} role="status">
            <span className={styles.uploadArrow} aria-hidden="true">↕</span>
            <span>
              {t("전송 중 {count}개 · {name}", {
                count: activeTransfers.length,
                name: activeTransfers[0].name,
              })}
              {" · "}
              {transferProgressText(activeTransfers[0])}
            </span>
          </div>
        )}
        {/* 목록을 닫아도 다운로드는 계속된다 — 작업표시줄에서 다시 열 수 있다.
            남은 일(대기·받는 중·실패)이 없으면 칩도 사라진다. */}
        {!downloadPanelOpen &&
          downloadSummary.active + downloadSummary.failed > 0 && (
            <button
              type="button"
              className={styles.downloadChip}
              onClick={() => setDownloadPanelOpen(true)}
            >
              <span className={styles.uploadArrow} aria-hidden="true">
                ↓
              </span>
              <span>
                {t("다운로드 {count}개", {
                  count: downloadSummary.active + downloadSummary.failed,
                })}
              </span>
            </button>
          )}
        {!uploadPanelOpen && uploadProgress.active + uploadProgress.failed > 0 && (
          <button
            type="button"
            className={`${styles.downloadChip} ${styles.resumeChip}`}
            onClick={() => setUploadPanelOpen(true)}
          >
            <span className={styles.uploadArrow} aria-hidden="true">↑</span>
            <span>
              {t("업로드 {done}/{total}", {
                done: uploadProgress.done,
                total: uploadProgress.total,
              })}
            </span>
          </button>
        )}
        {pendingUploads.length > 0 && (
          <button
            type="button"
            className={`${styles.downloadChip} ${styles.resumeChip}`}
            aria-expanded={resumePanelOpen}
            aria-controls="pending-upload-panel"
            onClick={() => setResumePanelOpen((open) => !open)}
          >
            <span aria-hidden="true">↑</span>
            <span>{t("이어받을 업로드 {count}개", { count: pendingUploads.length })}</span>
          </button>
        )}
        <label className={styles.downloadPreference}>
          <input
            type="checkbox"
            checked={downloadFirst}
            onChange={(event) => selectDownloadFirst(event.target.checked)}
          />
          <span className={styles.preferenceCheck} aria-hidden="true" />
          <span>{t("다운로드 우선")}</span>
        </label>
        <div className={styles.userTray}>
          {canSendFeedback && (
            <button
              type="button"
              className={`${styles.trayLink} ${styles.feedbackTrayButton}`}
              aria-label={t("운영자에게 피드백 보내기")}
              aria-haspopup="dialog"
              aria-expanded={feedbackOpen}
              aria-controls="feedback-dialog"
              title={t("피드백 보내기")}
              onClick={(event) => openFeedbackDialog(event.currentTarget)}
            >
              <span className={styles.feedbackMailIcon} aria-hidden="true" />
            </button>
          )}
          {adminHref && (
            <a href={adminHref} className={styles.trayLink}>
              {t("관리자")}
            </a>
          )}
          {isGuest ? (
            <span className={styles.userName} title={userName}>
              {userName} · {t("손님")}
            </span>
          ) : (
            /* 닉네임은 버튼처럼 보이지 않는다 — 이름을 누르면 바꾸겠냐고
               확인부터 묻는다(#14). */
            <button
              type="button"
              className={styles.userName}
              title={t("닉네임 바꾸기")}
              aria-haspopup="dialog"
              aria-expanded={nicknameOpen}
              aria-controls="nickname-dialog"
              onClick={openNicknameDialog}
            >
              {nickname ?? userName}
            </button>
          )}
          {/* 데스크 밖으로 나가는 문은 하나 — 스페이스 선택(/spaces)이 전
              단계이고 로그아웃도 그 화면에 있다(#14). 손님은 목록에 갈 수
              없으니 로그아웃만 남는다. */}
          {isGuest ? (
            <button
              type="button"
              className={styles.trayLink}
              onClick={() => void logout()}
            >
              {t("로그아웃")}
            </button>
          ) : (
            <a href="/spaces" className={styles.trayLink}>
              {t("나가기")}
            </a>
          )}
          <time className={styles.clock} dateTime={clock?.toISOString()}>
            {clock
              ? clock.toLocaleTimeString(dateLocale, {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "--:--"}
          </time>
        </div>
      </footer>

      {contextMenu && (
        <div
          ref={contextMenuRef}
          className={`${styles.contextMenu} ${
            contextMenu.viewOnly ? styles.viewMenu : ""
          }`}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
          aria-label={
            contextMenu.entry
              ? t("{name} 메뉴", { name: contextMenu.entry.name })
              : contextMenu.viewOnly
                ? t("보기·정렬")
                : t("바탕화면 메뉴")
          }
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={handleContextMenuKeyDown}
        >
          {contextMenu.searchResult ? (
            <>
              <MenuButton
                onClick={() =>
                  openSearchResult(
                    contextMenu.searchResult!,
                    contextMenu.opener ?? undefined,
                    false,
                  )
                }
              >
                {t(
                  entryOpenLabel(
                    contextMenu.searchResult.entry,
                    "폴더 열기",
                    "열기",
                  ),
                )}
              </MenuButton>
              {!contextMenu.searchResult.entry.isFolder &&
                canOpenPreviewInNewTab(contextMenu.searchResult.entry) && (
                  <MenuButton
                    onClick={() =>
                      openPreviewInNewTab(
                        contextMenu.searchResult!.entry,
                        contextMenu.opener ?? undefined,
                      )
                    }
                  >
                    {t("새 탭에서 보기")}
                  </MenuButton>
                )}
              {!contextMenu.searchResult.entry.isFolder && (
                <MenuButton
                  onClick={() => {
                    downloadEntry(contextMenu.searchResult!.entry);
                    setContextMenu(null);
                  }}
                >
                  {t("다운로드")}
                </MenuButton>
              )}
              <div className={styles.menuSeparator} />
              <MenuButton
                onClick={() =>
                  openOriginalLocation(contextMenu.searchResult!)
                }
              >
                {t("원래 위치 열기")}
              </MenuButton>
              {allowEdit && (
                <>
                  <div className={styles.menuSeparator} />
                  <MenuButton
                    onClick={() =>
                      void createFastShareLink(
                        contextMenu.searchResult!.entry,
                      )
                    }
                  >
                    {t("1시간 빠른 공유")}
                  </MenuButton>
                  <MenuButton
                    onClick={() =>
                      openShareLinkDialog(contextMenu.searchResult!.entry)
                    }
                  >
                    {t("공유 링크 관리…")}
                  </MenuButton>
                </>
              )}
              <div className={styles.menuSeparator} />
              <MenuButton
                onClick={() =>
                  openProperties(
                    contextMenu.searchResult!.entry,
                    // 검색 결과는 지금 창의 위치가 아니라 원래 위치가 주소다.
                    addressFor(
                      contextMenu.searchResult!.breadcrumbs,
                      contextMenu.searchResult!.entry,
                    ),
                  )
                }
              >
                {t("속성")}
              </MenuButton>
            </>
          ) : contextMenu.entry ? (
            <>
              {(contextMenu.batchDownload ?? 0) > 1 && (
                <MenuButton
                  onClick={() =>
                    queueDownloads(
                      selectedDownloadTargets(
                        contextMenu.scopeId,
                        contextMenu.entry!,
                      ),
                    )
                  }
                >
                  {t("선택한 {count}개 다운로드", {
                    count: contextMenu.batchDownload ?? 0,
                  })}
                </MenuButton>
              )}
              <MenuButton
                onClick={() => {
                  const entry = contextMenu.entry!;
                  const action = fileActivationAction(entry, false);
                  if (action === "folder") {
                    openFolder(entry, contextMenu.scopeId);
                  } else if (action === "preview") {
                    openPreviewInScope(
                      entry,
                      contextMenu.scopeId,
                      contextMenu.opener ?? undefined,
                    );
                  } else {
                    downloadEntry(entry);
                  }
                  setContextMenu(null);
                }}
              >
                {t(
                  entryOpenLabel(
                    contextMenu.entry,
                    "열기",
                    "다운로드",
                  ),
                )}
                <kbd>Enter</kbd>
              </MenuButton>
              {!contextMenu.entry.isFolder &&
                canOpenPreviewInNewTab(contextMenu.entry) && (
                  <MenuButton
                    onClick={() =>
                      openPreviewInNewTab(
                        contextMenu.entry!,
                        contextMenu.opener ?? undefined,
                      )
                    }
                  >
                    {t("새 탭에서 보기")}
                  </MenuButton>
                )}
              {!contextMenu.entry.isFolder &&
                previewKindOf(contextMenu.entry) && (
                  <MenuButton
                    onClick={() => {
                      downloadEntry(contextMenu.entry!);
                      setContextMenu(null);
                    }}
                  >
                    {t("다운로드")}
                  </MenuButton>
                )}
              {allowEdit && <div className={styles.menuSeparator} />}
              {allowEdit && scopeParentFolderId(contextMenu.scopeId) && (
                <MenuButton
                  onClick={() => {
                    const sourceScopeId = contextMenu.scopeId;
                    const entry = contextMenu.entry!;
                    const batch = contextMenuBatch;
                    const targetFolderId = scopeParentFolderId(sourceScopeId);
                    setContextMenu(null);
                    if (!targetFolderId) {
                      setNotice(t("상위 폴더를 찾지 못했습니다 — 새로고침해 주세요"));
                      return;
                    }
                    void (batch.length > 1
                      ? moveDraggedEntries(sourceScopeId, batch, targetFolderId)
                      : moveEntry(sourceScopeId, entry, targetFolderId));
                  }}
                >
                  {contextMenuBatch.length > 1
                    ? t("선택한 {count}개 상위 폴더로", {
                        count: contextMenuBatch.length,
                      })
                    : t("상위 폴더로 이동")}
                </MenuButton>
              )}
              {allowEdit && (
                <MenuButton
                  onClick={() => {
                    openDialog(
                      {
                        kind: "rename",
                        scopeId: contextMenu.scopeId,
                        entry: contextMenu.entry!,
                        value: contextMenu.entry!.name,
                      },
                      contextMenu.opener,
                    );
                    setContextMenu(null);
                  }}
                >
                  {t("이름 바꾸기")} <kbd>F2</kbd>
                </MenuButton>
              )}
              {/* 폴더 색(#14)·파일 라벨 색(#16 C-7) — 무지개 팔레트. 배치와 같은 upload 권한. */}
              {allowUpload && contextMenu.entry && (
                <div
                  className={styles.colorSwatchRow}
                  role="group"
                  aria-label={
                    contextMenu.entry.isFolder ? t("폴더 색") : t("라벨 색")
                  }
                >
                  <button
                    type="button"
                    className={styles.colorSwatch}
                    data-color="default"
                    title={t("기본")}
                    aria-label={t("기본")}
                    onClick={() =>
                      void applyFolderColor(contextMenu.entry!, null)
                    }
                  />
                  {FOLDER_COLOR_IDS.map((colorId) => (
                    <button
                      key={colorId}
                      type="button"
                      className={styles.colorSwatch}
                      data-color={colorId}
                      title={t(FOLDER_COLOR_LABELS[colorId])}
                      aria-label={t(FOLDER_COLOR_LABELS[colorId])}
                      onClick={() =>
                        void applyFolderColor(contextMenu.entry!, colorId)
                      }
                    />
                  ))}
                </div>
              )}
              {allowEdit && (
                <MenuButton
                  onClick={() => void createFastShareLink(contextMenu.entry!)}
                >
                  {t("1시간 빠른 공유")}
                </MenuButton>
              )}
              {allowEdit && (
                <MenuButton
                  onClick={() => openShareLinkDialog(contextMenu.entry!)}
                >
                  {t("공유 링크 관리…")}
                </MenuButton>
              )}
              {isAdmin && (
                <MenuButton
                  onClick={() => openShareDialog(contextMenu.entry!)}
                >
                  {t("Google Drive로 공유…")}
                </MenuButton>
              )}
              {allowEdit && (
                <MenuButton
                  danger
                  onClick={() => {
                    openDialog(
                      {
                        kind: "delete",
                        scopeId: contextMenu.scopeId,
                        entries: contextMenuBatch,
                      },
                      contextMenu.opener,
                    );
                    setContextMenu(null);
                  }}
                >
                  {contextMenuBatch.length > 1
                    ? t("선택한 {count}개 삭제…", {
                        count: contextMenuBatch.length,
                      })
                    : t("삭제…")}{" "}
                  <kbd>Del</kbd>
                </MenuButton>
              )}
              <div className={styles.menuSeparator} />
              <MenuButton
                onClick={() =>
                  openProperties(
                    contextMenu.entry!,
                    scopeAddress(contextMenu.scopeId, contextMenu.entry!),
                  )
                }
              >
                {t("속성")}
              </MenuButton>
            </>
          ) : contextMenu.viewOnly ? (
            renderViewMenu(contextMenu.scopeId)
          ) : (
            <>
              <SubMenu label={t("보기·정렬")}>
                {renderViewMenu(contextMenu.scopeId)}
              </SubMenu>
              <div className={styles.menuSeparator} />
              {allowUpload && (
                <>
                  <MenuButton
                    onClick={() => {
                      openDialog(
                        {
                          kind: "create",
                          scopeId: contextMenu.scopeId,
                          value: "",
                        },
                        contextMenu.opener,
                      );
                      setContextMenu(null);
                    }}
                  >
                    {t("새 폴더")} <kbd>⌘N</kbd>
                  </MenuButton>
                  {allowEdit && (
                    <MenuButton
                      onClick={() => void createNotepad(contextMenu.scopeId)}
                    >
                      {t("새 메모장")}
                    </MenuButton>
                  )}
                  <MenuButton onClick={() => requestUpload(contextMenu.scopeId)}>
                    {t("파일 업로드…")}
                  </MenuButton>
                  <div className={styles.menuSeparator} />
                </>
              )}
              <MenuButton
                onClick={() => {
                  void refreshScope(contextMenu.scopeId);
                  setContextMenu(null);
                }}
              >
                {t("새로고침")} <kbd>F5</kbd>
              </MenuButton>
            </>
          )}
        </div>
      )}

      {isAdmin && shareEntry && (
        <ShareDialog
          entry={shareEntry}
          locale={locale}
          onClose={closeShareDialog}
          onNotice={setNotice}
        />
      )}

      {properties && (
        <div
          className={styles.dialogBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeProperties();
          }}
        >
          <section
            className={`${styles.dialog} ${styles.propertiesDialog}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="desk-properties-title"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                closeProperties();
              }
            }}
          >
            <header className={styles.dialogTitlebar}>
              <strong id="desk-properties-title">{t("속성")}</strong>
              <button
                type="button"
                data-dialog-initial-focus
                aria-label={t("닫기")}
                onClick={closeProperties}
              >
                ×
              </button>
            </header>
            <div className={styles.dialogBody}>
              <div className={styles.propertiesHead}>
                <EntryThumbnail entry={properties.entry} size={52} />
                {/* 풀네임 — 아이콘 밑에서 줄어든 이름이 아니라 확장자까지 그대로. */}
                <strong className={styles.propertiesName}>
                  {properties.data?.entry.name ?? properties.entry.name}
                </strong>
              </div>
              <dl className={styles.propertiesList}>
                <dt>{t("주소")}</dt>
                <dd className={styles.propertiesAddress}>
                  {properties.address}
                </dd>
                <dt>{t("종류")}</dt>
                <dd>
                  {kindLabel(properties.data?.entry ?? properties.entry, t)}
                  {/* 저장소가 아는 정확한 형식. local 저장소는 모른다. */}
                  {!properties.entry.isFolder && properties.entry.mimeType
                    ? ` · ${properties.entry.mimeType}`
                    : ""}
                </dd>
                {!properties.entry.isFolder && (
                  <>
                    <dt>{t("크기")}</dt>
                    <dd>
                      {t(
                        formatSize(
                          properties.data?.entry.size ?? properties.entry.size,
                        ),
                      )}
                    </dd>
                  </>
                )}
                <dt>{t("마지막 수정")}</dt>
                <dd>
                  {formatDateTime(
                    properties.data?.entry.modifiedAt ??
                      properties.entry.modifiedAt,
                  ) || t("수정일 없음")}
                </dd>
                <dt>{t("올린 사람")}</dt>
                <dd>
                  {properties.loading
                    ? t("불러오는 중…")
                    : properties.data?.uploadedByGuest ||
                        properties.data?.uploadedBy
                      ? `${
                          properties.data.uploadedByGuest
                            ? guestDisplayName(properties.data.uploadedBy, t)
                            : properties.data.uploadedBy
                        }${
                          properties.data.uploadedAt
                            ? ` · ${formatDateTime(properties.data.uploadedAt)}`
                            : ""
                        }`
                      : t("기록 없음")}
                </dd>
                {/* 올린 사람 기록이 없어도 저장소에 생긴 때는 안다(#55). */}
                {!properties.data?.uploadedAt && properties.entry.createdAt && (
                  <>
                    <dt>{t("올린 날짜")}</dt>
                    <dd>{formatDateTime(properties.entry.createdAt)}</dd>
                  </>
                )}
                {mediaFacts(
                  properties.data?.entry.media ?? properties.entry.media,
                ).map(([label, value]) => (
                  <Fragment key={label}>
                    <dt>{t(label)}</dt>
                    <dd>{value}</dd>
                  </Fragment>
                ))}
                {/* 내려받기 기록은 관리자에게만 온다 — 없으면 줄째로 감춘다. */}
                {properties.data?.downloads && (
                  <>
                    <dt>{t("내려받기")}</dt>
                    <dd>
                      {properties.data.downloadCount ? (
                        <>
                          {t("{count}번", {
                            count: properties.data.downloadCount,
                          })}
                          <ul className={styles.propertiesDownloads}>
                            {properties.data.downloads.map((record, index) => (
                              <li key={`${record.at}-${index}`}>
                                {record.viaPublicLink
                                  ? t("공개 링크 방문자")
                                  : record.by}
                                {" · "}
                                {formatDateTime(record.at)}
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : (
                        t("아직 없음")
                      )}
                    </dd>
                    {/* 공유 링크로 "받아 갔는지"(#17 B-7). 폴더 링크로 받은
                        것은 그 안의 파일에 기록되므로 파일에만 보인다. */}
                    {!properties.entry.isFolder && (
                      <>
                        <dt>{t("링크로 받음")}</dt>
                        <dd>
                          {properties.data.linkDownloadCount &&
                          properties.data.lastLinkDownloadAt
                            ? t("{count}회 · 마지막 {time}", {
                                count: properties.data.linkDownloadCount,
                                time: formatDateTime(
                                  properties.data.lastLinkDownloadAt,
                                ),
                              })
                            : t("아직 없음")}
                        </dd>
                      </>
                    )}
                  </>
                )}
              </dl>
              {properties.error && (
                <p className={styles.propertiesError} role="alert">
                  {t(properties.error)}
                </p>
              )}
              <div className={styles.dialogActions}>
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={closeProperties}
                >
                  {t("닫기")}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {allowEdit && shareLinkEntry && (
        <ShareLinkDialog
          entry={shareLinkEntry}
          locale={locale}
          onClose={closeShareLinkDialog}
          onLinksChanged={() => setShareLinksRevision((current) => current + 1)}
          onNotice={setNotice}
        />
      )}

      {!isGuest && cliTokenOpen && (
        <CliTokenDialog
          locale={locale}
          onClose={() => setCliTokenOpen(false)}
          onNotice={setNotice}
        />
      )}

      {canSendFeedback && feedbackOpen && (
        <div
          className={styles.dialogBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !feedbackBusy) {
              closeFeedbackDialog();
            }
          }}
        >
          <section
            id="feedback-dialog"
            ref={feedbackDialogRef}
            className={`${styles.dialog} ${styles.feedbackDialog}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-dialog-title"
            aria-describedby={
              feedbackError ? "feedback-dialog-error" : undefined
            }
            onKeyDown={handleFeedbackDialogKeyDown}
          >
            <header className={styles.dialogTitlebar}>
              <strong id="feedback-dialog-title" className={styles.feedbackTitle}>
                <span className={styles.feedbackMailIcon} aria-hidden="true" />
                {t("운영자에게 피드백 보내기")}
              </strong>
              <button
                type="button"
                aria-label={t("피드백 닫기")}
                disabled={feedbackBusy}
                onClick={closeFeedbackDialog}
              >
                ×
              </button>
            </header>
            <form
              className={`${styles.dialogBody} ${styles.feedbackForm}`}
              onSubmit={submitFeedback}
            >
              <p className={styles.feedbackSender}>
                <span>{t("보내는 사람")}</span>
                <strong aria-label={t("보낸 사람 이메일")}>{userEmail}</strong>
                <small>{userName}</small>
              </p>
              <label className={styles.feedbackField}>
                <span>{t("제목")}</span>
                <input
                  data-feedback-initial-focus
                  value={feedbackDraft.subject}
                  maxLength={120}
                  required
                  disabled={feedbackBusy}
                  placeholder={t("예: 파일을 찾기 어려워요")}
                  onChange={(event) => {
                    feedbackRequestIdRef.current = null;
                    setFeedbackError(null);
                    setFeedbackDraft((current) => ({
                      ...current,
                      subject: event.target.value,
                    }));
                  }}
                />
              </label>
              <label className={styles.feedbackField}>
                <span>{t("내용")}</span>
                <textarea
                  className={styles.feedbackMessage}
                  value={feedbackDraft.message}
                  maxLength={4_000}
                  required
                  disabled={feedbackBusy}
                  placeholder={t("불편했던 점이나 필요한 기능을 적어 주세요.")}
                  onChange={(event) => {
                    feedbackRequestIdRef.current = null;
                    setFeedbackError(null);
                    setFeedbackDraft((current) => ({
                      ...current,
                      message: event.target.value,
                    }));
                  }}
                />
              </label>
              {feedbackError && (
                <p
                  id="feedback-dialog-error"
                  className={styles.feedbackError}
                  role="alert"
                  aria-live="assertive"
                >
                  <span aria-hidden="true">!</span>
                  {feedbackError}
                </p>
              )}
              <div className={styles.feedbackFooter}>
                <span className={styles.feedbackCounter}>
                  {feedbackDraft.message.length.toLocaleString("ko-KR")} / 4,000
                </span>
                <div className={styles.dialogActions}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    disabled={feedbackBusy}
                    onClick={closeFeedbackDialog}
                  >
                    {t("취소")}
                  </button>
                  <button
                    type="submit"
                    className={styles.primaryButton}
                    disabled={
                      feedbackBusy ||
                      !feedbackDraft.subject.trim() ||
                      !feedbackDraft.message.trim()
                    }
                  >
                    {feedbackBusy ? t("보내는 중…") : t("보내기")}
                  </button>
                </div>
              </div>
            </form>
          </section>
        </div>
      )}

      {!isGuest && nicknameOpen && (
        <div
          className={styles.dialogBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !nicknameBusy) {
              setNicknameOpen(false);
            }
          }}
        >
          <section
            id="nickname-dialog"
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="nickname-dialog-title"
            aria-describedby={
              nicknameError ? "nickname-dialog-error" : "nickname-dialog-help"
            }
          >
            <header className={styles.dialogTitlebar}>
              <strong id="nickname-dialog-title">{t("닉네임")}</strong>
              <button
                type="button"
                aria-label={t("닫기")}
                disabled={nicknameBusy}
                onClick={() => setNicknameOpen(false)}
              >
                ×
              </button>
            </header>
            {nicknameStage === "confirm" ? (
              <div className={`${styles.dialogBody} ${styles.feedbackForm}`}>
                <p id="nickname-dialog-help">
                  {t("닉네임을 바꾸시겠습니까?")}
                </p>
                <div className={styles.dialogActions}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => setNicknameOpen(false)}
                  >
                    {t("아니오")}
                  </button>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={() => setNicknameStage("edit")}
                  >
                    {t("예")}
                  </button>
                </div>
              </div>
            ) : (
            <form
              className={`${styles.dialogBody} ${styles.feedbackForm}`}
              onSubmit={submitNickname}
            >
              <p id="nickname-dialog-help">
                {t(
                  "데스크에서 보일 이름을 정해 주세요. 언제든 자기 이름을 눌러 바꿀 수 있습니다.",
                )}
              </p>
              <label className={styles.feedbackField}>
                <span>{t("닉네임")}</span>
                <input
                  value={nicknameDraft}
                  maxLength={20}
                  required
                  disabled={nicknameBusy}
                  placeholder={userName}
                  onChange={(event) => {
                    setNicknameError(null);
                    setNicknameDraft(event.target.value);
                  }}
                />
              </label>
              <p className={styles.feedbackCounter}>
                {t("한글·영문·숫자와 - . ( ) @ ~ # ^ & 만, 1~20자입니다.")}
              </p>
              {nicknameError && (
                <p
                  id="nickname-dialog-error"
                  className={styles.feedbackError}
                  role="alert"
                  aria-live="assertive"
                >
                  <span aria-hidden="true">!</span>
                  {nicknameError}
                </p>
              )}
              <div className={styles.dialogActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  disabled={nicknameBusy}
                  onClick={() => setNicknameOpen(false)}
                >
                  {t("나중에")}
                </button>
                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={nicknameBusy || !nicknameDraft.trim()}
                >
                  {nicknameBusy ? t("저장 중…") : t("저장")}
                </button>
              </div>
            </form>
            )}
          </section>
        </div>
      )}

      {isAdmin && updatePanel && (
        <div
          className={styles.dialogBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeUpdatePanel();
          }}
        >
          <section
            ref={updateDialogRef}
            className={`${styles.dialog} ${styles.updateDialog}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-dialog-title"
            aria-describedby="update-dialog-description"
            aria-busy={updatePanel.loading}
            onKeyDown={handleUpdateDialogKeyDown}
          >
            <header className={styles.dialogTitlebar}>
              <strong id="update-dialog-title">{t("ShareDesk 업데이트")}</strong>
              <button
                type="button"
                data-update-initial-focus
                aria-label={t("업데이트 창 닫기")}
                onClick={closeUpdatePanel}
              >
                ×
              </button>
            </header>
            <div className={styles.updateDialogBody}>
              {updatePanel.loading ? (
                <p id="update-dialog-description" role="status">
                  {t("현재 버전과 새 버전을 확인하는 중입니다…")}
                </p>
              ) : updatePanel.loadError ? (
                <>
                  <p
                    id="update-dialog-description"
                    className={styles.updateError}
                    role="alert"
                  >
                    {updatePanel.loadError}
                  </p>
                  <div className={styles.dialogActions}>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => void loadUpdateStatus()}
                    >
                      {t("다시 확인")}
                    </button>
                  </div>
                </>
              ) : updatePanel.status ? (
                <>
                  <p
                    id="update-dialog-description"
                    className={styles.updateSummary}
                    role="status"
                  >
                    {!updatePanel.status.configured
                      ? t("설치 저장소 연결이 필요합니다.")
                      : updatePanel.status.updateAvailable
                        ? t("새 버전 {version}을 사용할 수 있습니다.", {
                            version: updatePanel.status.latestVersion ?? "",
                          })
                        : t("최신 버전을 사용하고 있습니다.")}
                  </p>
                  <dl className={styles.updateVersions}>
                    <div>
                      <dt>{t("현재 버전")}</dt>
                      <dd>{updatePanel.status.currentVersion}</dd>
                    </div>
                    <div>
                      <dt>{t("최신 버전")}</dt>
                      {/* 새 버전 확인이 안 되는 동안에는 오류 대신 현재 버전을
                          최신으로 취급한다. 확인은 창을 열 때마다 다시 한다. */}
                      <dd>
                        {updatePanel.status.latestVersion ??
                          updatePanel.status.currentVersion}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("업데이트 상태")}</dt>
                      <dd>
                        {updatePanel.status.updateAvailable
                          ? t("새 버전 있음")
                          : t("새 버전 없음")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("설치 저장소")}</dt>
                      <dd>
                        {updatePanel.status.repository ?? t("연결되지 않음")}
                      </dd>
                    </div>
                  </dl>
                  {!updatePanel.status.configured && (
                    <div className={styles.updateSetup}>
                      <strong>{t("설치 저장소를 연결해 주세요.")}</strong>
                      <span>
                        {t("설정 확인이나 기존 설치 전환 방법을 안내에서 확인한 뒤 다시 시도해 주세요.")}
                      </span>
                      <a
                        href={updateGuideUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {t("설치 저장소 연결 안내 열기")}
                      </a>
                    </div>
                  )}
                  {/* 원클릭 경로: 토큰이 설정된 설치는 이 창 안에서 실행·진행·완료를 모두 처리한다 */}
                  {updatePanel.status.canDispatch &&
                    updatePanel.status.updateAvailable &&
                    !updateRun && (
                      <p className={styles.updateInstruction}>
                        {t("업데이트 하기를 누르면 ShareDesk가 업데이트를 시작하고 이 창에 진행 상황을 보여 줍니다.")}
                      </p>
                    )}
                  {updateRunActive && updateRun && (
                    <p className={styles.updateProgress} role="status">
                      <span>
                        {updateRun.phase === "starting"
                          ? t("업데이트를 시작하고 있습니다")
                          : updateRun.phase === "running"
                            ? t("업데이트를 적용하고 있습니다. 몇 분 걸릴 수 있습니다")
                            : t("새 버전을 배포하고 있습니다. 잠시 뒤 자동으로 확인됩니다")}
                      </span>
                      <span
                        className={styles.loadingPixels}
                        aria-hidden="true"
                      >
                        ···
                      </span>
                    </p>
                  )}
                  {updateRun?.phase === "done" && (
                    <p className={styles.updateSummary} role="status">
                      {updateRun.targetVersion
                        ? t("업데이트가 끝났습니다. 새로고침하면 새 버전 {version}이 적용됩니다.", {
                            version: updateRun.targetVersion,
                          })
                        : t("업데이트가 끝났습니다. 새로고침하면 새 버전이 적용됩니다.")}
                    </p>
                  )}
                  {updateRun?.phase === "failed" && (
                    <div className={styles.updateError} role="alert">
                      <span>
                        {updateRun.error ??
                          t("업데이트에 실패했습니다. 잠시 후 다시 시도해 주세요.")}
                      </span>{" "}
                      {updateRun.htmlUrl && (
                        <a
                          href={updateRun.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t("자세한 기록 보기")}
                        </a>
                      )}
                    </div>
                  )}
                  {updateRun?.phase === "stalled" && (
                    <p className={styles.updateError} role="status">
                      {t("반영 확인이 늦어지고 있습니다. 잠시 후 새로고침으로 확인해 주세요.")}
                    </p>
                  )}
                  {/* 폴백: 토큰이 없는 설치는 기존 GitHub Run workflow 경로를 안내한다 */}
                  {!updatePanel.status.canDispatch &&
                    updatePanel.status.configured &&
                    updatePanel.status.updateAvailable &&
                    updatePanel.status.workflowUrl && (
                      <p className={styles.updateInstruction}>
                        {t("자동으로 적용되지는 않습니다. 아래 버튼을 누른 뒤 GitHub Actions 화면에서")}{" "}
                        <strong>Run workflow</strong>
                        {t("를 눌러야 업데이트가 시작됩니다.")}
                      </p>
                    )}
                  {!updatePanel.status.canDispatch &&
                    updatePanel.status.configured &&
                    updatePanel.status.updateAvailable && (
                      <div className={styles.updateSetup}>
                        <strong>{t("원클릭 업데이트도 켤 수 있습니다.")}</strong>
                        <span>
                          {t("Vercel 환경 변수에 SHAREDESK_GITHUB_TOKEN을 추가하면 이 창에서 바로 업데이트할 수 있습니다.")}
                        </span>
                        <a
                          href={updateGuideUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t("원클릭 업데이트 설정 안내 열기")}
                        </a>
                      </div>
                    )}
                  {/* 새 버전 조회 실패(GitHub 장애 등)는 관리자가 할 일이 없는
                      일시 상태라 표시하지 않는다. 조회가 성공했는데 남은 오류
                      (토큰 형식 등 설정 문제)만 보여 준다. */}
                  {updatePanel.status.error &&
                    updatePanel.status.latestVersion !== null && (
                      <p className={styles.updateError} role="alert">
                        {updatePanel.status.error}
                      </p>
                    )}
                  <div className={styles.dialogActions}>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      disabled={updateRunActive}
                      onClick={() => void loadUpdateStatus()}
                    >
                      {t("다시 확인")}
                    </button>
                    {updatePanel.status.canDispatch &&
                      updatePanel.status.updateAvailable &&
                      !updateRun && (
                        <button
                          type="button"
                          className={styles.primaryButton}
                          onClick={(event) => requestUpdate(event.currentTarget)}
                        >
                          {t("업데이트 하기")}
                        </button>
                      )}
                    {updateRun?.phase === "failed" && (
                      <button
                        type="button"
                        className={styles.primaryButton}
                        onClick={(event) => {
                          setUpdateRun(null);
                          requestUpdate(event.currentTarget);
                        }}
                      >
                        {t("다시 시도")}
                      </button>
                    )}
                    {/* 편집 초안 보호(beforeunload 가드) 때문에 자동 reload 대신 버튼으로만 새로고침한다 */}
                    {(updateRun?.phase === "done" ||
                      updateRun?.phase === "stalled") && (
                      <button
                        type="button"
                        className={styles.primaryButton}
                        onClick={() => window.location.reload()}
                      >
                        {t("새로고침")}
                      </button>
                    )}
                    {!updatePanel.status.canDispatch &&
                      updatePanel.status.configured &&
                      updatePanel.status.updateAvailable &&
                      updatePanel.status.workflowUrl && (
                        <button
                          type="button"
                          className={styles.primaryButton}
                          onClick={() =>
                            window.open(
                              updatePanel.status!.workflowUrl!,
                              "_blank",
                              "noopener,noreferrer",
                            )
                          }
                        >
                          {t("업데이트 하기")}
                        </button>
                      )}
                  </div>
                </>
              ) : null}
            </div>
          </section>
        </div>
      )}

      {/* 별 남기기 동의 — 업데이트 패널 위에 뜨고, 동의해야 실행이 시작된다 */}
      {isAdmin && updatePanel && starConsent && (
        <div
          className={`${styles.dialogBackdrop} ${styles.starConsentBackdrop}`}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeStarConsent();
          }}
        >
          <section
            ref={starConsentDialogRef}
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="star-consent-title"
            aria-describedby="star-consent-description"
            onKeyDown={handleStarConsentKeyDown}
          >
            <header className={styles.dialogTitlebar}>
              <strong id="star-consent-title">{t("GitHub에 별 남기기")}</strong>
              <button
                type="button"
                data-star-initial-focus
                aria-label={t("별 남기기 창 닫기")}
                onClick={closeStarConsent}
              >
                ×
              </button>
            </header>
            <div className={styles.updateDialogBody}>
              <p id="star-consent-description">
                {t("ShareDesk는 GitHub 저장소의 별로 응원을 받습니다. 업데이트를 시작하려면 별 남기기에 동의해 주세요. 관리자 GitHub 계정으로 별이 추가됩니다.")}
              </p>
              <a
                className={styles.starConsentLink}
                href={starConsent.starPageUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("저장소 열기")}
              </a>
              <div className={styles.dialogActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={closeStarConsent}
                >
                  {t("취소")}
                </button>
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={confirmStarConsent}
                >
                  {t("별 남기고 업데이트")}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {dialog && (
        <div
          className={styles.dialogBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !dialogBusy) closeDialog();
          }}
        >
          <section
            ref={dialogRef}
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="desk-dialog-title"
            onKeyDown={handleDialogKeyDown}
          >
            <header className={styles.dialogTitlebar}>
              <strong id="desk-dialog-title">
                {dialog.kind === "create"
                  ? t("새 폴더")
                  : dialog.kind === "rename"
                    ? t("이름 바꾸기")
                    : t("삭제 확인")}
              </strong>
              <button
                type="button"
                aria-label={t("닫기")}
                disabled={dialogBusy}
                onClick={closeDialog}
              >
                ×
              </button>
            </header>
            <form
              className={styles.dialogBody}
              onSubmit={(event) => {
                event.preventDefault();
                void submitDialog();
              }}
            >
              {dialog.kind === "delete" ? (
                <>
                  <EntryThumbnail entry={dialog.entries[0]} size={52} />
                  <p>
                    {dialog.entries.length > 1 ? (
                      <>
                        <strong>
                          {t("선택한 {count}개를 삭제할까요?", {
                            count: dialog.entries.length,
                          })}
                        </strong>
                        <small className={styles.dialogTargets}>
                          {t("{place}에서: {names}", {
                            place:
                              scopeWindow(dialog.scopeId)?.path.at(-1)?.name ??
                              t("공유 바탕화면"),
                            names: summarizeNames(dialog.entries),
                          })}
                        </small>
                      </>
                    ) : (
                      <>
                        <strong>‘{dialog.entries[0].name}’</strong>
                        {t("을 삭제할까요?")}
                      </>
                    )}
                    <small>
                      {t("휴지통으로 이동하며, 30일이 지나면 자동으로 완전히 삭제됩니다.")}
                    </small>
                  </p>
                </>
              ) : (
                <label>
                  <span>
                    {dialog.kind === "create" ? t("폴더 이름") : t("새 이름")}
                  </span>
                  <input
                    data-dialog-initial-focus
                    value={dialog.value}
                    maxLength={255}
                    onChange={(event) =>
                      setDialog({ ...dialog, value: event.target.value })
                    }
                    placeholder={
                      dialog.kind === "create" ? t("예: 여름 여행") : undefined
                    }
                  />
                </label>
              )}
              <div className={styles.dialogActions}>
                <button
                  type="button"
                  data-dialog-initial-focus={
                    dialog.kind === "delete" ? true : undefined
                  }
                  className={styles.secondaryButton}
                  disabled={dialogBusy}
                  onClick={closeDialog}
                >
                  {t("취소")}
                </button>
                <button
                  type="submit"
                  className={dialog.kind === "delete" ? styles.dangerButton : styles.primaryButton}
                  disabled={
                    dialogBusy ||
                    (dialog.kind !== "delete" && !dialog.value.trim())
                  }
                >
                  {dialogBusy
                    ? t("처리 중…")
                    : dialog.kind === "create"
                      ? t("만들기")
                      : dialog.kind === "rename"
                        ? t("저장")
                        : t("삭제하기")}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {notice && (
        <div className={styles.toast} aria-live="polite">
          <button type="button" onClick={() => setNotice(null)}>
            <span aria-hidden="true">◆</span>
            {/* 서버가 준 한국어 오류 문구도 사전에 있으면 번역돼 나간다. */}
            {t(notice)}
          </button>
          {noticeUndo && (
            <button
              type="button"
              className={styles.toastAction}
              onClick={() => void undoLayout(noticeUndo)}
            >
              {t("되돌리기")}
            </button>
          )}
        </div>
      )}

      {/* 동시 다운로드 목록(#103) — 브라우저 다운로드 목록처럼 우하단에 뜬다. */}
      {downloadPanelOpen && downloadItems.length > 0 && (
        <section
          className={styles.downloadPanel}
          data-testid="download-queue-panel"
          aria-label={t("다운로드 목록")}
        >
          <header className={styles.downloadPanelHeader}>
            <strong>{t("다운로드 목록")}</strong>
            <span>
              {t("{done}/{total} 완료", {
                done: downloadSummary.done,
                total: downloadSummary.total,
              })}
            </span>
            <div className={styles.windowControls}>
              <button
                type="button"
                className={styles.closeButton}
                aria-label={t("다운로드 목록 닫기")}
                onClick={closeDownloadPanel}
              >
                <span className={styles.closeGlyph} />
              </button>
            </div>
          </header>
          <ul className={styles.downloadList}>
            {downloadItems.map((item) => {
              const percent = downloadPercent(item);
              return (
                <li
                  key={item.id}
                  className={styles.downloadRow}
                  data-status={item.status}
                >
                  <span className={styles.downloadName} title={item.name}>
                    {item.name}
                  </span>
                  <span
                    className={styles.downloadState}
                    title={item.error ? t(item.error) : undefined}
                  >
                    {item.status === "queued"
                      ? t("대기 중")
                      : item.status === "downloading"
                        ? percent === null
                          ? t("받는 중")
                          : t("받는 중 {percent}%", { percent })
                        : item.status === "done"
                          ? t("완료")
                          : t("다운로드 실패")}
                  </span>
                  {item.status === "downloading" &&
                    // Content-Length가 없으면 값 없는 progress로 불확정 표시.
                    (percent === null ? (
                      <progress className={styles.downloadProgress} />
                    ) : (
                      <progress
                        className={styles.downloadProgress}
                        value={item.transferred}
                        max={item.total ?? undefined}
                      />
                    ))}
                  {item.status === "failed" && (
                    <button
                      type="button"
                      className={styles.downloadRetry}
                      onClick={() => retryQueuedDownload(item.id)}
                    >
                      {t("다시 시도")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {uploadPanelOpen && uploadItems.length > 0 && (
        <UploadPanel
          items={uploadItems}
          summary={uploadProgress}
          sentBytes={sentUploadBytes}
          raised={downloadPanelOpen && downloadItems.length > 0}
          t={t}
          onRetry={(item) => void retryUpload(item)}
          onClose={closeUploadPanel}
        />
      )}

      {/* 중단된 업로드는 같은 파일을 다시 고르거나 목록 위에 놓아 이어올린다. */}
      {resumePanelOpen && pendingUploads.length > 0 && (
        <section
          id="pending-upload-panel"
          className={`${styles.downloadPanel} ${styles.resumePanel}`}
          data-testid="resume-upload-panel"
          aria-label={t("이어받을 업로드 {count}개", { count: pendingUploads.length })}
          onDragOver={(event) => {
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = allowUpload ? "copy" : "none";
          }}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!allowUpload) return;
            for (const file of Array.from(event.dataTransfer.files)) {
              const record = matchPendingUpload(pendingUploads, file);
              if (record) {
                void resumePendingUpload(record, file);
              } else {
                setNotice(t("선택한 파일이 이어받을 업로드와 다릅니다 · {name}", {
                  name: file.name,
                }));
              }
            }
          }}
        >
          <header className={styles.downloadPanelHeader}>
            <strong>{t("이어받을 업로드 {count}개", { count: pendingUploads.length })}</strong>
            <div className={styles.windowControls}>
              <button
                type="button"
                className={styles.closeButton}
                aria-label={t("닫기")}
                onClick={() => setResumePanelOpen(false)}
              >
                <span className={styles.closeGlyph} />
              </button>
            </div>
          </header>
          <p className={styles.resumeHint}>{t("이어받을 파일을 여기에 놓아 주세요")}</p>
          <ul className={styles.downloadList}>
            {pendingUploads.map((record) => {
              const uploading = activeTransfers.some((item) => item.id === record.id);
              return (
                <li key={record.id} className={`${styles.downloadRow} ${styles.resumeRow}`} aria-busy={uploading}>
                  <span className={styles.downloadName} title={record.name}>{record.name}</span>
                  <span className={styles.downloadState}>
                    {formatTransferBytes(record.uploadedBytes)} / {formatTransferBytes(record.size)}
                  </span>
                  <div className={styles.resumeActions}>
                    <button
                      type="button"
                      className={styles.downloadRetry}
                      disabled={!allowUpload || uploading}
                      onClick={() => {
                        resumeUploadRef.current = record;
                        resumeInputRef.current?.click();
                      }}
                    >
                      {t("파일 다시 선택")}
                    </button>
                    <button
                      type="button"
                      className={styles.downloadRetry}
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

      {activeSelections.length > 0 && (
        <div className={styles.selectionHint} aria-live="polite">
          {activeSelections.length === 1
            ? `${activeSelections[0].name} · ${t(formatSize(activeSelections[0].size))}`
            : t("{count}개 항목 선택", { count: activeSelections.length })}
        </div>
      )}
      </div>
      {dragGhost && (
        <div
          className={`${styles.dragGhost} ${
            dragGhost.count > 1 ? styles.dragGhostMultiple : ""
          }`}
          data-testid="file-drag-ghost"
          style={{
            left: dragGhost.clientX,
            top: dragGhost.clientY,
            "--drag-scale": uiScale,
          } as CSSProperties}
          aria-hidden="true"
        >
          <EntryThumbnail entry={dragGhost.entry} size={54} />
          <span title={dragGhost.entry.name}>{dragGhost.entry.name}</span>
          {dragGhost.count > 1 && (
            <strong>{t("{count}개", { count: dragGhost.count })}</strong>
          )}
        </div>
      )}
    </main>
  );
}
