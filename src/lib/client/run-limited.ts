// 여러 항목을 한꺼번에 처리하되 동시에 limit개까지만 보낸다(#51). 결과는 넣은 순서대로다.
// 백 개를 고르고 지워도 저장소가 "요청이 너무 많다"며 거절하지 않게 한다.
export async function runLimited<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await task(items[index]);
      }
    }),
  );
  return results;
}
