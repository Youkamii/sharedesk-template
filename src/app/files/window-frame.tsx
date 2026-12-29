"use client";

import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  RESIZE_EDGES,
  type ResizeEdge,
  type WindowRect,
  moveWindowRect,
  resizeWindowRect,
} from "@/lib/client/window-resize";
import {
  type WindowKind,
  type WindowSize,
  readWindowSizes,
  saveWindowSize,
} from "@/lib/client/window-sizes";
import { TASK_BAR, TOP_BAR } from "./ui-scale";
import styles from "./desktop.module.css";

// 창의 네 변과 네 모서리(#46). 어느 창이든 <section> 바로 안에 둔다.
export function ResizeEdges({
  onStart,
}: {
  onStart: (event: ReactPointerEvent<HTMLElement>, edge: ResizeEdge) => void;
}) {
  return RESIZE_EDGES.map((edge) => (
    <div
      key={edge}
      className={styles.resizeEdge}
      data-edge={edge}
      aria-hidden="true"
      onPointerDown={(event) => onStart(event, edge)}
    />
  ));
}

// 손잡이나 제목줄을 끄는 동안 창의 새 자리를 알려 준다. 시작 자리는 화면에서 잰다 — 창마다
// 처음 자리를 정하는 방법(상태값·CSS의 오른쪽 아래·가운데 정렬)이 달라도 똑같이 움직인다.
export function trackWindowDrag(
  event: ReactPointerEvent<HTMLElement>,
  {
    edge,
    onChange,
    onEnd,
  }: {
    edge: ResizeEdge | "move";
    onChange: (rect: WindowRect) => void;
    onEnd?: (rect: WindowRect) => void;
  },
): void {
  const handle = event.currentTarget;
  const frame = handle.closest<HTMLElement>("section");
  const desk = handle.closest<HTMLElement>("[data-desk]");
  if (event.button !== 0 || !frame || !desk) return;
  event.preventDefault();
  const deskBox = desk.getBoundingClientRect();
  const box = frame.getBoundingClientRect();
  // 배율이 걸린 화면 좌표를 데스크 안의 논리 좌표로 되돌린다.
  const scale = deskBox.width / desk.offsetWidth || 1;
  const origin: WindowRect = {
    x: (box.left - deskBox.left) / scale,
    y: (box.top - deskBox.top) / scale,
    width: box.width / scale,
    height: box.height / scale,
  };
  const { minWidth, minHeight } = getComputedStyle(frame);
  const limits = {
    left: 6,
    top: TOP_BAR + 6,
    right: desk.offsetWidth - 6,
    bottom: desk.offsetHeight - TASK_BAR - 6,
    minWidth: parseFloat(minWidth) || 0,
    minHeight: parseFloat(minHeight) || 0,
  };
  const startX = event.clientX;
  const startY = event.clientY;
  let rect: WindowRect | null = null;
  const onMove = (next: PointerEvent) => {
    const delta = {
      x: (next.clientX - startX) / scale,
      y: (next.clientY - startY) / scale,
    };
    rect =
      edge === "move"
        ? moveWindowRect(origin, delta, limits)
        : resizeWindowRect(origin, edge, delta, limits);
    onChange(rect);
  };
  const finish = () => {
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", finish);
    handle.removeEventListener("pointercancel", finish);
    if (rect) onEnd?.(rect);
  };
  // PDF·영상 위를 지나가도 놓치지 않게 손잡이가 끝까지 받는다.
  handle.setPointerCapture(event.pointerId);
  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("pointercancel", finish);
}

// 맞춘 크기가 있을 때만 CSS의 기본 크기를 덮는다. 화면이 작아지면 그 안에 맞춘다.
export function windowSizeStyle(size: WindowSize | undefined): CSSProperties {
  return size
    ? {
        width: `min(${size.width}px, calc(100% - 12px))`,
        height: `min(${size.height}px, calc(100% - ${TOP_BAR + TASK_BAR + 12}px))`,
      }
    : {};
}

const neverChanges = () => () => undefined;

// 자리를 스스로 들고 있는 창(채팅·최근 파일·링크)의 옮기기와 크기 조절(#52). 건드리기
// 전에는 CSS가 정한 자리에 뜨고, 크기는 지난번에 맞춘 것을 쓴다.
export function useWindowFrame(kind: WindowKind, maximized = false) {
  // 채팅 창은 서버에서도 그려진다. 저장된 크기는 화면이 뜬 뒤에 읽어야 첫 그림과 맞는다.
  const mounted = useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
  const remembered = useMemo(
    () => (mounted ? readWindowSizes()[kind] : undefined),
    [kind, mounted],
  );
  const [resized, setResized] = useState<WindowSize>();
  const size = resized ?? remembered;
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null,
  );

  const start = (
    event: ReactPointerEvent<HTMLElement>,
    edge: ResizeEdge | "move",
  ) => {
    if (maximized) return;
    trackWindowDrag(event, {
      edge,
      onChange: ({ x, y, width, height }) => {
        setPosition({ x, y });
        if (edge !== "move") setResized({ width, height });
      },
      onEnd: (rect) => {
        if (edge !== "move") saveWindowSize(kind, rect);
      },
    });
  };

  const style: CSSProperties = maximized
    ? {}
    : {
        ...windowSizeStyle(size),
        ...(position && {
          top: `min(${position.y}px, calc(100% - ${TASK_BAR + 48}px))`,
          right: "auto",
          bottom: "auto",
          left: `min(${position.x}px, calc(100% - 120px))`,
          transform: "none",
        }),
      };

  return {
    style,
    startMove(event: ReactPointerEvent<HTMLElement>) {
      if ((event.target as HTMLElement).closest("button")) return;
      start(event, "move");
    },
    edges: maximized ? null : <ResizeEdges onStart={start} />,
  };
}
