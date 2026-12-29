import assert from "node:assert/strict";
import test from "node:test";
import { markTrashHandled, stillInTrash } from "../src/lib/client/trash-list";
import type { TrashEntry } from "../src/lib/storage/types";

const entry = (id: string, version: string): TrashEntry => ({
  id,
  layoutKey: `drive:${id}`,
  name: `${id}.jpg`,
  isFolder: false,
  size: 1,
  modifiedAt: null,
  mimeType: "image/jpeg",
  version,
  trashedAt: null,
});

test("휴지통에서 되살리거나 지운 것은 목록이 늦게 바뀌어도 바로 빠지고, 다시 버리면 보인다 (#49)", () => {
  const listed = [entry("a", "1"), entry("b", "1")];
  assert.deepEqual(stillInTrash(listed), listed);
  markTrashHandled([listed[0]]);
  assert.deepEqual(stillInTrash(listed), [listed[1]]);
  assert.deepEqual(stillInTrash([entry("a", "2")]), [entry("a", "2")]);
});
