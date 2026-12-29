"use client";

import { useCallback, useEffect, useState } from "react";
import { formatSize } from "@/lib/client/mobile-listing";
import { markTrashHandled, stillInTrash } from "@/lib/client/trash-list";
import type { TrashEntry } from "@/lib/storage/types";
import EntryThumbnail from "./EntryThumbnail";
import styles from "./mobile.module.css";

// 폰의 휴지통(#49) — 데스크의 휴지통 창과 같은 API로 보고, 되살리고, 완전히 지운다.
export default function MobileTrash({
  t,
  request,
  onClose,
  onRestored,
  onNotice,
}: {
  t: (text: string, vars?: Record<string, string | number>) => string;
  request: <T>(path: string, init?: RequestInit) => Promise<T>;
  onClose: () => void;
  onRestored: () => void;
  onNotice: (text: string, kind: "info" | "error") => void;
}) {
  const [entries, setEntries] = useState<TrashEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(
    () =>
      request<{ entries: TrashEntry[] }>("/api/drive/trash", {
        cache: "no-store",
      }).then(
        (body) => {
          setEntries(stillInTrash(body.entries));
          setError(null);
        },
        (reason: unknown) =>
          setError(
            reason instanceof Error
              ? reason.message
              : t("요청에 실패했습니다"),
          ),
      ),
    [request, t],
  );
  useEffect(() => void load(), [load]);

  async function act(action: "restore" | "purge", entry: TrashEntry) {
    if (
      action === "purge" &&
      !window.confirm(
        `${entry.name} — ${t("완전히 삭제할까요? 되돌릴 수 없습니다.")}`,
      )
    ) {
      return;
    }
    setBusyId(entry.id);
    try {
      const result = await request<{ warning?: string | null }>(
        "/api/drive/trash",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            id: entry.id,
            version: entry.version,
          }),
        },
      );
      markTrashHandled([entry]);
      setEntries((current) => current && stillInTrash(current));
      onNotice(
        result.warning ??
          (action === "restore" ? t("복원했습니다") : t("완전히 삭제했습니다")),
        "info",
      );
      if (action === "restore") onRestored();
    } catch (reason) {
      onNotice(
        reason instanceof Error ? reason.message : t("휴지통 작업에 실패했습니다"),
        "error",
      );
    }
    await load();
    setBusyId(null);
  }

  return (
    <div className={styles.trash} role="dialog" aria-label={t("휴지통")}>
      <header className={styles.bar}>
        <button
          type="button"
          className={styles.backButton}
          onClick={onClose}
          aria-label={t("뒤로")}
        >
          ◀
        </button>
        <strong className={styles.title}>{t("휴지통")}</strong>
      </header>
      <ul className={styles.list}>
        {error ? (
          <li className={styles.empty} role="alert">
            {error}
          </li>
        ) : entries === null ? (
          <li className={styles.empty} role="status">
            {t("불러오는 중입니다…")}
          </li>
        ) : entries.length === 0 ? (
          <li className={styles.empty}>
            {t("휴지통이 비어 있어요.")}
            <br />
            {t("삭제한 항목은 여기에 30일 동안 보관됩니다.")}
          </li>
        ) : (
          entries.map((entry) => (
            <li key={entry.id} className={styles.trashItem}>
              <span className={styles.rowIcon} aria-hidden="true">
                <EntryThumbnail entry={entry} size={28} />
              </span>
              <span className={styles.rowText}>
                <span className={styles.rowName}>{entry.name}</span>
                <span className={styles.rowMeta}>{formatSize(entry.size)}</span>
              </span>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void act("restore", entry)}
              >
                {busyId === entry.id ? "…" : t("복원")}
              </button>
              <button
                type="button"
                className={styles.trashPurge}
                disabled={busyId !== null}
                onClick={() => void act("purge", entry)}
              >
                {t("완전 삭제")}
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
