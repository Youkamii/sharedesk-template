import { NextRequest, NextResponse } from "next/server";
import { getAdapter, resolveStorageDriver } from "@/lib/storage";
import {
  conflictError,
  ROOT_ID,
  StorageError,
  type UploadSession,
} from "@/lib/storage/types";
import { errorResponse, runWithUploadRights } from "@/lib/api";
import {
  finishUploadReservations,
  reserveUploads,
} from "@/lib/storage-quota";
import { UPLOAD_BATCH_SIZE } from "@/lib/upload-batch-size";

type SessionRequest = {
  parentId: string;
  name: string;
  mimeType: string;
  // 예약이 원본 값을 직접 검사한다.
  size: unknown;
};

function parseFile(value: unknown): SessionRequest | null {
  const body = value as Record<string, unknown> | null;
  if (!body || typeof body.name !== "string") return null;
  return {
    parentId: typeof body.parentId === "string" ? body.parentId : ROOT_ID,
    name: body.name,
    mimeType:
      typeof body.mimeType === "string" && body.mimeType
        ? body.mimeType
        : "application/octet-stream",
    size: body.size,
  };
}

// 단건({name, …})은 세션 하나를, 묶음({files: […]}, #42)은 같은 순서의
// {results: [세션 | {error, code}]}를 돌려준다. 묶음은 일부만 실패할 수 있다.
export async function POST(req: NextRequest) {
  return runWithUploadRights({ fresh: true }, async ({ session }) => {
    const body = await req.json().catch(() => null);
    const origin = req.headers.get("origin") ?? req.nextUrl.origin;
    const transport =
      resolveStorageDriver() === "drive" ? "direct" : "proxy";
    const batch = Array.isArray(body?.files);
    const parsed = (batch ? body.files : [body]).map(parseFile) as Array<
      SessionRequest | null
    >;
    if (
      parsed.length === 0 ||
      parsed.length > UPLOAD_BATCH_SIZE ||
      parsed.includes(null)
    ) {
      return NextResponse.json({ error: "잘못된 요청입니다" }, { status: 400 });
    }
    const files = parsed as SessionRequest[];

    try {
      // 예약과 세션 발급은 서로의 답이 필요 없어 함께 보낸다. 세션은 바이트를
      // 보내기 전에는 파일을 만들지 않으므로, 예약이 거부되면 버리면 그만이다.
      const reserving = reserveUploads({
        userId: session.userId,
        files,
        transport,
      });
      const seen = new Set<string>();
      const creating = Promise.allSettled(
        files.map(async (file): Promise<UploadSession> => {
          // 저장소는 아직 없는 파일을 모른다 — 묶음 안의 같은 이름은 여기서 막는다.
          const key = JSON.stringify([file.parentId, file.name.trim()]);
          if (seen.has(key)) throw conflictError();
          seen.add(key);
          return getAdapter().createUploadSession(
            file.parentId,
            file.name,
            file.mimeType,
            typeof file.size === "number" ? file.size : 0,
            origin,
          );
        }),
      );
      const [reservations, sessions] = await Promise.all([reserving, creating]);

      const unused = reservations.flatMap((reservation, index) =>
        reservation.ok &&
        reservation.id &&
        sessions[index].status === "rejected"
          ? [{ id: reservation.id }]
          : [],
      );
      if (unused.length) {
        await finishUploadReservations(unused, session.userId).catch(
          () => undefined,
        );
        // 이름이 겹쳐 버린 파일이 자리를 차지한 탓에 거부됐을 수 있다 — 비운 뒤 한 번 더 본다.
        const retry = reservations.flatMap((reservation, index) =>
          !reservation.ok && sessions[index].status === "fulfilled"
            ? [index]
            : [],
        );
        if (retry.length) {
          const again = await reserveUploads({
            userId: session.userId,
            files: retry.map((index) => files[index]),
            transport,
          });
          retry.forEach((index, position) => {
            reservations[index] = again[position];
          });
        }
      }

      const results = reservations.map((reservation, index) => {
        const created = sessions[index];
        if (!reservation.ok) return { failure: reservation.error as unknown };
        if (created.status === "rejected") {
          return { failure: created.reason as unknown };
        }
        return {
          session: {
            ...created.value,
            reservationId: reservation.id ?? undefined,
          },
        };
      });
      if (!batch) {
        const [result] = results;
        if ("failure" in result) throw result.failure;
        return NextResponse.json(result.session);
      }
      return NextResponse.json({
        results: results.map((result) => {
          if (!("failure" in result)) return result.session;
          if (result.failure instanceof StorageError) {
            return { error: result.failure.message, code: result.failure.code };
          }
          console.error("[api]", result.failure);
          return { error: "서버 오류가 발생했습니다" };
        }),
      });
    } catch (e) {
      return errorResponse(e);
    }
  });
}
