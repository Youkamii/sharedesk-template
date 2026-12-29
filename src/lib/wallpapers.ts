// 바탕화면 목록 — 파일 화면(적용·서랍에서 고르기)과 관리자 설정(고르기)이 함께 쓴다.
// 개인 취향이라 공유 상태가 아니라 이 브라우저의 쿠키에 둔다. 쿠키라서 서버가 첫 화면부터
// 고른 그림 한 장만 보낸다(#50).
// /art는 브라우저가 오래 기억한다(next.config.ts) — 그림을 바꿀 때는 파일 이름도 바꾼다.
export const WALLPAPER_COOKIE = "sharedesk_wallpaper";

// 움직이는 배경의 장면(#47). 그리는 방법은 AnimatedWallpaper가, 어디가 물·하늘·불빛인지는
// 그림과 같은 이름의 -mask.png가 정한다.
export type WallpaperScene = "tide" | "rain" | "snow" | "aurora" | "firefly";

type WallpaperEntry = {
  id: string;
  name: string;
  src: string;
  scene?: WallpaperScene;
};

const LIST = [
  { id: "dusk", name: "해 질 녘", src: "/art/sharedesk-dusk.webp" },
  { id: "night", name: "깊은 밤", src: "/art/wall-night.webp" },
  { id: "dawn", name: "여명", src: "/art/wall-dawn.webp" },
  { id: "blossom", name: "벚꽃 오후", src: "/art/wall-blossom.webp" },
  { id: "autumn", name: "가을 간이역", src: "/art/wall-autumn.webp" },
  { id: "tide", name: "밤바다", src: "/art/wall-tide.webp", scene: "tide" },
  { id: "rain", name: "비 오는 골목", src: "/art/wall-rain.webp", scene: "rain" },
  { id: "snow", name: "눈 내리는 산장", src: "/art/wall-snow.webp", scene: "snow" },
  { id: "aurora", name: "오로라 호수", src: "/art/wall-aurora.webp", scene: "aurora" },
  { id: "firefly", name: "반딧불 숲", src: "/art/wall-firefly.webp", scene: "firefly" },
] as const satisfies readonly WallpaperEntry[];

export type WallpaperId = (typeof LIST)[number]["id"];
export type Wallpaper = WallpaperEntry & { id: WallpaperId };
export const WALLPAPERS: readonly Wallpaper[] = LIST;

// 고르는 화면에 늘어놓는 작은 그림.
export function wallpaperThumb(id: WallpaperId): string {
  return `/art/thumbs/${id}.webp`;
}

export function isWallpaperId(id: unknown): id is WallpaperId {
  return WALLPAPERS.some((wallpaper) => wallpaper.id === id);
}

// 고른 적이 없거나 사라진 배경이면 기본 그림.
export function wallpaperById(id: string | null | undefined): Wallpaper {
  return WALLPAPERS.find((wallpaper) => wallpaper.id === id) ?? WALLPAPERS[0];
}
