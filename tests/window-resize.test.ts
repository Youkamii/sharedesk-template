import assert from "node:assert/strict";
import test from "node:test";
import { moveWindowRect, resizeWindowRect } from "../src/lib/client/window-resize";
import { parseWindowSizes } from "../src/lib/client/window-sizes";
import { runLimited } from "../src/lib/client/run-limited";

const origin = { x: 100, y: 100, width: 500, height: 400 };
const limits = { left: 6, top: 40, right: 1000, bottom: 800, minWidth: 390, minHeight: 300 };

test("오른쪽 아래를 끌면 왼쪽 위는 그대로이고 화면 안에서 멈춘다", () => {
  assert.deepEqual(resizeWindowRect(origin, "se", { x: 50, y: 60 }, limits), {
    x: 100, y: 100, width: 550, height: 460,
  });
  assert.deepEqual(resizeWindowRect(origin, "se", { x: 9999, y: 9999 }, limits), {
    x: 100, y: 100, width: 900, height: 700,
  });
});

test("왼쪽 위를 끌면 오른쪽 아래가 그대로다", () => {
  for (const delta of [{ x: -30, y: -20 }, { x: -9999, y: -9999 }, { x: 9999, y: 9999 }]) {
    const next = resizeWindowRect(origin, "nw", delta, limits);
    assert.equal(next.x + next.width, 600);
    assert.equal(next.y + next.height, 500);
    assert.ok(next.width >= 390 && next.height >= 300 && next.x >= 6 && next.y >= 40);
  }
});

test("한 변만 끌면 다른 방향은 바뀌지 않는다", () => {
  assert.deepEqual(resizeWindowRect(origin, "e", { x: 10, y: 99 }, limits), { ...origin, width: 510 });
  assert.deepEqual(resizeWindowRect(origin, "n", { x: 99, y: -10 }, limits), { ...origin, y: 90, height: 410 });
});

test("창을 옮겨도 다시 잡을 제목줄이 화면 안에 남는다 (#52)", () => {
  assert.deepEqual(moveWindowRect(origin, { x: 20, y: -10 }, limits), { ...origin, x: 120, y: 90 });
  const far = moveWindowRect(origin, { x: 9999, y: 9999 }, limits);
  assert.ok(far.x < limits.right - 100 && far.y < limits.bottom - 30);
  const back = moveWindowRect(origin, { x: -9999, y: -9999 }, limits);
  assert.deepEqual([back.x, back.y], [limits.left, limits.top]);
  assert.deepEqual([far.width, far.height], [origin.width, origin.height]);
});

test("기억한 창 크기가 깨져 있으면 그 창만 기본 크기를 쓴다 (#52)", () => {
  assert.deepEqual(parseWindowSizes(null), {});
  assert.deepEqual(parseWindowSizes("{"), {});
  assert.deepEqual(parseWindowSizes("[]"), {});
  assert.deepEqual(
    parseWindowSizes('{"folder":{"width":900,"height":600},"chat":{"width":-1,"height":5},"note":null}'),
    { folder: { width: 900, height: 600 } },
  );
});

test("묶음 작업은 정한 수까지만 함께 보내고 결과는 넣은 순서다 (#51)", async () => {
  let running = 0;
  let most = 0;
  const results = await runLimited([30, 5, 20, 1, 10], 2, async (delay) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, delay));
    running -= 1;
    return delay * 2;
  });
  assert.deepEqual(results, [60, 10, 40, 2, 20]);
  assert.equal(most, 2);
  assert.deepEqual(await runLimited([], 4, async () => 1), []);
});
