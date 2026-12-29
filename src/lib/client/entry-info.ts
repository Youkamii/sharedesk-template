import type { EntryMedia } from "@/lib/storage/types";
import { fileExtension, type SortKey } from "./entry-sort";

// 파일 정보를 글로 적는 규칙(#55·#57·#58). 자세히 보기, 속성 창, 폰 화면이 함께 쓴다.

type Translate = (
  text: string,
  vars?: Record<string, string | number>,
) => string;

const two = (value: number) => String(value).padStart(2, "0");

/** 표에서 자릿수가 맞는 날짜 — 2026-12-29 14:05. 모르면 빈 글. */
export function formatDateTime(iso: string | null | undefined): string {
  const date = new Date(iso ?? "");
  if (Number.isNaN(date.getTime())) return "";
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  return `${day} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** 영상 길이 — 0:07, 1:02:03. */
export function formatDuration(seconds: number): string {
  const whole = Math.max(1, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(whole % 60)}`
    : `${minutes}:${two(whole % 60)}`;
}

export function formatPixels({ width, height }: EntryMedia): string {
  return width && height ? `${width}×${height}` : "";
}

const trimmed = (value: number) => String(Number(value.toFixed(1)));

/** 촬영 값 — f/2.8 · 1/250s · ISO 400 · 35mm. */
export function formatShot(media: EntryMedia): string {
  const { aperture, exposure, iso, focalLength } = media;
  return [
    aperture && `f/${trimmed(aperture)}`,
    exposure &&
      (exposure < 0.4 ? `1/${Math.round(1 / exposure)}s` : `${trimmed(exposure)}s`),
    iso && `ISO ${Math.round(iso)}`,
    focalLength && `${trimmed(focalLength)}mm`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function kindLabel(
  entry: { isFolder: boolean; name: string },
  t: Translate,
): string {
  if (entry.isFolder) return t("폴더");
  const extension = fileExtension(entry.name);
  return extension ? t("{extension} 파일", { extension }) : t("파일");
}

/** 속성에 적을 사진·영상 정보. 아는 것만 [이름, 값]으로 준다. */
export function mediaFacts(
  media: EntryMedia | null | undefined,
): Array<[label: string, value: string]> {
  if (!media) return [];
  const facts: Array<[string, string]> = [
    ["찍은 날짜", formatDateTime(media.takenAt)],
    ["가로×세로", formatPixels(media)],
    ["길이", media.duration ? formatDuration(media.duration) : ""],
    ["카메라", media.camera ?? ""],
    ["렌즈", media.lens ?? ""],
    ["촬영 값", formatShot(media)],
  ];
  return facts.filter(([, value]) => value);
}

// ── 자세히 보기의 칸(#57) ────────────────────────────────────────────────────

export type DetailColumn = {
  id: SortKey | "shot";
  label: string;
  width: number;
  // 숫자는 오른쪽에 맞춰야 자릿수가 견줘진다.
  numeric?: boolean;
};

export type DetailEntry = {
  name: string;
  isFolder: boolean;
  size: number | null;
  modifiedAt?: string | null;
  createdAt?: string;
  media?: EntryMedia;
};

// 이름 칸은 창이 넓어지는 만큼 함께 넓어진다.
export const NAME_COLUMN_MIN_WIDTH = 190;

const COLUMNS: readonly DetailColumn[] = [
  { id: "name", label: "이름", width: NAME_COLUMN_MIN_WIDTH },
  { id: "modified", label: "고친 날짜", width: 134 },
  { id: "kind", label: "종류", width: 76 },
  { id: "size", label: "크기", width: 68, numeric: true },
  { id: "uploader", label: "올린 사람", width: 88 },
  { id: "created", label: "올린 날짜", width: 134 },
  { id: "taken", label: "찍은 날짜", width: 134 },
  { id: "pixels", label: "가로×세로", width: 96, numeric: true },
  { id: "duration", label: "길이", width: 62, numeric: true },
  { id: "camera", label: "카메라", width: 160 },
  { id: "shot", label: "촬영 값", width: 240 },
];

// 같은 칸들이면 같은 배열을 돌려주어, 줄마다 다시 그리지 않게 한다.
const columnSets = new Map<string, readonly DetailColumn[]>();

/** 이 폴더에 보일 칸. 사진·영상 칸은 채울 값이 하나라도 있을 때만 낸다. */
export function detailColumns(
  entries: readonly DetailEntry[],
  { uploader }: { uploader: boolean },
): readonly DetailColumn[] {
  const some = (has: (media: EntryMedia) => unknown) =>
    entries.some(({ media }) => media && has(media));
  const shown = COLUMNS.filter(({ id }) => {
    switch (id) {
      case "uploader":
        return uploader;
      case "taken":
        return some((media) => media.takenAt);
      case "pixels":
        return some((media) => media.width);
      case "duration":
        return some((media) => media.duration);
      case "camera":
        return some((media) => media.camera);
      case "shot":
        return some(formatShot);
      default:
        return true;
    }
  });
  const key = shown.map(({ id }) => id).join();
  const known = columnSets.get(key) ?? shown;
  columnSets.set(key, known);
  return known;
}

export function detailText(
  entry: DetailEntry,
  column: DetailColumn["id"],
  uploader: string | null,
  t: Translate,
  formatSize: (bytes: number) => string,
): string {
  const media = entry.media ?? {};
  switch (column) {
    case "name":
      return entry.name;
    case "modified":
      return formatDateTime(entry.modifiedAt);
    case "created":
      return formatDateTime(entry.createdAt);
    case "taken":
      return formatDateTime(media.takenAt);
    case "kind":
      return kindLabel(entry, t);
    case "size":
      return entry.size === null ? "" : formatSize(entry.size);
    case "pixels":
      return formatPixels(media);
    case "duration":
      return media.duration ? formatDuration(media.duration) : "";
    case "camera":
      return media.camera ?? "";
    case "shot":
      return formatShot(media);
    case "uploader":
      return uploader ?? "";
  }
}
