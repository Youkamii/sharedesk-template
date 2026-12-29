import assert from "node:assert/strict";
import test from "node:test";
import { detailColumns } from "../src/lib/client/entry-info";
import {
  pressSortKey,
  sortedBy,
  type SortableEntry,
  type SortKey,
} from "../src/lib/client/entry-sort";
import {
  arrangeIcons,
  arrangeRows,
  parseFolderViews,
  rememberView,
  SHARED_VIEW,
  shownOrder,
  withOrder,
} from "../src/lib/client/folder-view";
import { gridColumnsFor, gridSpot, snapToGrid } from "../src/lib/client/icon-grid";
import { rootDesktopGrid } from "../src/lib/client/root-desktop-layout";
import {
  movesTo,
  undoableIn,
  undoOf,
  unchangedSince,
} from "../src/lib/client/shared-layout";

const file = (
  name: string,
  rest: Partial<SortableEntry> = {},
): SortableEntry => ({ name, isFolder: false, size: 1, ...rest });
const folder = (name: string) => file(name, { isFolder: true, size: null });

function names(
  entries: SortableEntry[],
  key: SortKey,
  descending = false,
  uploaderOf?: (entry: SortableEntry) => string | null,
) {
  return sortedBy(entries, { key, descending }, uploaderOf).map(
    (entry) => entry.name,
  );
}

test("이름은 숫자를 크기로 견주고 폴더는 늘 위에 둔다 (#56)", () => {
  const entries = [file("IMG_10.jpg"), folder("나"), file("IMG_2.jpg"), folder("가")];
  assert.deepEqual(names(entries, "name"), ["가", "나", "IMG_2.jpg", "IMG_10.jpg"]);
  assert.deepEqual(names(entries, "name", true), ["나", "가", "IMG_10.jpg", "IMG_2.jpg"]);
  // 원본 순서는 그대로다.
  assert.equal(entries[0].name, "IMG_10.jpg");
});

test("날짜·종류·크기·사진 정보로 정렬하고, 모르는 것은 언제나 맨 뒤에 둔다 (#56, #57)", () => {
  const a = file("a.PNG", {
    size: 300,
    modifiedAt: "2026-01-01T00:00:00Z",
    createdAt: "2026-03-01T00:00:00Z",
    media: { takenAt: "2025-06-15T18:25:07", width: 100, height: 100 },
  });
  const b = file("b.jpg", {
    size: 20,
    modifiedAt: "2026-02-01T00:00:00Z",
    createdAt: "2026-02-01T00:00:00Z",
    media: { takenAt: "2024-06-15T18:25:07", width: 4000, height: 3000 },
  });
  const c = file("c.jpg", { size: null, modifiedAt: null });
  const entries = [c, b, a];
  const expect: Array<[SortKey, string]> = [
    ["modified", "abc"],
    ["created", "bac"],
    ["taken", "bac"],
    ["size", "bac"],
    ["pixels", "abc"],
    ["kind", "bca"],
  ];
  for (const [key, order] of expect) {
    assert.equal(names(entries, key).map((name) => name[0]).join(""), order, key);
  }
  // 거꾸로 돌려도 값이 없는 c는 뒤에 남는다.
  assert.deepEqual(names(entries, "taken", true), ["a.PNG", "b.jpg", "c.jpg"]);
  assert.deepEqual(
    names(entries, "uploader", false, (entry) =>
      entry === a ? "하나" : entry === b ? "가람" : null,
    ),
    ["b.jpg", "a.PNG", "c.jpg"],
  );
});

test("제목 칸을 누르면 날짜와 크기는 큰 것부터, 다시 누르면 거꾸로 (#57)", () => {
  assert.deepEqual(pressSortKey(null, "name"), { key: "name", descending: false });
  const newest = pressSortKey({ key: "name", descending: false }, "modified");
  assert.deepEqual(newest, { key: "modified", descending: true });
  assert.deepEqual(pressSortKey(newest, "modified"), { key: "modified", descending: false });
});

test("아이콘 순서와 자세히 보기 순서는 따로 기억한다 (#56, #57)", () => {
  const details = withOrder(
    { ...SHARED_VIEW, details: true },
    { key: "size", descending: true },
  );
  assert.equal(shownOrder(details)?.key, "size");
  // 아이콘으로 돌아오면 함께 쓰는 자리 그대로다.
  assert.equal(shownOrder({ ...details, details: false }), null);
});

