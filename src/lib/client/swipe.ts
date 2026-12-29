// 손가락으로 민 거리로 무엇을 할지 정한다(#49). 살짝 스친 것은 아무것도 하지 않는다.
const CLOSE_DISTANCE_PX = 110;

export function swipeAction(
  dx: number,
  dy: number,
  screenWidth: number,
): "next" | "previous" | "close" | null {
  if (Math.abs(dy) > Math.abs(dx)) {
    return dy > CLOSE_DISTANCE_PX ? "close" : null;
  }
  // 작은 화면에서도 큰 화면에서도 비슷한 힘으로 넘어가게 폭의 5분의 1쯤, 많아야 90px.
  if (Math.abs(dx) < Math.min(90, screenWidth / 5)) return null;
  return dx < 0 ? "next" : "previous";
}
