// 화면 공용 오류 헬퍼 — 데스크 화면(FilesView)과 위젯 화면이 같은 규칙으로 메시지를 뽑는다.

const CONNECTION_LOST = "네트워크 연결이 끊겼습니다";

// 성공이라더니 본문이 도중에 끊긴 응답(api-json.ts의 readBody).
export class BrokenResponseError extends Error {
  constructor() {
    super(CONNECTION_LOST);
  }
}

// 요청이 서버에 닿지도 못했을 때 브라우저가 주는 영어 문구(Chrome·Firefox·Safari).
const NETWORK_FAILURE = /failed to fetch|networkerror|load failed/i;

function isConnectionError(error: unknown): boolean {
  return (
    error instanceof BrokenResponseError ||
    (error instanceof TypeError && NETWORK_FAILURE.test(error.message))
  );
}

// 잠깐 끊겼거나 저장소가 잠시 답하지 못한 것 — 보던 것을 치울 이유가 아니다(#50).
export function isPassingFailure(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return isConnectionError(error) || (typeof status === "number" && status >= 500);
}

export function errorMessage(value: unknown, fallback: string): string {
  if (isConnectionError(value)) return CONNECTION_LOST;
  return value instanceof Error ? value.message : fallback;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
