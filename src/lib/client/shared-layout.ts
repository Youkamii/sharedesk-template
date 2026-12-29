import type { Spot } from "./icon-grid";

// 함께 쓰는 자리를 한꺼번에 옮기고 되돌리는 계산(#56). 저장은 FilesView가 한다.
export type SharedMove = Spot & {
  entryId: string;
  layoutKey: string;
  // 옮기기 전의 자리와 버전. 서버의 것이 이와 다르면 그사이 누가 옮긴 것이다.
  from: Spot;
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
      ? [
          {
            entryId: id,
            layoutKey,
            x: to.x,
            y: to.y,
            from: { x: from.x, y: from.y },
            version: from.version,
          },
        ]
      : [];
  });
}

/** moves를 저장한 뒤 그것을 되돌리는 것들. 저장하면 버전이 하나씩 오른다. */
export function undoOf(moves: readonly SharedMove[]): SharedMove[] {
  return moves.map(({ x, y, from, ...move }) => ({
    ...move,
    ...from,
    from: { x, y },
    version: move.version + 1,
  }));
}

/**
 * 아직 옮기기 전 그대로인 것들. 그 뒤에 누가 다시 옮겼거나 지운 것은 건드리지 않는다. 버전만
 * 보면 안 된다 — 내 저장이 거부되고 남이 옮긴 것도 버전은 똑같이 하나 올라 있다.
 */
export function unchangedSince(
  moves: readonly SharedMove[],
  entries: readonly PlacedEntry[],
  stored: StoredSpots,
): SharedMove[] {
  const ids = new Map(entries.map(({ id, layoutKey }) => [layoutKey, id]));
  return moves.flatMap((move) => {
    // local 저장소의 id는 경로라 이름을 바꾸면 달라진다. 지금 것을 쓴다.
    const entryId = ids.get(move.layoutKey);
    const now = stored[move.layoutKey];
    return entryId &&
      now?.version === move.version &&
      now.x === move.from.x &&
      now.y === move.from.y
      ? [{ ...move, entryId }]
      : [];
  });
}

/**
 * 한꺼번에 바꾼 기록들(최근 것부터) 가운데 이 폴더에서 지금 되돌릴 수 있는 것. 저장됐는지 모르는
 * 기록도 섞여 있을 수 있다 — 저장되지 않았으면 내가 놓은 그대로인 것이 없어, 그 앞의 것이 나온다.
 */
export function undoableIn<
  T extends { folderId: string; moves: readonly SharedMove[] },
>(
  undos: readonly T[],
  folderId: string,
  entries: readonly PlacedEntry[],
  stored: StoredSpots,
): T | undefined {
  return undos.find(
    (undo) =>
      undo.folderId === folderId &&
      unchangedSince(undo.moves, entries, stored).length > 0,
  );
}
