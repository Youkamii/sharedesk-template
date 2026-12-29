import { apiPath } from "@/lib/client/api-path";
import { nativeDownload } from "@/lib/client/transfer";
import {
  isGoogleWorkspacePreviewMime,
  previewKindOf,
} from "@/lib/preview";

type ActivatableEntry = Parameters<typeof previewKindOf>[0];

export type FileActivationAction = "folder" | "preview" | "download";

export function fileActivationAction(
  entry: ActivatableEntry,
  downloadFirst: boolean,
): FileActivationAction {
  if (entry.isFolder) return "folder";
  if (previewKindOf(entry) && !downloadFirst) return "preview";
  return "download";
}

export function downloadFileName(
  entry: Pick<ActivatableEntry, "name" | "mimeType">,
): string {
  if (
    entry.mimeType !== null &&
    isGoogleWorkspacePreviewMime(entry.mimeType) &&
    !entry.name.toLowerCase().endsWith(".pdf")
  ) {
    return `${entry.name}.pdf`;
  }
  return entry.name;
}

// 화면 안에서 볼 때의 주소. 수정 시각(v)이 들어 있어 내용이 바뀌면 주소도 바뀌므로, 서버가
// 사진·영상·PDF를 브라우저에 기억하게 해도 옛 내용을 보여 주지 않는다(#50).
export function previewUrl(entry: {
  id: string;
  modifiedAt?: string | null;
}): string {
  return apiPath(
    `/api/drive/download?id=${encodeURIComponent(entry.id)}&disposition=inline&v=${encodeURIComponent(entry.modifiedAt ?? "")}`,
  );
}

// 원본을 저장 위치 창 없이 바로 받는다(#48). 진행률·취소·"받을 때마다 위치 묻기"는
// 브라우저의 내려받기 기능과 설정에 맡긴다.
export function downloadOriginal(
  entry: Pick<ActivatableEntry, "name" | "mimeType"> & { id: string },
): void {
  nativeDownload(
    apiPath(`/api/drive/download?id=${encodeURIComponent(entry.id)}`),
    downloadFileName(entry),
  );
}
