import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/env";
import { logger } from "@/lib/logger";
import { runCleanup } from "@/lib/retention/cleanup";
import { prismaRetentionStore, r2RetentionStorage } from "@/lib/retention/prisma-store";

export const maxDuration = 60;

/** Constant-time comparison of the bearer token with CRON_SECRET (hashes have equal length). */
function authorized(request: NextRequest): boolean {
  const header = request.headers.get("authorization") ?? "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${env.CRON_SECRET}`));
}

/**
 * Daily retention sweep (spec §11), called by Vercel Cron with
 * `Authorization: Bearer <CRON_SECRET>`. Excluded from the session proxy.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!authorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const report = await runCleanup(prismaRetentionStore, r2RetentionStorage, {
      now: new Date(),
      retentionDays: env.RETENTION_DAYS,
      onError: (candidateId, error) =>
        logger.error("cleanup_candidate_failed", { candidateId, error }),
    });
    logger.info("cleanup_done", { ...report });
    return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logger.error("cleanup_failed", { error });
    return NextResponse.json({ error: "cleanup failed" }, { status: 500 });
  }
}
