import { apiPath } from "@/lib/client/api-path";
import { createSerialQueue, type SerialQueue } from "@/lib/serial-queue";
import type { UploadSession } from "@/lib/storage/types";
import { UPLOAD_BATCH_SIZE } from "@/lib/upload-batch-size";

// 여러 파일 올리기(#42)의 순서 계산. 준비(예약·세션 발급)는 묶음으로 한 번에 하나씩,
// 전송은 동시에 몇 개씩 돌린다. 준비가 전송보다 앞서가므로 파일 사이에 빈 시간이 없다.
// 화면 상태와 네트워크는 부르는 쪽이 넘긴 함수가 맡는다.

export const UPLOAD_CONCURRENCY = 3;

// 준비해 둔 파일은 데스크 용량을 미리 차지하고, 보내기 전에 탭을 닫으면 하루 동안
// 묶인다. 큰 파일은 조금씩만 앞서 준비해 그 양을 이만큼으로 묶는다.
export const PREPARE_AHEAD_BYTES = 256 * 1024 * 1024;

export type UploadTarget = { id: string; file: File; parentId: string };

export type UploadOutcome<T extends UploadTarget> =
  | { target: T; ok: true }
  | { target: T; ok: false; error: unknown };

type UploadHandlers<T extends UploadTarget> = {
  // targets와 같은 순서의 세션 또는 그 파일만의 오류.
  prepare: (targets: T[]) => Promise<Array<UploadSession | Error>>;
  // 바이트를 다 보냈으면 onTransferred로 자리를 비운다. 완료 처리는 뒤에서 이어진다.
  send: (
    target: T,
    session: UploadSession,
    onTransferred: () => void,
  ) => Promise<unknown>;
};

type Job = {
  target: UploadTarget;
  handlers: UploadHandlers<UploadTarget>;
  settle: (outcome: UploadOutcome<UploadTarget>) => void;
};

export type UploadQueue = {
  add<T extends UploadTarget>(
    targets: T[],
    handlers: UploadHandlers<T>,
  ): Promise<Array<UploadOutcome<T>>>;
};

/** lock: 예약과 완료 알림이 서버의 같은 장부를 고치므로 한 번에 하나만 보내는 줄. */
export function createUploadQueue(
  lock: SerialQueue = createSerialQueue(),
  concurrency = UPLOAD_CONCURRENCY,
  batchSize = UPLOAD_BATCH_SIZE,
): UploadQueue {
  const waiting: Job[] = [];
  const ready: Array<{ job: Job; session: UploadSession }> = [];
  let preparing = false;
  let sending = 0;

  async function prepareNext() {
    // 넘겨받은 함수가 같은 것끼리만 묶는다 — 나중에 추가된 묶음은 제 함수로 준비한다.
    const { handlers } = waiting[0];
    let count = 0;
    let bytes = 0;
    while (count < batchSize && waiting[count]?.handlers === handlers) {
      bytes += waiting[count].target.file.size;
      if (count > 0 && bytes > PREPARE_AHEAD_BYTES) break;
      count += 1;
    }
    const jobs = waiting.splice(0, count);
    preparing = true;
    try {
      const sessions = await lock(() =>
        handlers.prepare(jobs.map((job) => job.target)),
      );
      jobs.forEach((job, index) => {
        const session = sessions[index];
        if (session && !(session instanceof Error)) {
          ready.push({ job, session });
        } else {
          job.settle({
            target: job.target,
            ok: false,
            error: session ?? new Error("업로드에 실패했습니다"),
          });
        }
      });
    } catch (error) {
      for (const job of jobs) {
        job.settle({ target: job.target, ok: false, error });
      }
    } finally {
      preparing = false;
      pump();
    }
  }

  function start({ job, session }: { job: Job; session: UploadSession }) {
    sending += 1;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      sending -= 1;
      pump();
    };
    job.handlers
      .send(job.target, session, release)
      .then(
        () => job.settle({ target: job.target, ok: true }),
        (error: unknown) =>
          job.settle({ target: job.target, ok: false, error }),
      )
      .finally(release);
  }

  function pump() {
    while (sending < concurrency && ready.length > 0) start(ready.shift()!);
    const readyBytes = ready.reduce(
      (sum, { job }) => sum + job.target.file.size,
      0,
    );
    if (
      !preparing &&
      waiting.length > 0 &&
      ready.length < concurrency &&
      readyBytes < PREPARE_AHEAD_BYTES
    ) {
      void prepareNext();
    }
  }

  return {
    add<T extends UploadTarget>(targets: T[], handlers: UploadHandlers<T>) {
      const outcomes = targets.map(
        (target) =>
          new Promise<UploadOutcome<T>>((resolve) => {
            waiting.push({
              target,
              handlers: handlers as unknown as UploadHandlers<UploadTarget>,
              settle: resolve as Job["settle"],
            });
          }),
      );
      pump();
      return Promise.all(outcomes);
    },
  };
}

