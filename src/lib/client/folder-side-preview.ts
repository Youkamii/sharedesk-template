import {
  type DesktopArrowKey,
  type DesktopSelectableIcon,
  desktopSpatialLayoutKeys,
  nextDesktopLayoutKey,
} from "./desktop-keyboard-selection";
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

// 화면에 놓인 자리에서 다음에 볼 파일(#45). 좌우는 읽는 순서로 앞뒤, 위아래는 가장 가까운
// 윗줄·아랫줄이고 그쪽에 더 없으면 앞뒤로 넘긴다. 맨 끝에서는 null.
export function nextPreviewKey(
  icons: readonly DesktopSelectableIcon[],
  currentKey: string,
  arrow: DesktopArrowKey,
): string | null {
  const ordered = desktopSpatialLayoutKeys(icons);
  const index = ordered.indexOf(currentKey);
  if (index < 0) return ordered[0] ?? null;
  if (arrow === "ArrowUp" || arrow === "ArrowDown") {
    const vertical = nextDesktopLayoutKey(icons, currentKey, arrow);
    if (vertical) return vertical;
  }
  const step = arrow === "ArrowLeft" || arrow === "ArrowUp" ? -1 : 1;
  return ordered[index + step] ?? null;
}
