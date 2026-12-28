import assert from "node:assert/strict";
import test from "node:test";
import {
  folderImagePreviewEntries,
  nearbyFolderImages,
  nextPreviewKey,
} from "../src/lib/client/folder-side-preview";

const entries = [
  {
    layoutKey: "folder",
    name: "사진",
    isFolder: true,
    mimeType: "application/vnd.google-apps.folder",
  },
  {
    layoutKey: "first",
    name: "첫 사진.png",
    isFolder: false,
    mimeType: "image/png",
  },
  {
    layoutKey: "text",
    name: "설명.txt",
    isFolder: false,
    mimeType: "text/plain",
  },
  {
    layoutKey: "second",
    name: "움직이는 사진.gif",
    isFolder: false,
    mimeType: "image/gif",
  },
];

test("폴더 우측 미리보기는 이미지와 GIF만 원래 순서대로 고른다", () => {
  assert.deepEqual(
    folderImagePreviewEntries(entries).map((entry) => entry.layoutKey),
    ["first", "second"],
  );
});

test("미리 받을 이미지는 지금 것에서 가까운 순서이고 목록 밖을 넘지 않는다", () => {
  assert.deepEqual(nearbyFolderImages(["a", "b", "c", "d", "e"], 1, 2), ["c", "a", "d"]);
  assert.deepEqual(nearbyFolderImages(["a"], 0, 2), []);
});

// 두 줄짜리 화면. 이름 순서와 놓인 자리가 다르다.
const icon = (layoutKey: string, x: number, y: number) => ({
  layoutKey,
  x,
  y,
  width: 100,
  height: 100,
});
const icons = [
  icon("last", 200, 0),
  icon("a", 0, 0),
  icon("b", 100, 0),
  icon("c", 0, 120),
];

test("방향키 탐색은 놓인 순서로 모든 파일을 지나고 맨 끝에서만 멈춘다", () => {
  assert.equal(nextPreviewKey(icons, "a", "ArrowRight"), "b");
  assert.equal(nextPreviewKey(icons, "last", "ArrowRight"), "c");
  assert.equal(nextPreviewKey(icons, "c", "ArrowLeft"), "last");
  assert.equal(nextPreviewKey(icons, "c", "ArrowRight"), null);
  assert.equal(nextPreviewKey(icons, "a", "ArrowLeft"), null);
  assert.equal(nextPreviewKey(icons, "missing", "ArrowRight"), "a");
});

test("위아래는 가까운 줄로 가고 그쪽에 줄이 없으면 앞뒤로 넘긴다", () => {
  assert.equal(nextPreviewKey(icons, "a", "ArrowDown"), "c");
  assert.equal(nextPreviewKey(icons, "c", "ArrowUp"), "a");
  assert.equal(nextPreviewKey(icons, "b", "ArrowUp"), "a");
  assert.equal(nextPreviewKey(icons, "c", "ArrowDown"), null);
});

test("조금 어긋나게 놓은 아이콘도 같은 줄로 보고 옆으로 넘긴다", () => {
  const moved = [icon("a", 12, 26), icon("b", 108, 20), icon("c", 204, 12), icon("d", 12, 136)];
  assert.equal(nextPreviewKey(moved, "a", "ArrowRight"), "b");
  assert.equal(nextPreviewKey(moved, "a", "ArrowLeft"), null);
  assert.equal(nextPreviewKey(moved, "c", "ArrowRight"), "d");
  assert.equal(nextPreviewKey(moved, "b", "ArrowDown"), "d");
});
