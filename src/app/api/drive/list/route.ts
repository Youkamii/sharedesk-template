import { NextRequest, NextResponse } from "next/server";
import { ROOT_ID } from "@/lib/storage/types";
import { errorResponse, runWithSession } from "@/lib/api";
import {
  getFolderEntries,
  getFolderListingWithLayout,
} from "@/lib/desktop-layout";
import { listEntryAudits } from "@/lib/entry-audit";
import { uploadersOf } from "@/lib/entry-uploaders";

export async function GET(req: NextRequest) {
  return runWithSession(null, async ({ session }) => {
    const folderId = req.nextUrl.searchParams.get("folderId") ?? ROOT_ID;
    try {
      // layout=0: 항목만 준다(#16 C-2 폴더 아이콘의 NEW 배지 세기용 — 배치를 읽거나 쓰지 않는다).
      if (req.nextUrl.searchParams.get("layout") === "0") {
        return NextResponse.json({ entries: await getFolderEntries(folderId) });
      }
      // uploaders=1: 올린 사람도 준다(#57 자세히 보기). 접속 키 손님은 누가 올렸는지 볼 수 없고,
      // 기록을 못 읽어도 목록은 준다.
      const withUploaders =
        req.nextUrl.searchParams.get("uploaders") === "1" && !session.isGuest;
      const [listing, audits] = await Promise.all([
        getFolderListingWithLayout(folderId),
        withUploaders ? listEntryAudits().catch(() => null) : null,
      ]);
      return NextResponse.json(
        audits
          ? { ...listing, uploaders: await uploadersOf(listing.entries, audits) }
          : listing,
      );
    } catch (e) {
      return errorResponse(e);
    }
  });
}
