import type { EntryMedia } from "@/lib/storage/types";

// 목록을 줄 세우는 규칙(#56~#58). 데스크의 아이콘과 자세히 보기, 폰 목록이 함께 쓴다.
export const SORT_KEYS = [
  "name",
  "modified",
  "created",
  "taken",
  "kind",
  "size",
  "pixels",
  "duration",
  "camera",
  "uploader",
] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortOrder = { key: SortKey; descending: boolean };

export const NAME_ORDER: SortOrder = { key: "name", descending: false };

// 메뉴에 늘 내놓는 기준. 나머지는 자세히 보기의 제목 칸에서만 고른다.
export const MENU_SORT_KEYS = [
  "name",
  "modified",
  "created",
  "taken",
  "kind",
  "size",
] as const satisfies readonly SortKey[];

export const SORT_LABELS: Record<SortKey, string> = {
  name: "이름",
  modified: "고친 날짜",
  created: "올린 날짜",
  taken: "찍은 날짜",
  kind: "종류",
  size: "크기",
  pixels: "가로×세로",
  duration: "길이",
  camera: "카메라",
  uploader: "올린 사람",
};

const LARGEST_FIRST: ReadonlySet<SortKey> = new Set([
  "modified",
  "created",
  "taken",
  "size",
  "pixels",
  "duration",
]);

/** 기준을 새로 고르면 날짜는 최신부터, 크기는 큰 것부터 본다. 다시 고르면 거꾸로 돌린다. */
export function pressSortKey(
  current: SortOrder | null,
  key: SortKey,
): SortOrder {
  return {
    key,
    descending:
      current?.key === key ? !current.descending : LARGEST_FIRST.has(key),
  };
}

export function isSortOrder(value: unknown): value is SortOrder {
  const order = value as Partial<SortOrder> | null;
  return (
    typeof order?.descending === "boolean" &&
    (SORT_KEYS as readonly unknown[]).includes(order.key)
  );
}

export interface SortableEntry {
  name: string;
  isFolder: boolean;
  size: number | null;
  modifiedAt?: string | null;
  createdAt?: string;
  media?: EntryMedia;
}

/** 파일 이름의 확장자(대문자). 없거나 확장자로 보기에 너무 길면 null. */
export function fileExtension(name: string): string | null {
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot + 1) : "";
  return extension && extension.length <= 12 ? extension.toUpperCase() : null;
}

// 숫자는 크기로 견준다 — IMG_2가 IMG_10보다 앞이다.
const collator = new Intl.Collator("ko", { numeric: true });

function time(value: string | null | undefined): number | null {
  const parsed = Date.parse(value ?? "");
  return Number.isFinite(parsed) ? parsed : null;
}

function sortValue(
  entry: SortableEntry,
  key: SortKey,
  uploader: string | null,
): string | number | null {
  const media = entry.media;
  switch (key) {
    case "name":
      return entry.name;
    case "modified":
      return time(entry.modifiedAt);
    case "created":
      return time(entry.createdAt);
    case "taken":
      return time(media?.takenAt);
    case "kind":
      return entry.isFolder ? null : fileExtension(entry.name);
    case "size":
      return entry.size;
    case "pixels":
      return media?.width && media.height ? media.width * media.height : null;
    case "duration":
      return media?.duration ?? null;
    case "camera":
      return media?.camera ?? null;
    case "uploader":
      return uploader;
  }
}

/**
 * 폴더를 언제나 위에 두고 그 안에서 순서대로 놓는다. 값을 모르는 항목은 오름차순이든
 * 내림차순이든 맨 뒤로 보내고, 값이 같으면 이름순이다. 원본은 건드리지 않는다.
 */
export function sortedBy<T extends SortableEntry>(
  entries: readonly T[],
  { key, descending }: SortOrder,
  uploaderOf: (entry: T) => string | null = () => null,
): T[] {
  const turn = descending ? -1 : 1;
  return entries
    .map((entry) => ({ entry, value: sortValue(entry, key, uploaderOf(entry)) }))
    .sort((left, right) => {
      if (left.entry.isFolder !== right.entry.isFolder) {
        return left.entry.isFolder ? -1 : 1;
      }
      const a = left.value;
      const b = right.value;
      const difference =
        a === null || b === null
          ? (a === null ? 1 : 0) - (b === null ? 1 : 0)
          : typeof a === "string" || typeof b === "string"
            ? collator.compare(String(a), String(b)) * turn
            : (a - b) * turn;
      return difference || collator.compare(left.entry.name, right.entry.name);
    })
    .map(({ entry }) => entry);
}
