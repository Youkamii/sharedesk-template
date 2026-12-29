// 폰 화면의 방문 기록(#49). 폴더에 들어가거나 무언가를 열 때마다 지금 화면을 기록에 쌓아,
// 뒤로가기가 사진·메뉴·채팅·검색·하위 폴더를 하나씩 닫고 최상위에서만 데스크를 떠나게 한다.
// 화면에 무엇이 떠 있는지는 언제나 기록의 맨 위가 정한다.
import { useEffect, useRef, useState } from "react";

export type Crumb = { id: string; name: string };

// 목록 위에 덮이는 것. 한 번에 하나만 연다.
export type MobileLayer = "sheet" | "viewer" | "chat" | "trash" | "select";

export type MobileScreen = {
  // 들어온 폴더들. 루트는 넣지 않는다.
  trail: Crumb[];
  // 바로 앞 기록이 상위 폴더인가 — 그러면 "위로"가 새 기록을 쌓지 않고 되감는다.
  fromParent: boolean;
  search: boolean;
  layer: MobileLayer | null;
  // 화면을 열 때마다 새로 붙는 이름표. 늦게 끝난 일이 자기가 닫을 화면인지 알아본다.
  id: string;
};

// history.state에는 Next의 값도 함께 있어 우리 것은 한 칸에 모아 둔다.
const STATE_KEY = "sharedeskScreen";

const HOME: MobileScreen = {
  trail: [],
  fromParent: false,
  search: false,
  layer: null,
  id: "",
};

function isCrumb(value: unknown): value is Crumb {
  const crumb = value as Partial<Crumb> | null;
  return typeof crumb?.id === "string" && typeof crumb.name === "string";
}

export function readMobileScreen(historyState: unknown): MobileScreen {
  const saved = (historyState as Record<string, unknown> | null)?.[STATE_KEY] as
    | Partial<MobileScreen>
    | undefined;
  if (!saved || !Array.isArray(saved.trail) || !saved.trail.every(isCrumb)) {
    return HOME;
  }
  return {
    trail: saved.trail,
    fromParent: saved.fromParent === true,
    search: saved.search === true,
    layer: saved.layer ?? null,
    id: typeof saved.id === "string" ? saved.id : "",
  };
}

// 새로고침하면 보던 폴더에서 시작하되, 덮여 있던 것은 다시 열지 않는다.
export function reopenedScreen(screen: MobileScreen): MobileScreen {
  return { ...screen, search: false, layer: null };
}

export function useMobileScreen() {
  const [screen, setScreen] = useState(() =>
    reopenedScreen(readMobileScreen(window.history.state)),
  );

  // 뒤로가기는 곧바로 끝나지 않는다. 닫기를 두 번 눌러도 한 번만 가게 한다.
  const goingBackRef = useRef(false);

  useEffect(() => {
    const here = readMobileScreen(window.history.state);
    if (here.search || here.layer) {
      window.history.replaceState({ [STATE_KEY]: reopenedScreen(here) }, "");
    }
    const onPopState = (event: PopStateEvent) => {
      goingBackRef.current = false;
      setScreen(readMobileScreen(event.state));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function back() {
    if (goingBackRef.current) return;
    goingBackRef.current = true;
    window.history.back();
  }

  function show(
    next: Partial<MobileScreen>,
    write: "pushState" | "replaceState",
  ) {
    const shown = { ...screen, ...next, id: crypto.randomUUID() };
    window.history[write]({ [STATE_KEY]: shown }, "");
    setScreen(shown);
  }

  return {
    screen,
    // 새 화면을 연다 — 뒤로가기로 지금 화면에 돌아온다.
    open: (next: Partial<MobileScreen>) => show(next, "pushState"),
    // 지금 화면을 바꾼다 — 뒤로가기는 그 앞 화면으로 간다.
    replace: (next: Partial<MobileScreen>) => show(next, "replaceState"),
    // 지금 화면을 닫는다.
    back,
    // 지금 화면을 나중에 닫는 함수. 그사이 사용자가 먼저 닫았거나 다른 것을 열었으면
    // 아무것도 하지 않는다 — 폴더에서 튕기거나 데스크를 떠나지 않게.
    closerForNow() {
      const { id } = readMobileScreen(window.history.state);
      return () => {
        if (readMobileScreen(window.history.state).id === id) back();
      };
    },
  };
}
