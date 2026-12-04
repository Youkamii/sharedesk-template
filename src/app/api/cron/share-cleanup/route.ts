import { listSpaces } from "@/lib/spaces";
import { NextRequest, NextResponse } from "next/server";
import { runWithAdmin } from "@/lib/api";
import { runWithSpace, toSpaceContext } from "@/lib/space-context";
import { cleanupExpiredShareLinks } from "@/lib/share-links";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function cleanup() {
  const result = await cleanupExpiredShareLinks(100, { sweepOrphans: true });
  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const scheduled =
    !!secret && req.headers.get("authorization") === `Bearer ${secret}`;
  if (scheduled) {
    return runWithSpace(null, async () => {
      const total = await cleanupExpiredShareLinks(100, { sweepOrphans: true });
      for (const space of await listSpaces()) {
        if (!space.folderId) continue;
        const result = await runWithSpace(toSpaceContext(space), () =>
          cleanupExpiredShareLinks(100, { sweepOrphans: true }));
        total.expired += result.expired;
        total.deleted += result.deleted;
        total.failed += result.failed;
      }
      return NextResponse.json(total, { headers: { "Cache-Control": "no-store" } });
    });
  }
  return runWithAdmin({ fresh: true }, () => cleanup());
}