test("폴더마다 보는 방법을 기억하고, 망가진 기록은 함께 쓰는 자리로 읽는다 (#56)", () => {
  const sorted = withOrder(SHARED_VIEW, { key: "taken", descending: true });
  let views = rememberView({}, "a", sorted);
  views = rememberView(views, "b", SHARED_VIEW);
  views = rememberView(views, "a", { ...sorted, details: true });
  assert.deepEqual(Object.keys(views), ["b", "a"]);
  assert.deepEqual(parseFolderViews(JSON.stringify(views)), views);
  for (let index = 0; index < 400; index += 1) {
    views = rememberView(views, `folder-${index}`, SHARED_VIEW);
  }
  assert.equal(Object.keys(views).length, 300);
  assert.equal(views.a, undefined);

  assert.deepEqual(parseFolderViews("{망가짐"), {});
  assert.deepEqual(parseFolderViews(null), {});
  assert.deepEqual(
    parseFolderViews('{"x":{"icons":{"key":"없는 기준","descending":true}},"y":null}'),
    { x: SHARED_VIEW, y: SHARED_VIEW },
  );
});

const keyed = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ layoutKey: `k${index}` }));

test("정렬한 아이콘은 창 너비만큼 한 줄에 놓이고 가로로 넘치지 않는다 (#56)", () => {
  for (const width of [390, 716, 900, 1500]) {
    const columns = gridColumnsFor(width);
    const layout = arrangeIcons(keyed(50), { columns });
    assert.ok(layout.width <= width, `${width}`);
    assert.ok(width - layout.width < 96, `${width}에서 한 칸이 더 들어간다`);
    assert.deepEqual(
      layout.boxes.get(`k${columns}`),
      { ...gridSpot(columns, columns), width: 88, height: 94 },
    );
  }
  assert.equal(gridColumnsFor(20), 1);
});

test("바탕화면은 휴지통을 피한 칸에 차례로 놓고, 모자라면 아래로 잇는다 (#56)", () => {
  const bounds = { width: 1280, height: 628 };
  const cells = rootDesktopGrid(bounds);
  const columns = gridColumnsFor(bounds.width);
  const few = arrangeIcons(keyed(cells.length), { columns, cells });
  assert.deepEqual(
    few.entries.map(({ layoutKey }) => {
      const { x, y } = few.boxes.get(layoutKey)!;
      return { x, y };
    }),
    cells,
  );
  assert.ok(few.height <= bounds.height + 10);
  const many = arrangeIcons(keyed(cells.length + 30), { columns, cells });
  const spots = [...many.boxes.values()].map(({ x, y }) => `${x}:${y}`);
  assert.equal(new Set(spots).size, spots.length);
  assert.ok(many.height > bounds.height);
});

test("자세히 보기는 한 줄에 하나씩, 창 너비를 다 차지하게 놓는다 (#57)", () => {
  const layout = arrangeRows(keyed(3), detailColumns([], { uploader: true }));
  assert.deepEqual(
    [...layout.boxes.values()].map(({ x, y }) => [x, y]),
    [[0, 0], [0, 28], [0, 56]],
  );
  // 줄 오른쪽 끝에서 끌어 골라도 걸린다.
  assert.ok([...layout.boxes.values()].every(({ width }) => width > 10_000));
});

test("사진 칸은 그 폴더에 사진 정보가 있을 때만, 올린 사람은 볼 수 있을 때만 낸다 (#57)", () => {
  const ids = (entries: SortableEntry[], uploader = true) =>
    detailColumns(entries, { uploader }).map(({ id }) => id);
  assert.deepEqual(ids([file("a.txt")]), [
    "name", "modified", "kind", "size", "uploader", "created",
  ]);
  assert.ok(!ids([], false).includes("uploader"));
  assert.deepEqual(
    ids([file("a.txt"), file("b.png", { media: { width: 1, height: 1 } })]).slice(6),
    ["pixels"],
  );
  assert.deepEqual(
    ids([
      file("b.jpg", { media: { width: 1, height: 1, takenAt: "x", camera: "x", iso: 1 } }),
      file("c.mp4", { media: { width: 1, height: 1, duration: 3 } }),
    ]).slice(6),
    ["taken", "pixels", "duration", "camera", "shot"],
  );
});

