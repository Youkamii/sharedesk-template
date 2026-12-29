import { NextRequest, NextResponse } from "next/server";
import { getAdapter } from "@/lib/storage";
import { errorResponse, runWithSession } from "@/lib/api";
import { recordEntryDownloadAfter } from "@/lib/entry-audit";
import { inlineContentType } from "@/lib/preview";

const OFFICE_FALLBACK_CSP = [
  "default-src 'none'",
  "script-src 'none'",
  "style-src 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");

export async function GET(req: NextRequest) {
  const wantsInline =
    req.nextUrl.searchParams.get("disposition") === "inline";
  return runWithSession({ fresh: wantsInline }, async ({ session }) => {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id가 필요합니다" }, { status: 400 });
    }
    const range = req.headers.get("range") ?? undefined;
    try {
      const adapter = getAdapter();
      const file = wantsInline
        ? await adapter.preview(id, range)
        : await adapter.download(id, range);
      // 속성 창(#14)의 "다운로드 기록". 미리보기(inline)는 열람이지
      // 내려받기가 아니고, 범위 요청은 한 번의 내려받기가 여러 요청으로
      // 쪼개진 것이라 세지 않는다 — 통짜 요청만 한 건으로 남긴다.
      if (!wantsInline && !range) {
        void adapter
          .getEntry(id)
          .then((entry) =>
            recordEntryDownloadAfter(entry.layoutKey, session.name),
          )
          .catch(() => undefined);
      }
      // 따옴표·백슬래시는 quoted-string 파싱을 깨뜨리므로 ASCII 폴백에서 제거한다.
      const asciiName = file.name
        .replace(/[^\x20-\x7e]/g, "_")
        .replace(/["\\]/g, "'");
      // RFC 5987 attr-char에 없는 문자까지 인코딩 (encodeURIComponent가 남기는 ' * ( ) !).
      const encodedName = encodeURIComponent(file.name).replace(
        /['()*!]/g,
        (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
      );
      const generatedOfficeFallback =
        wantsInline && file.generatedPreview === "office-fallback";
      const inlineType = generatedOfficeFallback
        ? "text/html; charset=utf-8"
        : wantsInline
          ? inlineContentType(file.mimeType, file.name)
          : null;
      const headers = new Headers({
        "Content-Type": inlineType ?? file.mimeType,
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `${inlineType ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`,
      });
      if (generatedOfficeFallback) {
        headers.set("Cache-Control", "private, no-store");
        headers.set("Content-Security-Policy", OFFICE_FALLBACK_CSP);
        headers.set("X-Frame-Options", "SAMEORIGIN");
      } else if (
        inlineType &&
        !inlineType.startsWith("text/") &&
        req.nextUrl.searchParams.get("v")
      ) {
        // 주소에 수정 시각이 있으면(previewUrl) 본 사진·영상·PDF를 한동안 다시 받지
        // 않는다(#50). 글은 고쳐 쓰는 파일이라 늘 새로 읽는다. 로그아웃하거나 다른
        // 사람으로 들어오면 쿠키가 달라져 다시 서버의 확인을 거친다.
        headers.set("Cache-Control", "private, max-age=3600");
        headers.set("Vary", "Cookie");
      }
      if (file.acceptRanges !== false) headers.set("Accept-Ranges", "bytes");
      const length = file.contentLength ?? file.size;
      if (length !== null) headers.set("Content-Length", String(length));
      if (file.status === 206 && file.contentRange) {
        headers.set("Content-Range", file.contentRange);
      }
      return new Response(file.stream, { status: file.status, headers });
    } catch (e) {
      return errorResponse(e);
    }
  });
}
