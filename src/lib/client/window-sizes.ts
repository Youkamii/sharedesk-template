// 창 종류마다 마지막으로 맞춘 크기(#52). 개인 취향이라 이 브라우저에만 남긴다.
export type WindowKind =
  | "folder"
  | "preview"
  | "search"
  | "trash"
  | "note"
  | "chat"
  | "recent"
  | "links"
  | "quick"
  | "import";
export type WindowSize = { width: number; height: number };
export type WindowSizes = Partial<Record<WindowKind, WindowSize>>;

const STORAGE_KEY = "sharedesk.window-sizes";

function isSize(value: unknown): value is WindowSize {
  const size = value as Partial<WindowSize> | null;
  return (
    typeof size?.width === "number" &&
    typeof size.height === "number" &&
    size.width > 0 &&
    size.height > 0 &&
    Number.isFinite(size.width + size.height)
  );
}

export function parseWindowSizes(raw: string | null): WindowSizes {
  try {
    const parsed: unknown = JSON.parse(raw ?? "{}");
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([, size]) => isSize(size)),
    );
  } catch {
    return {};
  }
}

export function readWindowSizes(): WindowSizes {
  try {
    return parseWindowSizes(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    // 저장소 접근이 막힌 브라우저에서는 기본 크기를 쓴다.
    return {};
  }
}

// 다른 탭에서 바꾼 창의 크기를 덮지 않게, 저장된 것을 다시 읽어 이 창만 바꾼다.
export function saveWindowSize(
  kind: WindowKind,
  { width, height }: WindowSize,
): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...readWindowSizes(),
        [kind]: { width: Math.round(width), height: Math.round(height) },
      }),
    );
  } catch {
    // 저장이 막혀도 지금 창의 크기는 유지된다.
  }
}
