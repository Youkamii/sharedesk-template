import { NextRequest, NextResponse } from "next/server";
import { errorResponse, runWithUploadRights } from "@/lib/api";
import { changedSince, recordEntryUploadsAfter } from "@/lib/entry-audit";
import { getAdapter } from "@/lib/storage";
import { StorageError, type Entry } from "@/lib/storage/types";
import {
  finishUploadReservations,
  getUploadReservations,
  type UploadReservation,
} from "@/lib/storage-quota";
import { UPLOAD_BATCH_SIZE } from "@/lib/upload-batch-size";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type CompleteRequest = { reservationId: string; fileId: string };
type Checked = { entry: Entry; reservation: UploadReservation };

const missingReservation = () =>
  new StorageError("CONFLICT", "업로드 예약을 찾지 못했습니다");

function parseUpload(value: unknown): CompleteRequest | null {
  const body = value as { reservationId?: unknown; fileId?: unknown } | null;
  return typeof body?.reservationId === "string" &&
    typeof body.fileId === "string"
    ? { reservationId: body.reservationId, fileId: body.fileId }
    : null;
}

async function checkUpload(
  fileId: string,
  reservation: UploadReservation | undefined,
): Promise<Checked> {
  if (!reservation || reservation.transport !== "direct") {
    throw missingReservation();
  }
  const adapter = getAdapter();
  const [entry, inPlace] = await Promise.all([
    adapter.getEntry(fileId),
    adapter.isDirectChild(fileId, reservation.parentId),
  ]);
  if (entry.isFolder || entry.size === null) {
    throw new StorageError("CONFLICT", "업로드된 파일 정보가 일치하지 않습니다");
  }
  if (!inPlace) {
    throw new StorageError("CONFLICT", "업로드된 파일 위치가 일치하지 않습니다");
  }
  return { entry, reservation };
}

// 단건({reservationId, fileId})은 {ok: true}를, 묶음({uploads: […]}, #42)은 같은
// 순서의 {results: [{ok: true} | {error, status}]}를 돌려준다.
export async function POST(req: NextRequest) {
  return runWithUploadRights({ fresh: true }, async ({ session }) => {
    const body = await req.json().catch(() => null);
    const batch = Array.isArray(body?.uploads);
    const parsed = (batch ? body.uploads : [body]).map(parseUpload) as Array<
      CompleteRequest | null
    >;
    if (
      parsed.length === 0 ||
      parsed.length > UPLOAD_BATCH_SIZE ||
      parsed.includes(null)
    ) {
      return NextResponse.json({ error: "잘못된 요청입니다" }, { status: 400 });
    }
    const uploads = parsed as CompleteRequest[];
    try {
      const reservations = await getUploadReservations(
        uploads.map((upload) => upload.reservationId),
        session.userId,
      );
      const checks = await Promise.allSettled(
        uploads.map((upload) =>
          checkUpload(upload.fileId, reservations.get(upload.reservationId)),
        ),
      );
      const valid = checks.flatMap((check, index) =>
        check.status === "fulfilled" ? [{ ...check.value, index }] : [],
      );
      // 확인과 정산이 장부 쓰기 한 번에 일어난다 — 같은 예약을 두 요청이 함께
      // 마치려 하면 늦은 쪽은 예약을 찾지 못한다.
      const finished = valid.length
        ? await finishUploadReservations(
            valid.map(({ entry, reservation }) => ({
              id: reservation.id,
              entry,
            })),
            session.userId,
            { unclaimedOnly: true },
          )
        : [];
      const failures = new Map<number, unknown>();
      checks.forEach((check, index) => {
        if (check.status === "rejected") failures.set(index, check.reason);
      });
      const completed = valid.filter(({ index }, position) => {
        const result = finished[position];
        if (result === true) return true;
        failures.set(index, result === false ? missingReservation() : result);
        return false;
      });
      if (completed.length) {
        // 직행 업로드(drive)도 항목별 내력에 남긴다(proxy 업로드 라우트와 같은
        // 기록 — 속성 창 #14·최근 파일 #16 C-1). 단 fileId는 클라이언트가 보낸
        // 값이라 같은 폴더의 기존 파일을 가리킬 수 있다: 파일이 이 예약 뒤에
        // 생기거나 바뀐 게 아니면, 올린 사람 기록이 없을 때만 남긴다.
        recordEntryUploadsAfter(
          completed.map(({ entry, reservation }) => ({
            entry,
            onlyIfUnrecorded: !changedSince(
              entry.modifiedAt,
              reservation.createdAt,
            ),
          })),
          session,
        );
      }
      if (!batch) {
        if (failures.size) throw failures.get(0);
        return NextResponse.json({ ok: true });
      }
      return NextResponse.json({
        results: await Promise.all(
          uploads.map(async (_, index) => {
            if (!failures.has(index)) return { ok: true };
            const response = errorResponse(failures.get(index));
            return { ...(await response.json()), status: response.status };
          }),
        ),
      });
    } catch (error) {
      return errorResponse(error);
    }
  });
}
