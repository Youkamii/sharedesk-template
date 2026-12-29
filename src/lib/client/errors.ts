// 화면 공용 오류 헬퍼 — 데스크 화면(FilesView)과 위젯 화면이 같은 규칙으로 메시지를 뽑는다.

// 요청이 서버에 닿지 못했거나 받다가 끊겼을 때 브라우저가 주는 영어 문구(Chrome·Firefox·Safari).
const NETWORK_FAILURE = /failed to fetch|network ?error|load failed|body stream/i;

function isConnectionError(error: unknown): boolean {
  // 본문이 잘린 채 끝나면 JSON을 읽지 못한다(SyntaxError).
  return (
    error instanceof SyntaxError ||
    (error instanceof TypeError && NETWORK_FAILURE.test(error.message))
  );
}

// 잠깐 끊겼거나 저장소가 잠시 답하지 못한 것 — 보던 것을 치울 이유가 아니다(#50).
export function isPassingFailure(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return isConnectionError(error) || (typeof status === "number" && status >= 500);
}

export function errorMessage(value: unknown, fallback: string): string {
  if (isConnectionError(value)) return "네트워크 연결이 끊겼습니다";
  return value instanceof Error ? value.message : fallback;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
