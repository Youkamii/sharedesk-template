// 바탕화면 목록 — 파일 화면(적용)과 설정(선택)이 함께 쓴다. 개인 취향이라 공유 상태가 아닌
// localStorage에 저장한다 (왕복 0·충돌 0).
export const WALLPAPER_STORAGE_KEY = "sharedesk.wallpaper";

// 움직이는 배경의 장면(#47). 그리는 방법은 AnimatedWallpaper가, 어디가 물·하늘·불빛인지는
// 그림과 같은 이름의 -mask.png가 정한다.
export type WallpaperScene = "tide" | "rain" | "snow" | "aurora" | "firefly";

type Wallpaper = {
  id: string;
  name: string;
  src: string;
  scene?: WallpaperScene;
};

const LIST = [
  { id: "dusk", name: "해 질 녘", src: "/art/sharedesk-dusk.png" },
  { id: "night", name: "깊은 밤", src: "/art/wall-night.png" },
  { id: "dawn", name: "여명", src: "/art/wall-dawn.png" },
  { id: "blossom", name: "벚꽃 오후", src: "/art/wall-blossom.webp" },
  { id: "autumn", name: "가을 간이역", src: "/art/wall-autumn.webp" },
  { id: "tide", name: "밤바다", src: "/art/wall-tide.png", scene: "tide" },
  { id: "rain", name: "비 오는 골목", src: "/art/wall-rain.webp", scene: "rain" },
  { id: "snow", name: "눈 내리는 산장", src: "/art/wall-snow.webp", scene: "snow" },
  { id: "aurora", name: "오로라 호수", src: "/art/wall-aurora.webp", scene: "aurora" },
  { id: "firefly", name: "반딧불 숲", src: "/art/wall-firefly.webp", scene: "firefly" },
] as const satisfies readonly Wallpaper[];

export type WallpaperId = (typeof LIST)[number]["id"];
export const WALLPAPERS: readonly (Wallpaper & { id: WallpaperId })[] = LIST;
