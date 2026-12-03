import "server-only";
import { PIPELINE } from "@config/pipeline";
import { jobSourceLimiter } from "@/lib/concurrency";
import { db } from "@/lib/db";
import { ensureJobDetails, JOB_CACHE_TTL_MS } from "@/lib/jobs/cache";
import { JobSourceError } from "@/lib/jobs/types";
import { logger } from "@/lib/logger";
import { format, t } from "@/i18n";
import type { StepHandler } from "../engine";
import type { StepDeps } from "./context";
import { distanceFor } from "./fetching";

const MIN_TIME_FOR_ROUND_MS = 8_000;
const MAX_ENRICH_ATTEMPTS = 2;

/** ENRICHING: full details for the shortlist, then haversine distance. */
export function enrichingStep(deps: StepDeps): StepHandler {
  return async (ctx) => {
    const { state } = ctx;
    const attempts = (state.enrichAttempts ??= {});
    const total = await db.match.count({ where: { runId: ctx.runId, shortlisted: true } });

    while (ctx.timeLeft() > MIN_TIME_FOR_ROUND_MS) {
      const staleBefore = new Date(deps.now().getTime() - JOB_CACHE_TTL_MS);
      const pending = await db.match.findMany({
        where: {
          runId: ctx.runId,
          shortlisted: true,
          job: { OR: [{ detailsFetchedAt: null }, { detailsFetchedAt: { lt: staleBefore } }] },
        },
        include: { job: true },
        orderBy: { prefilterScore: "desc" },
        take: PIPELINE.enrichBatch,
      });
      if (pending.length === 0) return { next: "SCORING" };

      const sources = new Map(deps.sources().map((s) => [s.id, s]));
      await Promise.all(
        pending.map(async (match) => {
          const source = sources.get(match.job.source);
          try {
            if (!source) throw new JobSourceError(match.job.source, "Source disabled");
            const job = await jobSourceLimiter(() =>
              ensureJobDetails(match.job, source, deps.now()),
            );
            // Distance from FETCHING (search location) stays; compute only if it is missing.
            if (match.distanceKm === null) {
              await db.match.update({
                where: { id: match.id },
                data: { distanceKm: distanceFor(state.origin, job) },
              });
            }
          } catch (error) {
            const count = (attempts[match.id] ?? 0) + 1;
            attempts[match.id] = count;
            const gone =
              error instanceof JobSourceError && (error.status === 404 || error.status === 410);
            logger.warn("job_details_failed", { runId: ctx.runId, matchId: match.id, error });
            // Removed ads (404/410), disabled sources and repeated failures leave the shortlist.
            if (gone || !source || count >= MAX_ENRICH_ATTEMPTS) {
              await db.match.update({ where: { id: match.id }, data: { shortlisted: false } });
            }
          }
        }),
      );
      const remaining = await db.match.count({
        where: {
          runId: ctx.runId,
          shortlisted: true,
          job: { OR: [{ detailsFetchedAt: null }, { detailsFetchedAt: { lt: staleBefore } }] },
        },
      });
      const done = Math.max(0, total - remaining);
      ctx.report(total ? done / total : 1, format(t.run.detail.enriching, { done, total }));
      if (remaining === 0) return { next: "SCORING" };
    }

    return {}; // budget used up: continue next tick
  };
}
