"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { apiPath } from "@/lib/client/api-path";
import { nearbyFolderImages } from "@/lib/client/folder-side-preview";
import type { MobileEntry } from "@/lib/client/mobile-listing";
import SidePreviewImage from "./SidePreviewImage";
import styles from "./mobile.module.css";

// 폰 화면의 전체 화면 사진 보기(#44). 목록이 한 줄짜리라 위아래 키도 이전·다음이다.
export default function MobileImageViewer({
  images,
  startId,
  t,
  onClose,
}: {
  images: readonly MobileEntry[];
  startId: string;
  t: (text: string, vars?: Record<string, string | number>) => string;
  // 마지막으로 보던 사진을 돌려줘 목록이 그 줄로 돌아가게 한다.
  onClose: (lastId: string) => void;
}) {
  const [index, setIndex] = useState(() =>
    Math.max(0, images.findIndex((image) => image.id === startId)),
  );
  const dialogRef = useRef<HTMLDivElement>(null);
  const entry = images[index];
  const originalSrc = apiPath(
    `/api/drive/download?id=${encodeURIComponent(entry.id)}&disposition=inline`,
  );

  function move(step: -1 | 1) {
    setIndex((current) =>
      Math.min(images.length - 1, Math.max(0, current + step)),
    );
  }

  // 초점이 어디 있든 방향키가 먹도록 창 전체에서 듣는다.
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") move(-1);
    else if (event.key === "ArrowRight" || event.key === "ArrowDown") move(1);
    else if (event.key === "Escape") window.history.back();
    else return;
    event.preventDefault();
  });
  // 기기의 뒤로가기가 데스크를 떠나지 않고 사진만 닫게, 열 때 쌓은 기록이 빠지면 닫는다.
  const onPopState = useEffectEvent(() => onClose(entry.id));
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => onKeyDown(event);
    const handlePop = () => onPopState();
    window.addEventListener("keydown", handleKey);
    window.addEventListener("popstate", handlePop);
    dialogRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("popstate", handlePop);
    };
  }, []);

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
          onClick={() => window.history.back()}
        >
          ✕
        </button>
      </header>
      <div className={styles.viewerBody}>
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
