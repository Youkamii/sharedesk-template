// 본 폴더의 마지막 목록을 기억해, 다시 열 때 그것부터 보여 준다(#50). 최근에 본 순서로
// 이만큼만 남기고 오래된 것부터 버린다. 데스크와 폰 화면이 함께 쓴다.
const REMEMBERED_FOLDERS = 60;

export function rememberFolder<T>(
  memory: Map<string, T>,
  folderId: string,
  listing: T,
): void {
  memory.delete(folderId);
  memory.set(folderId, listing);
  for (const oldest of memory.keys()) {
    if (memory.size <= REMEMBERED_FOLDERS) break;
    memory.delete(oldest);
  }
}
