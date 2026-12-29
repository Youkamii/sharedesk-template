import type { EntryAudit } from "@/lib/entry-audit";
import type { RecentActor } from "@/lib/recent-files";
import { memberNicknames, recentActor } from "@/lib/recent-files-load";
import type { Entry } from "@/lib/storage/types";

/**
 * 자세히 보기(#57)의 "올린 사람" — layoutKey마다. 최근 파일 창과 같은 규칙으로, 멤버는 지금
 * 별명만 내보내고 실명은 내보내지 않는다. 기록이 없는 항목은 빠진다.
 */
export async function uploadersOf(
  entries: readonly Pick<Entry, "layoutKey">[],
  audits: Readonly<Record<string, EntryAudit>>,
): Promise<Record<string, RecentActor>> {
  const uploads = entries.flatMap(({ layoutKey }) => {
    const audit = audits[layoutKey];
    const guest = audit?.uploadedByGuest === true;
    return audit?.uploadedBy || guest
      ? [
          {
            layoutKey,
            by: audit.uploadedBy ?? null,
            byId: audit.uploadedById ?? null,
            guest,
          },
        ]
      : [];
  });
  const nicknames = await memberNicknames(uploads);
  return Object.fromEntries(
    uploads.map((upload) => [
      upload.layoutKey,
      recentActor(upload, nicknames),
    ]),
  );
}