test("가장 가까운 빈 칸에 맞춘다 — 이미 맞은 것은 두고 겹치지 않게 (#56)", () => {
  const aligned = snapToGrid([
    { x: 20, y: 4 },
    { x: 12, y: 10 },
    { x: 300, y: 330 },
    { x: 0, y: 0 },
  ]);
  assert.deepEqual(aligned[1], { x: 12, y: 10 });
  assert.deepEqual(aligned[0], { x: 108, y: 10 });
  assert.deepEqual(aligned[2], { x: 300, y: 322 });
  assert.equal(new Set(aligned.map(({ x, y }) => `${x}:${y}`)).size, 4);

  // 격자에 맞지 않게 놓인 다른 아이콘이 걸친 칸은 비켜 간다.
  assert.deepEqual(snapToGrid([{ x: 14, y: 12 }], { fixed: [{ x: 60, y: 40 }] }), [
    { x: 204, y: 10 },
  ]);
  // 쓸 수 있는 칸이 정해져 있으면 그 안에서만 찾고, 없으면 제자리에 둔다.
  const cells = [{ x: 12, y: 10 }, { x: 108, y: 10 }];
  assert.deepEqual(snapToGrid([{ x: 900, y: 500 }], { cells }), [cells[1]]);
  assert.deepEqual(
    snapToGrid([{ x: 900, y: 500 }], { cells, fixed: cells }),
    [{ x: 900, y: 500 }],
  );

  // 많이 쌓여 있어도 서로 다른 칸으로 흩어진다.
  const piled = snapToGrid(Array.from({ length: 400 }, () => ({ x: 500, y: 500 })));
  assert.equal(new Set(piled.map(({ x, y }) => `${x}:${y}`)).size, 400);
  assert.ok(piled.every(({ x, y }) => (x - 12) % 96 === 0 && (y - 10) % 104 === 0));
});

test("되돌리기는 화면에 그린 자리가 아니라 저장돼 있던 자리로, 내가 바꾼 것만 되돌린다 (#56)", () => {
  const entries = ["a", "b", "c", "d"].map((key) => ({ id: `id-${key}`, layoutKey: key }));
  const stored = {
    a: { x: 5, y: 5, version: 3 },
    // 넓은 화면에서 오른쪽 끝에 둔 아이콘. 좁은 화면에는 x=1354로 당겨 그려진다.
    b: { x: 1450, y: 10, version: 1 },
    c: { x: 12, y: 114, version: 7 },
  };
  const spots = new Map([
    ["a", { x: 12, y: 10 }],
    ["b", { x: 108, y: 10 }],
    ["c", { x: 12, y: 114 }],
    ["d", { x: 204, y: 10 }],
  ]);
  const moves = movesTo(entries, stored, spots);
  // 이미 그 자리인 c와, 아직 저장된 자리가 없는 d는 보내지 않는다.
  assert.deepEqual(moves, [
    { entryId: "id-a", layoutKey: "a", x: 12, y: 10, from: { x: 5, y: 5 }, version: 3 },
    { entryId: "id-b", layoutKey: "b", x: 108, y: 10, from: { x: 1450, y: 10 }, version: 1 },
  ]);
  const undo = undoOf(moves);
  assert.deepEqual(undo[1], {
    entryId: "id-b", layoutKey: "b", x: 1450, y: 10, from: { x: 108, y: 10 }, version: 2,
  });

  // 그 뒤에 남이 b를 옮겼고(버전 3), a는 이름을 바꿔 id가 달라졌다.
  const renamed = [{ id: "id-a2", layoutKey: "a" }, { id: "id-b", layoutKey: "b" }];
  const now = { a: { x: 12, y: 10, version: 4 }, b: { x: 700, y: 10, version: 3 } };
  assert.deepEqual(unchangedSince(undo, renamed, now), [
    { ...undo[0], entryId: "id-a2" },
  ]);
  // 내 저장이 거부되고 남이 옮긴 것도 버전은 똑같이 하나 올라 있다. 자리가 다르면 남의 것이다.
  assert.deepEqual(unchangedSince(undo, renamed, { b: { x: 700, y: 10, version: 2 } }), []);
  // 지워진 것이 섞여 있어도 나머지는 되돌린다.
  assert.deepEqual(unchangedSince(undo, [renamed[1]], { ...now, b: { x: 108, y: 10, version: 2 } }), [undo[1]]);
});

test("다음 변경이 저장되지 않았으면 앞서 한 변경을 되돌린다 (#56)", () => {
  const entries = [{ id: "id-a", layoutKey: "a" }];
  const at = (x: number, version: number) => ({ a: { x, y: 10, version } });
  const move = (stored: ReturnType<typeof at>, x: number) => ({
    folderId: "folder",
    moves: undoOf(movesTo(entries, stored, new Map([["a", { x, y: 10 }]]))),
  });
  // 0 → 100은 저장됐고, 100 → 200은 보냈지만 답을 못 받았다.
  const first = move(at(0, 1), 100);
  const second = move(at(100, 2), 200);
  const undos = [second, first];
  const undoable = (stored: ReturnType<typeof at>, folderId = "folder") =>
    undoableIn(undos, folderId, entries, stored);
  assert.equal(undoable(at(100, 2)), first, "두 번째가 저장되지 않았다");
  assert.equal(undoable(at(200, 3)), second, "두 번째도 저장돼 있었다");
  assert.equal(undoable(at(300, 4)), undefined, "그 뒤에 남이 다시 옮겼다");
  assert.equal(undoable(at(100, 2), "다른 폴더"), undefined);
});
