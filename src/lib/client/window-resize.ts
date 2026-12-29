export type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export const RESIZE_EDGES: readonly ResizeEdge[] = [
  "n", "s", "e", "w", "ne", "nw", "se", "sw",
];

export type WindowRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type WindowLimits = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  minWidth: number;
  minHeight: number;
};

function between(value: number, min: number, max: number) {
  return Math.min(Math.max(min, max), Math.max(min, value));
}

// 끄는 변만 움직이고 반대쪽 변은 제자리에 둔다(#46). limits는 창이 넘을 수 없는 화면 안쪽 선이다.
export function resizeWindowRect(
  origin: WindowRect,
  edge: ResizeEdge,
  delta: { x: number; y: number },
  limits: WindowLimits,
): WindowRect {
  let { x, y, width, height } = origin;
  if (edge.includes("e")) {
    width = between(width + delta.x, limits.minWidth, limits.right - x);
  } else if (edge.includes("w")) {
    const right = origin.x + origin.width;
    width = between(width - delta.x, limits.minWidth, right - limits.left);
    x = right - width;
  }
  if (edge.includes("s")) {
    height = between(height + delta.y, limits.minHeight, limits.bottom - y);
  } else if (edge.includes("n")) {
    const bottom = origin.y + origin.height;
    height = between(height - delta.y, limits.minHeight, bottom - limits.top);
    y = bottom - height;
  }
  return { x, y, width, height };
}

// 옮길 때는 창이 옆으로 조금 나가도 되지만, 다시 잡을 수 있게 제목줄은 화면 안에 남긴다.
const GRIP_WIDTH = 114;
const GRIP_HEIGHT = 42;

export function moveWindowRect(
  origin: WindowRect,
  delta: { x: number; y: number },
  limits: WindowLimits,
): WindowRect {
  return {
    ...origin,
    x: between(origin.x + delta.x, limits.left, limits.right - GRIP_WIDTH),
    y: between(origin.y + delta.y, limits.top, limits.bottom - GRIP_HEIGHT),
  };
}
