"use client";

import { type PointerEvent, useRef } from "react";
import styles from "./desktop.module.css";

const KEY_STEP_PX = 24;

// 폴더 창의 아이콘 칸과 오른쪽 미리보기 사이 손잡이(#43). 끄는 동안은 부모의 CSS 변수만
// 바꿔 데스크 전체를 다시 그리지 않고, 놓을 때 한 번만 알린다. 최소·최대 폭은 CSS가 정한다.
export default function SidePreviewResizer({
  label,
  onCommit,
}: {
  label: string;
  onCommit: (width: number) => void;
}) {
  const drag = useRef<{ startX: number; origin: number } | null>(null);

  // 화면 배율이 걸려 있어도 맞도록 배율이 안 섞인 offsetWidth와 비교해 되돌린다.
  function measure(handle: HTMLElement) {
    const body = handle.parentElement!;
    const preview = handle.previousElementSibling as HTMLElement;
    return {
      body,
      width: preview.offsetWidth,
      scale: body.getBoundingClientRect().width / body.offsetWidth || 1,
    };
  }

  function apply(handle: HTMLElement, width: number) {
    const { body } = measure(handle);
    body.style.setProperty("--side-preview-width", `${Math.max(0, Math.round(width))}px`);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const { scale } = measure(event.currentTarget);
    apply(
      event.currentTarget,
      drag.current.origin + (drag.current.startX - event.clientX) / scale,
    );
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    drag.current = null;
    onCommit(measure(event.currentTarget).width);
    // 너비를 맞춘 뒤 곧바로 방향키로 넘길 수 있게 초점을 미리보기로 돌려준다(#45).
    (event.currentTarget.previousElementSibling as HTMLElement).focus();
  }

  return (
    <div
      className={styles.folderSidePreviewResizer}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          startX: event.clientX,
          origin: measure(event.currentTarget).width,
        };
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        event.stopPropagation();
        const handle = event.currentTarget;
        const step = event.key === "ArrowLeft" ? KEY_STEP_PX : -KEY_STEP_PX;
        apply(handle, measure(handle).width + step);
        onCommit(measure(handle).width);
      }}
    />
  );
}
