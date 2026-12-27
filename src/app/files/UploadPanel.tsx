import {
  uploadIsActive,
  visibleUploads,
  type uploadSummary,
  type UploadItem,
} from "@/lib/client/upload-queue";
import styles from "./desktop.module.css";

// 업로드 목록(#42) — 고르는 즉시 모든 파일이 보이고, 실패한 것만 다시 올릴 수 있다.
export default function UploadPanel({
  items,
  summary,
  sentBytes,
  raised,
  t,
  onRetry,
  onClose,
}: {
  items: UploadItem[];
  summary: ReturnType<typeof uploadSummary>;
  sentBytes: (id: string) => number;
  // 같은 자리를 쓰는 다운로드 목록이 열려 있으면 그 위로 올라간다.
  raised: boolean;
  t: (text: string, vars?: Record<string, string | number>) => string;
  onRetry: (item: UploadItem) => void;
  onClose: () => void;
}) {
  const { shown, hidden } = visibleUploads(items);
  const statusText = (item: UploadItem) => {
    switch (item.status) {
      case "queued":
        return t("대기 중");
      case "uploading":
        return t("올리는 중 {percent}%", {
          percent: item.file.size
            ? Math.min(100, Math.floor((sentBytes(item.id) / item.file.size) * 100))
            : 0,
        });
      case "finishing":
        return t("마무리 중");
      case "done":
        return t("완료");
      case "failed":
        return t("업로드 실패");
    }
  };

  return (
    <section
      className={`${styles.downloadPanel} ${raised ? styles.uploadPanelRaised : ""}`}
      data-testid="upload-queue-panel"
      aria-label={t("업로드 목록")}
    >
      <header className={styles.downloadPanelHeader}>
        <strong>{t("업로드 목록")}</strong>
        <span>
          {t("{done}/{total} 완료", {
            done: summary.done,
            total: summary.total,
          })}
        </span>
        <div className={styles.windowControls}>
          <button
            type="button"
            className={styles.closeButton}
            aria-label={t("업로드 목록 닫기")}
            onClick={onClose}
          >
            <span className={styles.closeGlyph} />
          </button>
        </div>
      </header>
      {items.some(uploadIsActive) && (
        <progress
          className={styles.uploadTotal}
          value={summary.percent}
          max={100}
          aria-label={t("전체 업로드 진행률")}
        />
      )}
      <ul className={styles.downloadList}>
        {shown.map((item) => (
          <li
            key={item.id}
            className={styles.downloadRow}
            data-status={item.status}
          >
            <span className={styles.downloadName} title={item.file.name}>
              {item.file.name}
            </span>
            <span className={styles.downloadState}>{statusText(item)}</span>
            {item.status === "uploading" && (
              <progress
                className={styles.downloadProgress}
                value={sentBytes(item.id)}
                max={item.file.size || 1}
              />
            )}
            {item.status === "failed" && (
              <>
                {item.error && (
                  <span className={styles.uploadError}>{t(item.error)}</span>
                )}
                <button
                  type="button"
                  className={styles.downloadRetry}
                  onClick={() => onRetry(item)}
                >
                  {t("다시 시도")}
                </button>
              </>
            )}
          </li>
        ))}
        {hidden > 0 && (
          <li className={styles.downloadRow}>
            <span className={styles.downloadState}>
              {t("외 {count}개", { count: hidden })}
            </span>
          </li>
        )}
      </ul>
    </section>
  );
}
