import type { DetailColumn } from "./entry-info";
import { isSortOrder, NAME_ORDER, type SortOrder } from "./entry-sort";
import {
  gridColumnsFor,
  gridSpot,
  ICON_HEIGHT,
  ICON_INSET_X,
  ICON_INSET_Y,
  ICON_WIDTH,
  type Spot,
} from "./icon-grid";

// 폴더를 보는 방법(#56·#57). 개인 취향이라 이 브라우저에만 남긴다.
export type FolderView = {
  // 참이면 자세히 보기, 거짓이면 아이콘.
  details: boolean;
  // 아이콘의 순서. null이면 모두가 함께 쓰는 자리 그대로다.
  icons: SortOrder | null;
  // 자세히 보기의 순서는 따로 둔다 — 제목 칸을 눌러 보다 아이콘으로 돌아와도 자리가 그대로다.
  rows: SortOrder;
};

export const SHARED_VIEW: FolderView = {
  details: false,
  icons: null,
  rows: NAME_ORDER,
};

/** 지금 화면에 쓰이는 순서. 함께 쓰는 자리면 null. */
export function shownOrder(view: FolderView): SortOrder | null {
  return view.details ? view.rows : view.icons;
}

export function withOrder(view: FolderView, order: SortOrder | null): FolderView {
  return view.details
    ? { ...view, rows: order ?? NAME_ORDER }
    : { ...view, icons: order };
}

// ── 폴더마다 기억하기 ────────────────────────────────────────────────────────

export type FolderViews = Readonly<Record<string, FolderView>>;

const STORAGE_KEY = "sharedesk.folder-views";
// 최근에 바꾼 폴더부터 이만큼만 남긴다.
const REMEMBERED_FOLDERS = 300;

export function parseFolderViews(raw: string | null): FolderViews {
  try {
    const saved: unknown = JSON.parse(raw ?? "{}");
    if (!saved || typeof saved !== "object") return {};
    return Object.fromEntries(
      Object.entries(saved as Record<string, Partial<FolderView> | null>).map(
        ([folderId, view]) => [
          folderId,
          {
            details: view?.details === true,
            icons: isSortOrder(view?.icons) ? view.icons : null,
            rows: isSortOrder(view?.rows) ? view.rows : NAME_ORDER,
          },
        ],
      ),
    );
  } catch {
    return {};
  }
}

/** 이 폴더의 것을 맨 뒤(가장 최근)로 옮겨 적고, 넘치면 오래된 것부터 버린다. */
export function rememberView(
  views: FolderViews,
  folderId: string,
  view: FolderView,
): FolderViews {
  const others = Object.entries(views).filter(([id]) => id !== folderId);
  return Object.fromEntries(
    [...others, [folderId, view] as const].slice(-REMEMBERED_FOLDERS),
  );
}

export function readFolderViews(): FolderViews {
  try {
    return parseFolderViews(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    // 저장소 접근이 막힌 브라우저에서는 언제나 함께 쓰는 자리로 연다.
    return {};
  }
}

// 다른 탭에서 바꾼 폴더를 덮지 않게, 저장된 것을 다시 읽어 이 폴더만 바꾼다.
export function saveFolderView(folderId: string, view: FolderView): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(rememberView(readFolderViews(), folderId, view)),
    );
  } catch {
    // 저장이 막혀도 지금 창에는 적용된다.
  }
}

// 폰 목록의 순서(#58). 폰에는 함께 쓰는 자리가 없어 모든 폴더에 하나만 둔다.
const LIST_ORDER_KEY = "sharedesk.list-order";

export function readListOrder(): SortOrder {
  try {
    const saved: unknown = JSON.parse(
      window.localStorage.getItem(LIST_ORDER_KEY) ?? "null",
    );
    return isSortOrder(saved) ? saved : NAME_ORDER;
  } catch {
    return NAME_ORDER;
  }
}

export function saveListOrder(order: SortOrder): void {
  try {
    window.localStorage.setItem(LIST_ORDER_KEY, JSON.stringify(order));
  } catch {
    // 저장이 막혀도 지금 화면에는 적용된다.
  }
}

// ── 순서대로 놓기 ────────────────────────────────────────────────────────────

export type EntryBox = Spot & { width: number; height: number };

export type Arrangement<T> = {
  // 화면에 놓인 순서.
  entries: T[];
  boxes: ReadonlyMap<string, EntryBox>;
  width: number;
  height: number;
  // 자세히 보기일 때만 있다.
  columns: readonly DetailColumn[] | null;
};

type Keyed = { layoutKey: string };

function arranged<T extends Keyed>(
  entries: T[],
  boxOf: (index: number) => EntryBox,
  columns: readonly DetailColumn[] | null,
): Arrangement<T> {
  const boxes = entries.map((_, index) => boxOf(index));
  return {
    entries,
    boxes: new Map(
      entries.map((entry, index) => [entry.layoutKey, boxes[index]]),
    ),
    width: Math.max(0, ...boxes.map((box) => box.x + box.width)),
    height: Math.max(0, ...boxes.map((box) => box.y + box.height)),
    columns,
  };
}

/** 이 너비에 들어가는 만큼 한 줄에 놓는다. cells를 주면 그 칸에 차례로 놓는다(바탕화면). */
export function arrangeIcons<T extends Keyed>(
  entries: T[],
  { width, cells }: { width: number; cells?: readonly Spot[] },
): Arrangement<T> {
  const columns = gridColumnsFor(width);
  // 칸이 모자라면 아래로 이어서 놓는다. 화면은 그만큼 스크롤된다.
  const fits = cells !== undefined && entries.length <= cells.length;
  const icons = arranged(
    entries,
    (index) => ({
      ...(fits ? cells[index] : gridSpot(index, columns)),
      width: ICON_WIDTH,
      height: ICON_HEIGHT,
    }),
    null,
  );
  return {
    ...icons,
    width: icons.width + ICON_INSET_X,
    height: icons.height + ICON_INSET_Y,
  };
}

export const DETAIL_ROW_HEIGHT = 28;

export function columnsWidth(columns: readonly DetailColumn[]): number {
  return columns.reduce((sum, column) => sum + column.width, 0);
}

export function arrangeRows<T extends Keyed>(
  entries: T[],
  { width, columns }: { width: number; columns: readonly DetailColumn[] },
): Arrangement<T> {
  const rowWidth = Math.max(width, columnsWidth(columns));
  return arranged(
    entries,
    (index) => ({
      x: 0,
      y: index * DETAIL_ROW_HEIGHT,
      width: rowWidth,
      height: DETAIL_ROW_HEIGHT,
    }),
    columns,
  );
}
