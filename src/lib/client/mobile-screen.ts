// 폰 화면의 방문 기록(#49). 폴더에 들어가거나 무언가를 열 때마다 지금 화면을 기록에 쌓아,
// 뒤로가기가 사진·메뉴·채팅·검색·하위 폴더를 하나씩 닫고 최상위에서만 데스크를 떠나게 한다.
// 화면에 무엇이 떠 있는지는 언제나 기록의 맨 위가 정한다.
import { useCallback, useEffect, useRef, useState } from "react";

export type Crumb = { id: string; name: string };

// 목록 위에 덮이는 것. 한 번에 하나만 연다.
export type MobileLayer =
  | "sheet"
  | "viewer"
  | "chat"
  | "trash"
  | "select"
  | "sort";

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

function isCovered(screen: MobileScreen): boolean {
  return screen.search || screen.layer !== null;
}

// 새로고침하면 보던 폴더에서 시작하되, 덮여 있던 것은 다시 열지 않는다.
export function reopenedScreen(screen: MobileScreen): MobileScreen {
  return { ...screen, search: false, layer: null };
}

export function useMobileScreen() {
  const [screen, setScreen] = useState(() =>
    reopenedScreen(readMobileScreen(window.history.state)),
  );
  // 지금 떠 있는 화면. 늦게 끝난 일이 그사이 바뀐 화면을 알아보는 데 쓴다.
  const shownRef = useRef(screen);
  // 데스크 배치로 바뀌어 이 화면이 치워지면 거짓 — 그 뒤에 끝난 일은 기록을 건드리지 않는다.
  const aliveRef = useRef(false);

  // 뒤로가기는 곧바로 끝나지 않는다. 닫기를 두 번 눌러도 한 번만 가게 한다.
  const goingBackRef = useRef(false);
  const back = useCallback(() => {
    if (goingBackRef.current) return;
    goingBackRef.current = true;
    window.history.back();
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    // 새로고침 전에 덮여 있던 검색·메뉴·사진의 기록은 폴더가 나올 때까지 되감는다. 남겨 두면
    // 뒤로가기가 헛돌거나 빈 검색 화면이 뜬다.
    let rewinding = isCovered(readMobileScreen(window.history.state));
    const onPopState = (event: PopStateEvent) => {
      goingBackRef.current = false;
      const arrived = readMobileScreen(event.state);
      if (rewinding && isCovered(arrived)) {
        back();
        return;
      }
      rewinding = false;
      shownRef.current = arrived;
      setScreen(arrived);
    };
    window.addEventListener("popstate", onPopState);
    if (rewinding) back();
    return () => {
      aliveRef.current = false;
      window.removeEventListener("popstate", onPopState);
    };
  }, [back]);

  // Next의 router.refresh()는 지금 기록에서 우리 값을 지운다. 다시 적어 두지 않으면 메뉴를 닫거나
  // 새로고침했을 때 보던 폴더가 아니라 최상위가 뜬다.
  useEffect(() => {
    if (window.history.state?.[STATE_KEY]) return;
    window.history.replaceState({ [STATE_KEY]: shownRef.current }, "");
  });

  function show(
    next: Partial<MobileScreen>,
    write: "pushState" | "replaceState",
  ) {
    shownRef.current = { ...screen, ...next, id: crypto.randomUUID() };
    window.history[write]({ [STATE_KEY]: shownRef.current }, "");
    setScreen(shownRef.current);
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
      const { id } = shownRef.current;
      return () => {
        if (aliveRef.current && shownRef.current.id === id) back();
      };
    },
  };
}
