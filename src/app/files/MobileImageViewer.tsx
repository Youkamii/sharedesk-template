"use client";

import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { previewUrl } from "@/lib/client/file-activation";
import { nearbyFolderImages } from "@/lib/client/folder-side-preview";
import type { MobileEntry } from "@/lib/client/mobile-listing";
import { swipeAction } from "@/lib/client/swipe";
import SidePreviewImage from "./SidePreviewImage";
import styles from "./mobile.module.css";

// 폰 화면의 전체 화면 사진 보기(#44). 목록이 한 줄짜리라 위아래 키도 이전·다음이다.
// 손가락으로 좌우로 밀면 넘기고, 아래로 밀면 닫는다(#49).
export default function MobileImageViewer({
  images,
  startId,
  t,
  onShow,
  onDownload,
  onClose,
}: {
  images: readonly MobileEntry[];
  startId: string;
  t: (text: string, vars?: Record<string, string | number>) => string;
  // 지금 보는 사진을 알려 줘, 닫으면 목록이 그 줄로 돌아가게 한다.
  onShow: (id: string) => void;
  onDownload: (entry: MobileEntry) => void;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(() =>
    Math.max(0, images.findIndex((image) => image.id === startId)),
  );
  const dialogRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const entry = images[index];
  const originalSrc = previewUrl(entry);

  function move(step: -1 | 1) {
    const next = Math.min(images.length - 1, Math.max(0, index + step));
    setIndex(next);
    onShow(images[next].id);
  }

  // 초점이 어디 있든 방향키가 먹도록 창 전체에서 듣는다.
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") move(-1);
    else if (event.key === "ArrowRight" || event.key === "ArrowDown") move(1);
    else if (event.key === "Escape") onClose();
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => onKeyDown(event);
    // 두 손가락으로 키워 보는 동안에는 한 손가락이 사진을 움직인다 — 넘기지 않는다.
    const viewport = window.visualViewport;
    const isZoomed = () => (viewport?.scale ?? 1) > 1.01;
    const handleZoom = () => setZoomed(isZoomed());
    // 민 손가락을 브라우저가 화면 굴리기로도 받으면, 닫은 직후 첫 누르기가 그 굴림을
    // 멈추는 데 쓰여 사라진다. React의 touchmove는 막을 수 없는 방식이라 직접 건다.
    const stage = stageRef.current;
    const holdScroll = (event: TouchEvent) => {
      if (event.touches.length === 1 && event.cancelable && !isZoomed()) {
        event.preventDefault();
      }
    };
    window.addEventListener("keydown", handleKey);
    viewport?.addEventListener("resize", handleZoom);
    stage?.addEventListener("touchmove", holdScroll, { passive: false });
    dialogRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", handleKey);
      viewport?.removeEventListener("resize", handleZoom);
      stage?.removeEventListener("touchmove", holdScroll);
    };
  }, []);

  function dragStage(x: number, y: number) {
    const stage = stageRef.current;
    if (stage) stage.style.transform = x || y ? `translate(${x}px, ${y}px)` : "";
  }

  function startSwipe(event: ReactPointerEvent) {
    // 두 번째 손가락이 닿으면 확대하려는 것이다.
    swipeRef.current =
      event.isPrimary && !zoomed
        ? { id: event.pointerId, x: event.clientX, y: event.clientY }
        : null;
    if (!swipeRef.current) dragStage(0, 0);
  }

  function followSwipe(event: ReactPointerEvent) {
    const start = swipeRef.current;
    if (start?.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dy) > Math.abs(dx)) {
      dragStage(0, Math.max(0, dy));
      return;
    }
    // 더 넘길 사진이 없는 쪽은 조금만 따라온다.
    const atEnd = dx > 0 ? index === 0 : index === images.length - 1;
    dragStage(atEnd ? dx / 4 : dx, 0);
  }

  function endSwipe(event: ReactPointerEvent) {
    const start = swipeRef.current;
    if (start?.id !== event.pointerId) return;
    swipeRef.current = null;
    dragStage(0, 0);
    if (event.type !== "pointerup") return;
    const action = swipeAction(
      event.clientX - start.x,
      event.clientY - start.y,
      window.innerWidth,
    );
    if (action === "close") onClose();
    else if (action) move(action === "next" ? 1 : -1);
  }

  return (
    <div
      ref={dialogRef}
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={entry.name}
      tabIndex={-1}
    >
      <header className={styles.viewerBar}>
        <strong>{entry.name}</strong>
        <button
          type="button"
          aria-label={t("닫기")}
          onClick={onClose}
        >
          ✕
        </button>
      </header>
      <div
        ref={stageRef}
        className={styles.viewerBody}
        data-zoomed={zoomed}
        onPointerDown={startSwipe}
        onPointerMove={followSwipe}
        onPointerUp={endSwipe}
        onPointerCancel={endSwipe}
      >
        <SidePreviewImage
          key={`${entry.id}:${entry.modifiedAt}`}
          entry={entry}
          originalSrc={originalSrc}
          nearby={nearbyFolderImages(images, index, 4)}
        />
      </div>
      <footer className={styles.viewerBar}>
        <button
          type="button"
          aria-label={t("이전 이미지")}
          disabled={index === 0}
          onClick={() => move(-1)}
        >
          ←
        </button>
        <span>
          {index + 1} / {images.length}
        </span>
        <a href={originalSrc} target="_blank" rel="noopener noreferrer">
          {t("원본 열기")}
        </a>
        <button
          type="button"
          className={styles.viewerDownload}
          onClick={() => onDownload(entry)}
        >
          {t("↓ 다운로드")}
        </button>
        <button
          type="button"
          aria-label={t("다음 이미지")}
          disabled={index === images.length - 1}
          onClick={() => move(1)}
        >
          →
        </button>
      </footer>
    </div>
  );
}
