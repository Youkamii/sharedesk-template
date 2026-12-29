import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fragmentShader } from "../src/app/files/wallpaper-shader";
import {
  WALLPAPERS,
  isWallpaperId,
  wallpaperById,
  wallpaperThumb,
} from "../src/lib/wallpapers";

const root = new URL("../", import.meta.url);

test("dawn wallpaper keeps its id while using the accurate dawn-light label", async () => {
  const [source, readme, koReadme] = await Promise.all([
    readFile(new URL("src/lib/wallpapers.ts", root), "utf8"),
    readFile(new URL("README.md", root), "utf8"),
    readFile(new URL("README.ko.md", root), "utf8"),
  ]);

  assert.match(
    source,
    /\{ id: "dawn", name: "여명", src: "\/art\/wall-dawn\.webp" \}/,
  );
  // 표 라벨은 헤더 행과 통일하려고 굵게 쓴다 — 굵기 표기는 선택적으로 본다.
  assert.match(readme, /\|\s*\*{0,2}Dawn\*{0,2}\s*\|\s*\*{0,2}Night [Tt]ide\*{0,2}\s*\|/);
  assert.match(
    readme,
    /!\[Dawn wallpaper\]\(\.\/docs\/sharedesk-wallpaper-dawn\.png\)/,
  );
  assert.match(koReadme, /\|\s*\*{0,2}여명\*{0,2}\s*\|\s*\*{0,2}밤바다\*{0,2}\s*\|/);
  assert.match(
    koReadme,
    /!\[여명 바탕화면\]\(\.\/docs\/sharedesk-wallpaper-dawn\.png\)/,
  );
  assert.doesNotMatch(source, /name: "새벽"/);
  assert.doesNotMatch(koReadme, /새벽 바탕화면/);
});

// WebP(VP8)와 PNG 머리에서 그림 크기를 읽는다.
function imageSize(image: Buffer): [number, number] {
  if (image.subarray(8, 16).toString("latin1") === "WEBPVP8 ") {
    return [image.readUInt16LE(26) & 0x3fff, image.readUInt16LE(28) & 0x3fff];
  }
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  return [image.readUInt32BE(16), image.readUInt32BE(20)];
}

for (const wallpaper of WALLPAPERS) {
  test(`${wallpaper.id} 배경 그림이 화면을 채울 크기로 있다`, async () => {
    const file = (src: string) => readFile(new URL(`public${src}`, root));
    const image = await file(wallpaper.src);
    const [width, height] = imageSize(image);
    assert.ok(width >= 1_500 && height >= 990);
    // 첫 화면에서 받는 가장 큰 그림이다 — 다시 무거워지지 않게 한다(#50).
    assert.ok(image.length < 500 * 1024, `${image.length} 바이트`);
    const thumb = await file(wallpaperThumb(wallpaper.id));
    assert.deepEqual(imageSize(thumb), [240, 160]);
    assert.ok(thumb.length < 20 * 1024);
    if (!wallpaper.scene) return;
    // 움직이는 배경은 그림과 자리가 똑같은 마스크가 있어야 물·하늘·불빛이 어긋나지 않는다.
    assert.deepEqual([width, height], [1_536, 1_024]);
    assert.deepEqual(
      imageSize(await file(wallpaper.src.replace(/\.\w+$/, "-mask.png"))),
      [1_536, 1_024],
    );
    assert.match(fragmentShader(wallpaper.scene), /void main\(\)/);
  });
}

test("움직이는 배경은 동작 줄이기와 그래픽 미지원에서 고정 그림을 남긴다", async () => {
  const [view, motion] = await Promise.all([
    readFile(new URL("src/app/files/FilesView.tsx", root), "utf8"),
    readFile(new URL("src/app/files/AnimatedWallpaper.tsx", root), "utf8"),
  ]);
  assert.match(view, /style=\{\{ backgroundImage: `url\(\$\{wallpaper\.src\}\)` \}\}/);
  assert.match(motion, /prefers-reduced-motion: reduce/);
  assert.match(motion, /if \(!gl\) return;/);
  assert.match(motion, /webglcontextlost/);
});

test("고른 배경은 쿠키에서 읽고, 모르는 값이면 기본 그림을 쓴다 (#50)", async () => {
  assert.equal(wallpaperById("tide").id, "tide");
  for (const unknown of [null, undefined, "", "constructor", "../x"]) {
    assert.equal(wallpaperById(unknown).id, "dusk");
    assert.equal(isWallpaperId(unknown), false);
  }
  // 두 화면 모두 서버가 쿠키를 읽어 첫 화면부터 고른 그림을 보낸다.
  for (const page of ["files", "admin"]) {
    const source = await readFile(new URL(`src/app/${page}/page.tsx`, root), "utf8");
    assert.match(source, /cookieStore\.get\(WALLPAPER_COOKIE\)\?\.value/);
  }
});
