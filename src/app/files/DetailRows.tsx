"use client";

import { memo } from "react";
import {
  detailText,
  NAME_COLUMN_MIN_WIDTH,
  type DetailColumn,
  type DetailEntry,
} from "@/lib/client/entry-info";
import type { SortKey, SortOrder } from "@/lib/client/entry-sort";
import styles from "./desktop.module.css";

type Translate = (
  text: string,
  vars?: Record<string, string | number>,
) => string;

/** 제목 줄과 모든 줄이 함께 쓰는 칸 너비. 이름 칸만 남는 자리를 가져간다. */
export function detailTemplate(columns: readonly DetailColumn[]): string {
  return columns
    .map(({ id, width }) =>
      id === "name" ? `minmax(${NAME_COLUMN_MIN_WIDTH}px, 1fr)` : `${width}px`,
    )
    .join(" ");
}

/** 자세히 보기의 제목 줄(#57). 누르면 그 칸으로 정렬하고, 다시 누르면 거꾸로 돌린다. */
export function DetailsHeader({
  t,
  columns,
  order,
  onSort,
}: {
  t: Translate;
  columns: readonly DetailColumn[];
  order: SortOrder;
  onSort: (key: SortKey) => void;
}) {
  return (
    <div
      className={styles.detailsHeader}
      role="group"
      aria-label={t("정렬")}
      onClick={(event) => event.stopPropagation()}
    >
      {columns.map(({ id, label, numeric }) => {
        // 여러 값을 모아 적은 칸은 순서를 매길 수 없다.
        if (id === "shot") {
          return <span key={id}>{t(label)}</span>;
        }
        const active = order.key === id;
        return (
          <button
            key={id}
            type="button"
            data-numeric={numeric}
            aria-pressed={active}
            aria-label={
              active
                ? `${t(label)}, ${t(order.descending ? "내림차순" : "오름차순")}`
                : t(label)
            }
            onClick={() => onSort(id)}
          >
            {t(label)}
            {active && (
              <span aria-hidden="true">{order.descending ? "▼" : "▲"}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** 이름 다음의 칸들. 줄이 많으므로 값이 그대로면 다시 그리지 않는다. */
export const DetailCells = memo(function DetailCells({
  id,
  t,
  entry,
  columns,
  uploader,
  formatSize,
}: {
  id: string;
  t: Translate;
  entry: DetailEntry;
  columns: readonly DetailColumn[];
  uploader: string | null;
  formatSize: (bytes: number) => string;
}) {
  return (
    <span id={id} className={styles.detailCells}>
      {columns.slice(1).map((column) => (
        <span
          key={column.id}
          className={styles.detailCell}
          data-numeric={column.numeric}
        >
          {detailText(entry, column.id, uploader, t, formatSize)}
        </span>
      ))}
    </span>
  );
});
