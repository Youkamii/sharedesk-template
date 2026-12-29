import assert from "node:assert/strict";
import test from "node:test";
import {
  formatDateTime,
  formatDuration,
  formatShot,
  kindLabel,
  mediaFacts,
} from "../src/lib/client/entry-info";
import {
  entryMediaOf,
  MEDIA_FIELDS_V2,
  MEDIA_FIELDS_V3,
} from "../src/lib/storage/drive-media";
import { uploadersOf } from "../src/lib/entry-uploaders";

// Drive가 시험 사진(EXIF를 넣은 JPG)에 실제로 돌려준 값(2026-12-29 실측).
const PHOTO = {
  width: 1067,
  height: 1600,
  rotation: 1,
  date: "2025:06:15 18:25:07",
  cameraMake: "FUJIFILM",
  cameraModel: "X-T5",
  exposureTime: 0.004,
  aperture: 2.8,
  focalLength: 35,
  isoSpeed: 400,
  lens: "XF35mmF1.4 R",
};

test("Drive가 읽어 둔 사진 정보를 화면에 보일 값으로 바꾼다 (#55)", () => {
  assert.deepEqual(entryMediaOf({ imageMediaMetadata: PHOTO }), {
    // 90도 돌려 찍은 사진은 화면에 보이는 방향으로.
    width: 1600,
    height: 1067,
    takenAt: "2025-06-15T18:25:07",
    camera: "FUJIFILM X-T5",
    lens: "XF35mmF1.4 R",
    aperture: 2.8,
    exposure: 0.004,
    iso: 400,
    focalLength: 35,
  });
  assert.deepEqual(
    entryMediaOf({
      videoMediaMetadata: { width: 1280, height: 720, durationMillis: "6999" },
    }),
    { width: 1280, height: 720, duration: 6.999 },
  );
  // 문서처럼 알 수 있는 것이 없으면 칸 자체가 없다.
  assert.equal(entryMediaOf({}), undefined);
  assert.equal(entryMediaOf({ imageMediaMetadata: {} }), undefined);
});

test("파일에 적힌 이상한 값은 걸러 낸다 (#55)", () => {
  const read = (image: object) =>
    entryMediaOf({ imageMediaMetadata: { width: 1, height: 1, ...image } });
  for (const date of [
    "0000:00:00 00:00:00",
    "2025:02:30 10:00:00",
    "    :  :     :  :  ",
    "어제",
  ]) {
    assert.equal(read({ date })?.takenAt, undefined, date);
  }
  // 회사 이름이 모델에 이미 있으면 한 번만, 보이지 않는 글자와 긴 글은 자른다.
  const camera = (cameraMake?: string, cameraModel?: string) =>
    read({ cameraMake, cameraModel })?.camera;
  assert.equal(camera("Canon", "Canon EOS R6"), "Canon EOS R6");
  assert.equal(camera("NIKON CORPORATION", "NIKON Z 6"), "NIKON Z 6");
  assert.equal(camera("Apple", "iPhone 17 Pro"), "Apple iPhone 17 Pro");
  assert.equal(camera("Apple"), "Apple");
  assert.equal(read({ lens: "\u202egnp.exe " })?.lens, "gnp.exe");
  assert.equal(read({ lens: "x".repeat(500) })?.lens?.length, 80);
  assert.equal(read({ aperture: 0, isoSpeed: -1 })?.aperture, undefined);
});

test("위치 정보는 Drive에 묻지도 않는다 (#55)", () => {
  for (const fields of [MEDIA_FIELDS_V2, MEDIA_FIELDS_V3]) {
    assert.doesNotMatch(fields, /location/);
    // 괄호 없이 통째로 달라고 하면 위치까지 온다.
    assert.match(fields, /imageMediaMetadata\(/);
  }
});

test("파일 정보를 글로 적는다 (#55, #57)", () => {
  assert.equal(formatDateTime("2025-06-15T18:25:07"), "2025-06-15 18:25");
  assert.equal(formatDateTime(null), "");
  assert.equal(formatDateTime("nope"), "");
  assert.equal(formatDuration(6.999), "0:07");
  assert.equal(formatDuration(0.2), "0:01");
  assert.equal(formatDuration(3723), "1:02:03");
  const media = entryMediaOf({ imageMediaMetadata: PHOTO })!;
  assert.equal(formatShot(media), "f/2.8 · 1/250s · ISO 400 · 35mm");
  assert.equal(formatShot({ exposure: 2, aperture: 1.7799999 }), "f/1.8 · 2s");
  assert.equal(formatShot({}), "");
  assert.deepEqual(
    mediaFacts(media).map(([label]) => label),
    ["찍은 날짜", "가로×세로", "카메라", "렌즈", "촬영 값"],
  );
  assert.deepEqual(mediaFacts(null), []);

  const t = (text: string, vars: Record<string, string | number> = {}) =>
    text.replace(/\{(\w+)\}/g, (_, name) => String(vars[name]));
  const kind = (name: string, isFolder = false) =>
    kindLabel({ name, isFolder }, t);
  assert.equal(kind("a.jpeg"), "JPEG 파일");
  assert.equal(kind("README"), "파일");
  assert.equal(kind(".env"), "파일");
  assert.equal(kind("사진.모음", true), "폴더");
});

test("올린 사람은 별명이나 손님 표시로만 나가고 실명은 나가지 않는다 (#57)", async () => {
  const uploaders = await uploadersOf(
    [
      { layoutKey: "old" },
      { layoutKey: "visitor" },
      { layoutKey: "key" },
      { layoutKey: "none" },
      { layoutKey: "touched" },
    ],
    {
      old: { uploadedBy: "홍길동" },
      visitor: { uploadedBy: "라네", uploadedByGuest: true },
      key: { uploadedBy: "손님", uploadedById: "key:12345678" },
      touched: { downloadCount: 3 },
      elsewhere: { uploadedBy: "다른 폴더" },
    },
  );
  assert.deepEqual(uploaders, {
    old: { name: null, guest: false },
    visitor: { name: "라네", guest: true },
    key: { name: null, guest: true },
  });
});
