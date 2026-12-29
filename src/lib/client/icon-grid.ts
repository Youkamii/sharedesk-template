// 아이콘이 놓이는 격자. 서버가 새 항목에 자리를 줄 때(desktop-layout)와 같은 칸이다.
export const ICON_WIDTH = 88;
export const ICON_HEIGHT = 94;
export const ICON_COLUMN_WIDTH = 96;
export const ICON_ROW_HEIGHT = 104;
export const ICON_COLUMNS = 6;
export const ICON_INSET_X = 12;
export const ICON_INSET_Y = 10;

export type Spot = { x: number; y: number };

/** 왼쪽 위부터 가로로 채울 때 index번째 칸. */
export function gridSpot(index: number, columns = ICON_COLUMNS): Spot {
  return {
    x: ICON_INSET_X + (index % columns) * ICON_COLUMN_WIDTH,
    y: ICON_INSET_Y + Math.floor(index / columns) * ICON_ROW_HEIGHT,
  };
}

/** 이 너비에서 가로로 스크롤하지 않고 한 줄에 놓을 수 있는 아이콘 수. */
export function gridColumnsFor(width: number): number {
  const icons = width - ICON_INSET_X * 2 + ICON_COLUMN_WIDTH - ICON_WIDTH;
  return Math.max(1, Math.floor(icons / ICON_COLUMN_WIDTH));
}

type Cell = { column: number; row: number };

const cellKey = ({ column, row }: Cell) => `${column}:${row}`;

function cellNear({ x, y }: Spot): Cell {
  return {
    column: Math.max(0, Math.round((x - ICON_INSET_X) / ICON_COLUMN_WIDTH)),
    row: Math.max(0, Math.round((y - ICON_INSET_Y) / ICON_ROW_HEIGHT)),
  };
}

function spotOf({ column, row }: Cell): Spot {
  return {
    x: ICON_INSET_X + column * ICON_COLUMN_WIDTH,
    y: ICON_INSET_Y + row * ICON_ROW_HEIGHT,
  };
}

function distance(from: Spot, to: Spot): number {
  return Math.hypot(from.x - to.x, from.y - to.y);
}

// 칸에 맞지 않게 놓인 아이콘은 많게는 네 칸에 걸친다.
function cellsUnder(spot: Spot): Cell[] {
  const near = cellNear(spot);
  return [-1, 0, 1].flatMap((down) =>
    [-1, 0, 1]
      .map((right) => ({ column: near.column + right, row: near.row + down }))
      .filter((cell) => {
        const at = spotOf(cell);
        return (
          Math.abs(at.x - spot.x) < ICON_WIDTH &&
          Math.abs(at.y - spot.y) < ICON_HEIGHT
        );
      }),
  );
}

// 가운데 칸에서 reach칸 떨어진 네모 테두리의 칸들.
function ring({ column, row }: Cell, reach: number): Cell[] {
  const cells: Cell[] = [];
  for (let down = -reach; down <= reach; down += 1) {
    const step = Math.abs(down) === reach ? 1 : reach * 2;
    for (let right = -reach; right <= reach; right += step) {
      cells.push({ column: column + right, row: row + down });
    }
  }
  return cells.filter((cell) => cell.column >= 0 && cell.row >= 0);
}

/**
 * 아이콘마다 가장 가까운 빈 칸(#56). 이미 칸에 가까운 것부터 자리를 잡아 되도록 덜 움직인다.
 * fixed는 그대로 둘 다른 아이콘들이고, cells를 주면 그 칸에만 놓는다. 빈 칸이 없으면 제자리다.
 */
export function snapToGrid(
  spots: readonly Spot[],
  { fixed = [], cells }: { fixed?: readonly Spot[]; cells?: readonly Spot[] } = {},
): Spot[] {
  const taken = new Set(fixed.flatMap(cellsUnder).map(cellKey));

  const nearestFree = (spot: Spot): Cell | undefined => {
    const nearer = (best: Cell | undefined, cell: Cell) =>
      taken.has(cellKey(cell)) ||
      (best && distance(spot, spotOf(best)) <= distance(spot, spotOf(cell)))
        ? best
        : cell;
    if (cells) return cells.map(cellNear).reduce(nearer, undefined);
    const near = cellNear(spot);
    let best: Cell | undefined;
    for (let reach = 0; ; reach += 1) {
      // 대각선 칸보다 한 바퀴 바깥의 곧은 칸이 가까울 수 있어, 찾은 뒤 한 바퀴 더 본다.
      const found = best !== undefined;
      best = ring(near, reach).reduce(nearer, best);
      if (found) return best;
    }
  };

  const result = [...spots];
  spots
    .map((spot, index) => ({
      spot,
      index,
      off: distance(spot, spotOf(cellNear(spot))),
    }))
    .sort((left, right) => left.off - right.off)
    .forEach(({ spot, index }) => {
      const cell = nearestFree(spot);
      if (!cell) return;
      taken.add(cellKey(cell));
      result[index] = spotOf(cell);
    });
  return result;
}
