import assert from "node:assert/strict";
import test from "node:test";
import { resizeWindowRect } from "../src/lib/client/window-resize";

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