/** 묶음 세션 요청. post는 화면마다 다른 인증·번역 규칙을 가진 JSON 요청 함수다. */
export async function requestUploadSessions(
  post: (path: string, body: unknown) => Promise<unknown>,
  targets: UploadTarget[],
): Promise<Array<UploadSession | Error>> {
  const { results } = (await post("/api/drive/upload-session", {
    files: targets.map(({ file, parentId }) => ({
      parentId,
      name: file.name,
      mimeType: file.type || "application/octet-stream",
      size: file.size,
    })),
  })) as { results: Array<UploadSession | { error: string }> };
  return results.map((result) =>
    "error" in result ? new Error(result.error) : result,
  );
}

export function proxyUploadPath(
  parentId: string,
  name: string,
  reservationId?: string,
): string {
  const query = new URLSearchParams({ parentId, name });
  if (reservationId) query.set("reservationId", reservationId);
  return apiPath(`/api/drive/upload?${query}`);
}

// ── 업로드 목록 창의 상태 ─────────────────────────────────────────────

export type UploadItemStatus =
  | "queued"
  | "uploading"
  | "finishing"
  | "done"
  | "failed";

export type UploadItem = UploadTarget & {
  status: UploadItemStatus;
  // 한국어 원문 — 화면에서 t()로 번역한다.
  error: string | null;
};

export function uploadIsActive(item: UploadItem): boolean {
  return item.status !== "done" && item.status !== "failed";
}

export function uploadSummary(
  items: readonly UploadItem[],
  sentBytes: (id: string) => number,
) {
  let done = 0;
  let failed = 0;
  let totalBytes = 0;
  let sent = 0;
  for (const item of items) {
    if (item.status === "failed") {
      failed += 1;
      continue;
    }
    if (item.status === "done") done += 1;
    totalBytes += item.file.size;
    sent +=
      item.status === "done" || item.status === "finishing"
        ? item.file.size
        : Math.min(item.file.size, sentBytes(item.id));
  }
  return {
    total: items.length,
    done,
    failed,
    active: items.length - done - failed,
    // 빈 파일만 있으면 끝난 개수로 센다.
    percent: Math.floor(
      totalBytes > 0
        ? (sent / totalBytes) * 100
        : (done / Math.max(1, items.length - failed)) * 100,
    ),
  };
}

const STATUS_ORDER: Record<UploadItemStatus, number> = {
  uploading: 0,
  finishing: 0,
  failed: 1,
  queued: 2,
  done: 3,
};

/** 화면에 그릴 줄. 많으면 지금 움직이는 것과 실패한 것부터 보인다. */
export function visibleUploads(items: readonly UploadItem[], limit = 50) {
  if (items.length <= limit) return { shown: items, hidden: 0 };
  return {
    shown: [...items]
      .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status])
      .slice(0, limit),
    hidden: items.length - limit,
  };
}
