import {
  WALLPAPER_COOKIE,
  isWallpaperId,
  type WallpaperId,
} from "@/lib/wallpapers";

// 0.14까지는 localStorage에 저장했다.
const LEGACY_STORAGE_KEY = "sharedesk.wallpaper";
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export function saveWallpaperChoice(id: WallpaperId): void {
  document.cookie = `${WALLPAPER_COOKIE}=${id}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}

// 예전 저장값이 남아 있으면 한 번만 쿠키로 옮기고 돌려준다.
export function takeLegacyWallpaperChoice(): WallpaperId | null {
  try {
    const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy === null) return null;
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    if (!isWallpaperId(legacy)) return null;
    saveWallpaperChoice(legacy);
    return legacy;
  } catch {
    // 저장소 접근이 막힌 브라우저에는 옮길 값도 없다.
    return null;
  }
}
