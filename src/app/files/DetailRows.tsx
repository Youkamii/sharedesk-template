"use client";

import { memo } from "react";
import {
  columnLabel,
  detailText,
  NAME_COLUMN_MIN_WIDTH,
  type DetailColumn,
} from "@/lib/client/entry-info";
import type {
  SortableEntry,
  SortKey,
  SortOrder,
} from "@/lib/client/entry-sort";
import { translate, type Locale } from "@/lib/i18n";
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
      {columns.map(({ id, numeric }) => {
        const label = t(columnLabel(id));
        // 여러 값을 모아 적은 칸은 순서를 매길 수 없다.
        if (id === "shot") return <span key={id}>{label}</span>;
        const active = order.key === id;
        return (
          <button
            key={id}
            type="button"
            data-numeric={numeric}
            aria-pressed={active}
            aria-label={
              active
                ? `${label}, ${t(order.descending ? "내림차순" : "오름차순")}`
                : label
            }
            onClick={() => onSort(id)}
          >
            {label}
            {active && (
              <span aria-hidden="true">{order.descending ? "▼" : "▲"}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** 이름 다음의 칸들. 줄이 많으므로 값과 언어가 그대로면 다시 그리지 않는다. */
export const DetailCells = memo(function DetailCells({
  id,
  locale,
  entry,
  columns,
  uploader,
}: {
  id: string;
  locale: Locale;
  entry: SortableEntry;
  columns: readonly DetailColumn[];
  uploader: string | null;
}) {
  const t: Translate = (text, vars) => translate(locale, text, vars);
  return (
    <span id={id} className={styles.detailCells}>
      {columns.slice(1).map((column) => {
        const text = detailText(entry, column.id, uploader, t);
        return (
          <span
            key={column.id}
            className={styles.detailCell}
            data-numeric={column.numeric}
            // 줄을 읽어 줄 때 날짜가 여럿이라도 무슨 값인지 알 수 있게.
            aria-label={text ? `${t(columnLabel(column.id))} ${text}` : undefined}
          >
            {text}
          </span>
        );
      })}
    </span>
  );
});
