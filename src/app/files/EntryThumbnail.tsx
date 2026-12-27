"use client";

import { useEffect, useState } from "react";
import { apiPath } from "@/lib/client/api-path";
import { thumbnailKind, thumbnailRetryDelay } from "@/lib/client/thumbnail";
import PixelFileIcon, { type PixelFileIconProps } from "./PixelFileIcon";
import styles from "./thumbnail.module.css";

type EntryThumbnailProps = Omit<PixelFileIconProps, "entry"> & {
  entry: PixelFileIconProps["entry"] & {
    id: string;
    modifiedAt?: string | null;
  };
};

// 사진·영상·PDF는 썸네일로, 나머지는 픽셀 아이콘으로 그린다(#41).
// 썸네일을 받기 전이거나 없으면 픽셀 아이콘이 그대로 보인다.
export default function EntryThumbnail(props: EntryThumbnailProps) {
  const { entry } = props;
  const kind = thumbnailKind(entry);
  if (!kind) return <PixelFileIcon {...props} />;
  const src = apiPath(
    `/api/drive/thumbnail?id=${encodeURIComponent(entry.id)}&v=${encodeURIComponent(entry.modifiedAt ?? "")}`,
  );
  // 파일이나 내용이 바뀌면 불러온 상태를 처음부터 다시 센다.
  return <Thumbnail key={src} {...props} src={src} video={kind === "video"} />;
}

function Thumbnail({
  src,
  video,
  ...icon
}: EntryThumbnailProps & { src: string; video: boolean }) {
  const { entry, size = 52 } = icon;
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (state !== "missing") return;
    const delay = thumbnailRetryDelay(entry.modifiedAt ?? null, attempt);
    if (delay === null) return;
    const timer = window.setTimeout(() => {
      setAttempt((current) => current + 1);
      setState("loading");
    }, delay);
    return () => window.clearTimeout(timer);
  }, [attempt, entry.modifiedAt, state]);

  return (
    <span className={styles.frame} style={{ width: size, height: size }}>
      {state !== "ready" && <PixelFileIcon {...icon} />}
      {state !== "missing" && (
        // 이미 줄여 둔 그림이라 next/image의 변환이 필요 없다.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={attempt}
          className={styles.image}
          data-ready={state === "ready"}
          src={attempt ? `${src}&retry=${attempt}` : src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setState("ready")}
          onError={() => setState("missing")}
        />
      )}
      {state === "ready" && video && (
        <span
          className={styles.play}
          style={{ fontSize: Math.max(7, Math.round(size * 0.2)) }}
          aria-hidden="true"
        >
          ▶
        </span>
      )}
    </span>
  );
}
