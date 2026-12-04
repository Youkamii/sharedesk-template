import { parseSpaceSlug } from "@/lib/space-slug";
import { runWithSpace, toSpaceContext } from "@/lib/space-context";
import { getSpace } from "@/lib/spaces";

// 기존 주소는 기본 데스크를 가리킨다. 등록 해제된 데스크의 링크는 닫힌다.
export async function resolveDeskToken(value: string) {
  const separator = value.indexOf(".");
  if (separator === -1) return { space: null, token: value };
  const slug = parseSpaceSlug(value.slice(0, separator));
  const token = value.slice(separator + 1);
  if (!slug || !token || token.includes(".")) return null;
  const space = await runWithSpace(null, () => getSpace(slug));
  return space ? { space: toSpaceContext(space), token } : null;
}
