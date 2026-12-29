import type { TrashEntry } from "@/lib/storage/types";

// 되살리거나 완전히 지운 것은 휴지통에서 바로 뺀다. Drive의 휴지통 목록은 늦게 바뀌기도 해서, 다시
// 읽은 목록에 아직 들어 있어도 뺀다. 되살렸다가 다시 버린 것은 버전이 달라 그대로 보인다.
const handled = new Set<string>();

function keyOf({ id, version }: TrashEntry): string {
  return `${version} ${id}`;
}

export function markTrashHandled(entries: readonly TrashEntry[]): void {
  for (const entry of entries) handled.add(keyOf(entry));
}

export function stillInTrash(entries: readonly TrashEntry[]): TrashEntry[] {
  return entries.filter((entry) => !handled.has(keyOf(entry)));
}
