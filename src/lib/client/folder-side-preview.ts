import type {
  DesktopArrowKey,
  DesktopSelectableIcon,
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

// 아이콘은 격자에 맞지 않게 놓일 수 있다. 세로로 반 칸 안쪽이면 눈에 보이는 대로 같은 줄로 친다.
export function previewRows(
  icons: readonly DesktopSelectableIcon[],
): DesktopSelectableIcon[][] {
  const rows: DesktopSelectableIcon[][] = [];
  for (const icon of [...icons].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.at(-1);
    if (row && icon.y - row[0].y < icon.height / 2) row.push(icon);
    else rows.push([icon]);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x || a.y - b.y));
}

// 화면에 놓인 자리에서 다음에 볼 파일(#45). 좌우는 읽는 순서로 앞뒤, 위아래는 윗줄·아랫줄에서
// 가로로 가장 가까운 것이고 그쪽에 줄이 없으면 앞뒤로 넘긴다. 맨 끝에서는 null.
export function nextPreviewKey(
  icons: readonly DesktopSelectableIcon[],
  currentKey: string,
  arrow: DesktopArrowKey,
): string | null {
  const rows = previewRows(icons);
  const ordered = rows.flat();
  const index = ordered.findIndex((icon) => icon.layoutKey === currentKey);
  if (index < 0) return ordered[0]?.layoutKey ?? null;
  const step = arrow === "ArrowLeft" || arrow === "ArrowUp" ? -1 : 1;
  if (arrow === "ArrowUp" || arrow === "ArrowDown") {
    const current = ordered[index];
    const row = rows[rows.findIndex((icons) => icons.includes(current)) + step];
    if (row) {
      return row.reduce((best, icon) =>
        Math.abs(icon.x - current.x) < Math.abs(best.x - current.x) ? icon : best,
      ).layoutKey;
    }
  }
  return ordered[index + step]?.layoutKey ?? null;
}
