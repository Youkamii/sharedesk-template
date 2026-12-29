// 화면(page)과 API(route)는 따로 묶여, 한 서버 안에서도 같은 모듈을 각자 갖는다. 모듈 변수에 둔
// 기억도 둘로 나뉘어, 화면이 방금 읽은 사용자 명단·상태 폴더·구글 토큰을 첫 API 요청이 처음부터
// 다시 읽는다(실제 Drive에서 약 1.8초, #50). 프로세스에 한 벌만 두고 함께 쓴다.
const HOLDER = Symbol.for("sharedesk.process-shared");

export function processShared<T extends object>(
  name: string,
  create: () => T,
): T {
  const holder = globalThis as { [HOLDER]?: Map<string, object> };
  const shared = (holder[HOLDER] ??= new Map());
  const existing = shared.get(name);
  if (existing) return existing as T;
  const created = create();
  shared.set(name, created);
  return created;
}
