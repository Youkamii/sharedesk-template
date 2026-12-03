"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import { ROLE_LABELS, USER_ROLES, type UserRole } from "@/lib/roles";
import type { AccessibleSpace } from "@/lib/space-access";
import { useSpaceActions, type SpaceActions } from "../spaces/useSpaceActions";
import styles from "../spaces/spaces.module.css";

interface SpaceMember {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
}

interface BaseUser {
  id: string;
  email: string;
  name: string;
  status: string;
}

export default function SpaceAdminView({
  locale,
  space,
  hasMemberRoster,
}: {
  locale: Locale;
  space: AccessibleSpace;
  hasMemberRoster: boolean;
}) {
  const { router, t, apiJson, run, busy, error } = useSpaceActions(locale);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(space.name);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);

  async function rename() {
    await run(async () => {
      await apiJson(`/api/spaces/${encodeURIComponent(space.slug)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: renameValue }),
      });
      setRenaming(false);
      router.refresh();
    });
  }

  async function removeRegistration() {
    await run(async () => {
      await apiJson(`/api/spaces/${encodeURIComponent(space.slug)}`, {
        method: "DELETE",
      });
      window.location.replace("/spaces");
    });
  }

  return (
    <main className={styles.screen}>
      <section className={styles.window}>
        <header className={styles.titlebar}>
          <strong>ShareDesk</strong>
          <span>{t("관리자")}</span>
        </header>
        <div className={styles.body}>
          <div className={styles.deskHeading}>
            <h1>{space.name}</h1>
            <span className={styles.deskAddress}>/{space.slug}</span>
          </div>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <div className={styles.adminRow}>
            {renaming ? (
              <>
                <input
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                  maxLength={40}
                  className={styles.input}
                  aria-label={t("이름")}
                />
                <button
                  type="button"
                  className={styles.pixelButton}
                  disabled={busy || !renameValue.trim()}
                  onClick={() => void rename()}
                >
                  {t("저장")}
                </button>
                <button
                  type="button"
                  className={styles.pixelButton}
                  onClick={() => {
                    setRenaming(false);
                    setRenameValue(space.name);
                  }}
                >
                  {t("취소")}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.pixelButton}
                  onClick={() => {
                    setRenameValue(space.name);
                    setRenaming(true);
                  }}
                >
                  {t("이름 바꾸기")}
                </button>
                {hasMemberRoster && (
                  <button
                    type="button"
                    className={styles.pixelButton}
                    aria-expanded={membersOpen}
                    onClick={() => setMembersOpen((current) => !current)}
                  >
                    {t("멤버 관리")}
                  </button>
                )}
                {confirmingDelete ? (
                  <>
                    <span className={styles.confirmText}>
                      {t("정말 해제할까요?")}
                    </span>
                    <button
                      type="button"
                      className={`${styles.pixelButton} ${styles.dangerButton}`}
                      disabled={busy}
                      onClick={() => void removeRegistration()}
                    >
                      {t("등록 해제")}
                    </button>
                    <button
                      type="button"
                      className={styles.pixelButton}
                      onClick={() => setConfirmingDelete(false)}
                    >
                      {t("취소")}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={`${styles.pixelButton} ${styles.dangerButton}`}
                    onClick={() => setConfirmingDelete(true)}
                  >
                    {t("등록 해제")}
                  </button>
                )}
              </>
            )}
          </div>
          {confirmingDelete && (
            <div className={styles.adminRow}>
              <p className={styles.muted}>
                {t("등록만 해제하며 파일은 저장소에 남습니다.")}
              </p>
            </div>
          )}
          {membersOpen && (
            <SpaceMembersPanel
              slug={space.slug}
              t={t}
              busy={busy}
              run={run}
              apiJson={apiJson}
            />
          )}
          <div className={styles.footerRow}>
            <Link href={`/${space.slug}/files`} className={styles.pixelButton}>
              {t("파일로 돌아가기")}
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}

// 스페이스 멤버 명단. 기본 데스크의 승인된 사용자만 후보로 보여 준다.
function SpaceMembersPanel({
  slug,
  t,
  busy,
  run,
  apiJson,
}: SpaceActions & { slug: string }) {
  const [members, setMembers] = useState<SpaceMember[] | null>(null);
  const [candidates, setCandidates] = useState<BaseUser[]>([]);
  const [addUserId, setAddUserId] = useState("");
  const [addRole, setAddRole] = useState<UserRole>("viewer");

  // 추가 후보는 기본 데스크에서, 멤버는 현재 스페이스의 명단에서 읽는다.
  const reload = useCallback(async () => {
    const [memberBody, userBody] = await Promise.all([
      apiJson<{ members: SpaceMember[] }>(
        `/api/spaces/${encodeURIComponent(slug)}/members`,
        { cache: "no-store" },
      ),
      apiJson<{ users: BaseUser[] }>("/api/admin/users", { cache: "no-store" }),
    ]);
    setMembers(memberBody.members);
    setCandidates(userBody.users.filter((user) => user.status === "approved"));
  }, [apiJson, slug]);

  useEffect(() => {
    void run(reload);
  }, [run, reload]);

  if (members === null) {
    return (
      <div className={styles.memberPanel}>
        <p className={styles.muted}>{t("불러오는 중…")}</p>
      </div>
    );
  }

  const memberIds = new Set(members.map((member) => member.id));
  const addable = candidates.filter((user) => !memberIds.has(user.id));

  return (
    <div className={styles.memberPanel}>
      {members.length === 0 ? (
        <p className={styles.muted}>{t("구성원이 없습니다.")}</p>
      ) : (
        <ul className={styles.memberList}>
          {members.map((member) => (
            <li key={member.id} className={styles.memberItem}>
              <span style={{ minWidth: 0 }}>
                <span className={styles.deskName}>{member.name}</span>
                <span className={styles.memberMeta}>
                  {member.email} ·{" "}
                  {t(ROLE_LABELS[member.role as UserRole] ?? member.role)}
                </span>
              </span>
              <button
                type="button"
                className={`${styles.pixelButton} ${styles.dangerButton}`}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await apiJson(
                      `/api/spaces/${encodeURIComponent(slug)}/members?userId=${encodeURIComponent(member.id)}`,
                      { method: "DELETE" },
                    );
                    await reload();
                  })
                }
              >
                {t("제거")}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className={styles.addRow}>
        <select
          value={addUserId}
          onChange={(event) => setAddUserId(event.target.value)}
          aria-label={t("멤버 추가")}
          className={styles.input}
        >
          <option value="">{t("멤버 추가")}…</option>
          {addable.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name} ({user.email})
            </option>
          ))}
        </select>
        <select
          value={addRole}
          onChange={(event) => setAddRole(event.target.value as UserRole)}
          aria-label={t("역할")}
          className={styles.select}
        >
          {USER_ROLES.map((role) => (
            <option key={role} value={role}>
              {t(ROLE_LABELS[role])}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={styles.pixelButton}
          disabled={busy || !addUserId}
          onClick={() =>
            void run(async () => {
              await apiJson(`/api/spaces/${encodeURIComponent(slug)}/members`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId: addUserId, role: addRole }),
              });
              setAddUserId("");
              await reload();
            })
          }
        >
          {t("추가")}
        </button>
      </div>
      <p className={styles.muted}>
        {t("기본 데스크의 승인된 사용자만 추가할 수 있습니다.")}
      </p>
    </div>
  );
}
