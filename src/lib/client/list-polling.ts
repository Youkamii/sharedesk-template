// 목록을 저절로 최신으로 둔다(#49·#50) — 30초마다, 가려졌다 돌아오면, 끊겼다 이어지면.
// 가려져 있는 동안은 쉰다. 데스크와 폰 화면이 함께 쓰고, 돌려준 함수를 부르면 멈춘다.
const LIST_POLL_MS = 30_000;
// 잠깐 다른 탭을 보고 온 것까지 다시 읽지는 않는다.
const LONG_ABSENCE_MS = 5_000;

export function keepListFresh(read: () => void): () => void {
  let hiddenAt = document.hidden ? Date.now() : null;
  const onVisibilityChange = () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      return;
    }
    if (hiddenAt !== null && Date.now() - hiddenAt > LONG_ABSENCE_MS) read();
    hiddenAt = null;
  };
  const timer = window.setInterval(() => {
    if (!document.hidden) read();
  }, LIST_POLL_MS);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("online", read);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("online", read);
  };
}
