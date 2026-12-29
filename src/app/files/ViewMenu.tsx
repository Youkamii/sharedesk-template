"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  MENU_SORT_KEYS,
  NAME_ORDER,
  pressSortKey,
  SORT_LABELS,
  type SortKey,
  type SortOrder,
} from "@/lib/client/entry-sort";
import { shownOrder, withOrder, type FolderView } from "@/lib/client/folder-view";
import styles from "./desktop.module.css";

type Translate = (
  text: string,
  vars?: Record<string, string | number>,
) => string;

// 모두가 함께 쓰는 자리를 바꾸는 일. 올릴 수 있는 사람에게만 준다.
export type SharedLayoutActions = {
  snap: boolean;
  onSnap: (snap: boolean) => void;
  onAlign: () => void;
  onShareOrder: () => void;
  // 방금 바꾼 것을 되돌릴 수 있을 때만 있다.
  onUndo: (() => void) | null;
};

function Choice({
  checked,
  onClick,
  children,
}: {
  checked: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      className={styles.viewChoice}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** 폴더를 보는 방법과 정렬(#56·#57). 도구 줄의 단추와 우클릭 메뉴가 함께 쓴다. */
export default function ViewMenu({
  t,
  view,
  onChange,
  onOpenDetails,
  layout,
}: {
  t: Translate;
  view: FolderView;
  onChange: (view: FolderView) => void;
  // 바탕화면에서만 준다. 바탕화면은 그대로 두고 자세히 보기를 창으로 연다.
  onOpenDetails?: () => void;
  layout: SharedLayoutActions | null;
}) {
  const order = shownOrder(view);
  const sort = (next: SortOrder | null) => onChange(withOrder(view, next));
  const keys: readonly SortKey[] =
    order && !(MENU_SORT_KEYS as readonly SortKey[]).includes(order.key)
      ? [...MENU_SORT_KEYS, order.key]
      : MENU_SORT_KEYS;

  return (
    <>
      <div className={styles.viewGroup} role="group" aria-label={t("보기")}>
        <span className={styles.viewTitle} aria-hidden="true">
          {t("보기")}
        </span>
        {onOpenDetails ? (
          <div className={styles.viewWide}>
            <button
              type="button"
              role="menuitem"
              className={styles.viewChoice}
              onClick={onOpenDetails}
            >
              {t("자세히 (창으로 열기)")}
            </button>
          </div>
        ) : (
          [false, true].map((details) => (
            <Choice
              key={String(details)}
              checked={view.details === details}
              onClick={() => onChange({ ...view, details })}
            >
              {t(details ? "자세히" : "아이콘")}
            </Choice>
          ))
        )}
      </div>
      <div className={styles.viewGroup} role="group" aria-label={t("정렬")}>
        <span className={styles.viewTitle} aria-hidden="true">
          {t("정렬")} <small>{t("내 화면에만")}</small>
        </span>
        {!view.details && (
          <div className={styles.viewWide}>
            <Choice checked={order === null} onClick={() => sort(null)}>
              {t("정렬 안 함 (함께 쓰는 자리)")}
            </Choice>
          </div>
        )}
        {keys.map((key) => (
          <Choice
            key={key}
            checked={order?.key === key}
            onClick={() => sort(pressSortKey(order, key))}
          >
            {t(SORT_LABELS[key])}
          </Choice>
        ))}
      </div>
      <div className={styles.viewGroup} role="group" aria-label={t("순서")}>
        {[false, true].map((descending) => (
          <Choice
            key={String(descending)}
            checked={order?.descending === descending}
            onClick={() => sort({ ...(order ?? NAME_ORDER), descending })}
          >
            {descending ? `▼ ${t("내림차순")}` : `▲ ${t("오름차순")}`}
          </Choice>
        ))}
      </div>
      {layout && (
        <div
          className={styles.viewGroup}
          role="group"
          aria-label={t("함께 쓰는 자리")}
        >
          <span className={styles.viewTitle} aria-hidden="true">
            {t("함께 쓰는 자리")} <small>{t("모두에게")}</small>
          </span>
          <div className={styles.viewWide}>
            {order ? (
              <button
                type="button"
                role="menuitem"
                className={styles.viewChoice}
                onClick={layout.onShareOrder}
              >
                {t("모두에게 이 순서로 놓기")}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.viewChoice}
                  onClick={layout.onAlign}
                >
                  {t("줄 맞추기")}
                </button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={layout.snap}
                  className={styles.viewChoice}
                  onClick={() => layout.onSnap(!layout.snap)}
                >
                  {t("끌어 놓을 때 격자에 맞추기")}
                </button>
              </>
            )}
            {layout.onUndo && (
              <button
                type="button"
                role="menuitem"
                className={styles.viewChoice}
                onClick={layout.onUndo}
              >
                {t("되돌리기")}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// 화면 밖으로 나가면 왼쪽으로 펴고, 아래로 넘치면 그만큼 올린다.
function keepOnScreen(menu: HTMLDivElement | null) {
  if (!menu) return;
  menu.style.marginTop = "";
  const rect = menu.getBoundingClientRect();
  const scale = rect.width / menu.offsetWidth || 1;
  if (rect.right > window.innerWidth) menu.dataset.side = "left";
  const below = rect.bottom + 8 * scale - window.innerHeight;
  if (below > 0) menu.style.marginTop = `${-below / scale}px`;
}

// 옆 메뉴로 비스듬히 가다 다른 줄을 스쳐도 닫히지 않을 만큼.
const SUBMENU_CLOSE_MS = 300;

/** 우클릭 메뉴에서 옆으로 펼쳐지는 메뉴. 마우스를 올리거나, 누르거나, → 키로 연다. */
export function SubMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closingRef = useRef(0);
  const show = () => {
    window.clearTimeout(closingRef.current);
    setOpen(true);
  };
  useEffect(() => () => window.clearTimeout(closingRef.current), []);
  const enter = () => {
    show();
    window.requestAnimationFrame(() => {
      buttonRef.current?.nextElementSibling
        ?.querySelector<HTMLElement>('[role^="menuitem"]')
        ?.focus();
    });
  };
  return (
    <div
      className={styles.submenuHost}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") show();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "mouse") return;
        closingRef.current = window.setTimeout(
          () => setOpen(false),
          SUBMENU_CLOSE_MS,
        );
      }}
      onKeyDown={(event) => {
        const inside = event.target !== buttonRef.current;
        if (event.key === "ArrowRight" && !inside) enter();
        else if ((event.key === "ArrowLeft" || event.key === "Escape") && inside) {
          setOpen(false);
          buttonRef.current?.focus();
        } else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        className={styles.menuItem}
        // 자판으로 누르면(detail 0) 초점도 안으로 옮긴다.
        onClick={(event) => (event.detail === 0 ? enter() : show())}
      >
        {label} <kbd aria-hidden="true">▶</kbd>
      </button>
      {open && (
        <div
          ref={keepOnScreen}
          className={`${styles.contextMenu} ${styles.viewMenu} ${styles.submenu}`}
          role="menu"
          aria-label={label}
        >
          {children}
        </div>
      )}
    </div>
  );
}
