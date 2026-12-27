import { previewKindOf } from "@/lib/preview";

type ThumbnailEntry = Parameters<typeof previewKindOf>[0];

// 썸네일을 청할 형식. 글·문서는 작은 그림으로 줄이면 흰 종이로만 보여서 아이콘이 낫다.
export function thumbnailKind(
  entry: ThumbnailEntry,
): "image" | "video" | "pdf" | null {
  const kind = previewKindOf(entry);
  if (kind === "image" || kind === "video") return kind;
  // previewKindOf는 PDF로 변환해 보여 주는 문서도 "pdf"라고 답한다.
  return kind === "pdf" &&
    (entry.mimeType === "application/pdf" || /\.pdf$/i.test(entry.name))
    ? "pdf"
    : null;
}

// 저장소가 썸네일을 만드는 데 몇 초에서 몇 분이 걸린다. 방금 올린 파일만 몇 번 더 청한다.
const RETRY_DELAYS_MS = [4_000, 10_000, 30_000, 90_000];
const FRESH_UPLOAD_MS = 10 * 60 * 1000;

export function thumbnailRetryDelay(
  modifiedAt: string | null,
  attempt: number,
  now = Date.now(),
): number | null {
  const modified = modifiedAt ? Date.parse(modifiedAt) : Number.NaN;
  if (!(now - modified < FRESH_UPLOAD_MS)) return null;
  return RETRY_DELAYS_MS[attempt] ?? null;
}
