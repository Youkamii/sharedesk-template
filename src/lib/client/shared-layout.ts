import type { Spot } from "./icon-grid";

// 함께 쓰는 자리를 한꺼번에 옮기고 되돌리는 계산(#56). 저장은 FilesView가 한다.
export type SharedMove = Spot & {
  entryId: string;
  layoutKey: string;
  // 서버가 이 아이콘에 대해 들고 있을 버전. 다르면 그사이 누가 옮긴 것이라 저장이 거부된다.
  version: number;
};

type StoredSpots = Readonly<Record<string, Spot & { version: number }>>;
type PlacedEntry = { id: string; layoutKey: string };

/**
 * 저장된 자리에서 spots로 옮겨야 하는 것들. 화면에 그린 자리와 견주면 안 된다 — 좁은 화면에서는
 * 바깥에 놓인 아이콘을 잠시 안쪽에 그린다.
 */
export function movesTo(
  entries: readonly PlacedEntry[],
  stored: StoredSpots,
  spots: ReadonlyMap<string, Spot>,
): SharedMove[] {
  return entries.flatMap(({ id, layoutKey }) => {
    const from = stored[layoutKey];
    const to = spots.get(layoutKey);
    return from && to && (from.x !== to.x || from.y !== to.y)
      ? [{ entryId: id, layoutKey, x: to.x, y: to.y, version: from.version }]
      : [];
  });
}

/** moves를 저장한 뒤 되돌릴 자리들. 저장하면 버전이 하나씩 오른다. */
export function undoOf(
  moves: readonly SharedMove[],
  stored: StoredSpots,
): SharedMove[] {
  return moves.map((move) => {
    const { x, y } = stored[move.layoutKey];
    return { ...move, x, y, version: move.version + 1 };
  });
}

/** 되돌릴 것 가운데 아직 그대로인 것. 그 뒤에 누가 다시 옮겼거나 지운 것은 건드리지 않는다. */
export function unchangedSince(
  undo: readonly SharedMove[],
  entries: readonly PlacedEntry[],
  stored: StoredSpots,
): SharedMove[] {
  const ids = new Map(entries.map(({ id, layoutKey }) => [layoutKey, id]));
  return undo.flatMap((move) => {
    // local 저장소의 id는 경로라 이름을 바꾸면 달라진다. 지금 것을 쓴다.
    const entryId = ids.get(move.layoutKey);
    return entryId && stored[move.layoutKey]?.version === move.version
      ? [{ ...move, entryId }]
      : [];
  });
}
