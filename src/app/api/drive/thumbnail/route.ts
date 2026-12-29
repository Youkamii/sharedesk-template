import { NextRequest, NextResponse } from "next/server";
import { errorResponse, runWithSession } from "@/lib/api";
import { getAdapter } from "@/lib/storage";

// 파일 아이콘 자리에 띄우는 작은 그림(#41). 원본을 내려받지 않고 저장소가 이미
// 만들어 둔 썸네일을 전달한다. 열람이지 내려받기가 아니라 내력에는 남기지 않는다.
const THUMBNAIL_TYPES = /^image\/(png|jpeg|gif|webp|avif|bmp)$/;

export async function GET(req: NextRequest) {
  return runWithSession(null, async () => {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id가 필요합니다" }, { status: 400 });
    }
    try {
      const thumbnail = await getAdapter().thumbnail(
        id,
        req.nextUrl.searchParams.get("size") === "large",
      );
      const type = thumbnail?.mimeType.split(";")[0].trim().toLowerCase();
      if (!thumbnail || !type || !THUMBNAIL_TYPES.test(type)) {
        await thumbnail?.stream.cancel().catch(() => undefined);
        // 막 올린 파일은 잠시 뒤 생긴다 — "없음"을 브라우저가 기억하면 안 된다.
        return new Response(null, {
          status: 404,
          headers: { "Cache-Control": "no-store" },
        });
      }
      return new Response(thumbnail.stream, {
        headers: {
          "Content-Type": type,
          "X-Content-Type-Options": "nosniff",
          // 주소에 수정 시각(v)이 들어 있어 내용이 바뀌면 주소도 바뀐다.
          "Cache-Control": "private, max-age=2592000, immutable",
          // 로그아웃하거나 다른 사람으로 들어오면 기억한 그림을 쓰지 않는다.
          Vary: "Cookie",
        },
      });
    } catch (e) {
      const response = errorResponse(e);
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
  });
}
