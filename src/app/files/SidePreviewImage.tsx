"use client";

import { useEffect, useState } from "react";
import { thumbnailUrl } from "@/lib/client/thumbnail";

type PreviewImage = {
  id: string;
  name: string;
  mimeType: string | null;
  modifiedAt?: string | null;
};

// 움직이는 WebP는 줄인 그림에서 멈출 수 있어 원본을 쓴다.
function largeUrl(entry: PreviewImage): string | null {
  return entry.mimeType === "image/webp" || /\.webp$/i.test(entry.name)
    ? null
    : thumbnailUrl(entry, "large");
}

function prefetch(urls: string) {
  for (const url of urls.split("\n")) if (url) new Image().src = url;
}

// 폴더 오른쪽 미리보기(#43), 폰의 사진 보기(#44), 큰 사진 창(#45). 아이콘이 이미 받아 둔 작은
// 그림을 먼저 키워 보여 주고, 화면에 맞는 크기의 그림이 오면 바꾼다. 원본은 썸네일이 없거나
// 큰 창(thenOriginal)일 때만 받는다.
export default function SidePreviewImage({
  entry,
  originalSrc,
  nearby,
  thenOriginal = false,
}: {
  entry: PreviewImage;
  originalSrc: string;
  // 가까운 순서. 작은 그림은 전부, 큰 그림은 바로 옆 둘만 미리 받는다.
  nearby: readonly PreviewImage[];
  // 큰 창에서는 줄인 그림을 보여 준 뒤 원본까지 받아 또렷하게 바꾼다.
  thenOriginal?: boolean;
}) {
  const large = largeUrl(entry);
  const [sharp, setSharp] = useState<"loading" | "ready">("loading");
  const [useOriginal, setUseOriginal] = useState(large === null);
  const [smallMissing, setSmallMissing] = useState(false);
  const [originalReady, setOriginalReady] = useState(false);

  // 방향키로 빠르게 넘겨도 작은 그림은 늘 먼저 와 있게 한다. 큰 그림은 지금 것을
  // 다 받은 뒤에 받아, 보고 있는 그림의 회선을 뺏지 않는다.
  const smallUrls = nearby.map((item) => thumbnailUrl(item)).join("\n");
  const largeUrls = nearby
    .slice(0, 2)
    .flatMap((item) => largeUrl(item) ?? [])
    .join("\n");
  useEffect(() => prefetch(smallUrls), [smallUrls]);
  useEffect(() => {
    if (sharp === "ready") prefetch(largeUrls);
  }, [largeUrls, sharp]);

  return (
    <>
      {sharp === "loading" && !smallMissing && (
        // 이미 줄여 둔 그림이라 next/image의 변환이 필요 없다.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbnailUrl(entry)}
          alt=""
          aria-hidden="true"
          onError={() => setSmallMissing(true)}
        />
      )}
      {/* 원본이 오면 줄인 그림은 치운다 — 투명한 그림이 두 겹으로 비치지 않게. */}
      {!originalReady && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={useOriginal ? "original" : "large"}
          src={useOriginal || !large ? originalSrc : large}
          alt={entry.name}
          data-loading={sharp === "loading"}
          onLoad={() => setSharp("ready")}
          onError={() => {
            if (useOriginal) setSharp("ready");
            else setUseOriginal(true);
          }}
        />
      )}
      {thenOriginal && !useOriginal && sharp === "ready" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={originalSrc}
          alt={originalReady ? entry.name : ""}
          aria-hidden={!originalReady}
          data-loading={!originalReady}
          onLoad={() => setOriginalReady(true)}
        />
      )}
    </>
  );
}
