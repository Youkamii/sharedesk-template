"use client";

import { useState } from "react";
import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import { useSpaceActions, type SpaceActions } from "./useSpaceActions";
import type { AccessibleSpace } from "@/lib/space-access";
import LogoutButton from "../LogoutButton";
import styles from "./spaces.module.css";

export default function SpacesView({
  locale,
  spaces,
  canManage,
  mainAccessible,
  userName,
}: {
  locale: Locale;
  spaces: AccessibleSpace[];
  canManage: boolean;
  mainAccessible: boolean;
  userName: string;
}) {
  const { router, t, apiJson, run, busy, error } = useSpaceActions(locale);

  return (
    <main className={styles.screen}>
      <div className={styles.window}>
        <header className={styles.titlebar}>
          <span className={styles.brandMark} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <strong>ShareDesk</strong>
          <span>{t("데스크 목록")}</span>
          <span className={styles.userTag} title={userName}>
            {userName}
          </span>
        </header>
        <div className={styles.body}>
          <p className={styles.lead}>{t("들어갈 데스크를 고르세요.")}</p>

          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}

          <ul className={styles.deskList}>
            {mainAccessible && <li className={styles.deskCard}>
              {/* 기본 데스크는 main이라는 이름의 데스크로 함께 선다(#14). */}
              <DeskLink
                href="/files"
                name="main"
                address="/files"
                enterLabel={t("입장")}
              />
            </li>}
            {spaces.map((space) => (
              <li key={space.slug} className={styles.deskCard}>
                <DeskLink
                  href={`/${space.slug}/files`}
                  name={space.name}
                  address={`/${space.slug}`}
                  enterLabel={t("입장")}
                />
              </li>
            ))}
          </ul>

          {canManage && (
            <CreateSpaceForm
              t={t}
              busy={busy}
              run={run}
              apiJson={apiJson}
              onCreated={() => router.refresh()}
            />
          )}

          <div className={styles.footerRow}>
            <Link href="/join?invite=1" className={styles.pixelButton}>{t("초대 코드")}</Link>
            <LogoutButton locale={locale} className={styles.pixelButton} />
          </div>
        </div>
      </div>
    </main>
  );
}

function DeskLink({
  href,
  name,
  address,
  enterLabel,
}: {
  href: string;
  name: string;
  address: string;
  enterLabel: string;
}) {
  return (
    <Link href={href} className={styles.deskLink}>
      <span>
        <span className={styles.deskName}>{name}</span>
        <span className={styles.deskAddress}>{address}</span>
      </span>
      <span className={styles.enter}>{enterLabel} →</span>
    </Link>
  );
}

// 새 스페이스 만들기 — 저장소에 .spaces/<주소> 폴더가 생기고 등록부에 오른다.
function CreateSpaceForm({
  t,
  busy,
  run,
  apiJson,
  onCreated,
}: SpaceActions & { onCreated: () => void }) {
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");

  return (
    <section className={styles.createCard}>
      <h2>{t("새 스페이스")}</h2>
      <form
        className={styles.createForm}
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await apiJson("/api/spaces", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ slug, name }),
            });
            setSlug("");
            setName("");
            onCreated();
          });
        }}
      >
        <label className={styles.field}>
          <span>{t("주소")}</span>
          <input
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            placeholder="sea"
            maxLength={32}
            className={styles.input}
          />
        </label>
        <label className={styles.field}>
          <span>{t("이름")}</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={40}
            className={styles.input}
          />
        </label>
        <button
          type="submit"
          className={styles.pixelButton}
          disabled={busy || !slug.trim() || !name.trim()}
        >
          {t("만들기")}
        </button>
      </form>
      <p className={styles.muted}>
        {t("주소는 영문 소문자·숫자·하이픈 1~32자입니다.")}
      </p>
    </section>
  );
}
