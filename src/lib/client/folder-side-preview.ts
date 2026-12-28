import { previewKindOf } from "@/lib/preview";

export type FolderSidePreviewEntry = {
  layoutKey: string;
  name: string;
  isFolder: boolean;
  mimeType: string | null;
};

export function folderImagePreviewEntries<T extends FolderSidePreviewEntry>(
  entries: readonly T[],
) {
  return entries.filter(
    (entry) => !entry.isFolder && previewKindOf(entry) === "image",
  );
}

// 지금 이미지에서 가까운 순서(다음, 이전, 다다음…) — 미리 받아 둘 차례.
export function nearbyFolderImages<T>(
  images: readonly T[],
  index: number,
  distance: number,
): T[] {
  const nearby: T[] = [];
  for (let step = 1; step <= distance; step += 1) {
    if (index + step < images.length) nearby.push(images[index + step]);
    if (index - step >= 0) nearby.push(images[index - step]);
  }
  return nearby;
}

export function adjacentFolderImagePreviewKey<
  T extends FolderSidePreviewEntry,
>(
  entries: readonly T[],
  currentLayoutKey: string,
  direction: -1 | 1,
) {
  const previewEntries = folderImagePreviewEntries(entries);
  const currentIndex = previewEntries.findIndex(
    (entry) => entry.layoutKey === currentLayoutKey,
  );
  if (currentIndex < 0) return previewEntries.at(0)?.layoutKey ?? null;
  const nextIndex = currentIndex + direction;
  if (nextIndex < 0 || nextIndex >= previewEntries.length) return null;
  return previewEntries[nextIndex].layoutKey;
}
