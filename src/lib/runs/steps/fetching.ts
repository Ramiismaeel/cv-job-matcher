import "server-only";
import { PIPELINE } from "@config/pipeline";
import { jobSourceLimiter } from "@/lib/concurrency";
import { db } from "@/lib/db";
import { upsertJobSummaries } from "@/lib/jobs/cache";
import { dedupeJobs, jobDedupeKey } from "@/lib/jobs/dedupe";
import { haversineKm } from "@/lib/jobs/geo";
import type { GeoPoint, NormalizedJobSummary } from "@/lib/jobs/types";
import { logger } from "@/lib/logger";
import { format, t } from "@/i18n";
import { FatalRunError, type StepHandler } from "../engine";
import { loadRunInput, type StepDeps } from "./context";

/** Keep a little time for the DB writes after the last page. */
const MIN_TIME_FOR_PAGE_MS = 6_000;

export function distanceFor(
  origin: GeoPoint | undefined,
  job: { lat?: number | null; lng?: number | null; distanceKm?: number | null },
): number | null {
  if (origin && job.lat != null && job.lng != null) {
    return haversineKm(origin, { lat: job.lat, lng: job.lng });
  }
  return job.distanceKm ?? null;
}

/**
 * Pure cursor arithmetic: after a page, move to the next page, source or query.
 * Returns null when every query × source is exhausted.
 */
export function advanceCursor(
  cursor: { queryIndex: number; sourceIndex: number; page: number },
  hasMore: boolean,
  sourceCount: number,
  queryCount: number,
  maxPages: number,
): { queryIndex: number; sourceIndex: number; page: number } | null {
  if (hasMore && cursor.page < maxPages) return { ...cursor, page: cursor.page + 1 };
  if (cursor.sourceIndex + 1 < sourceCount) {
    return { queryIndex: cursor.queryIndex, sourceIndex: cursor.sourceIndex + 1, page: 1 };
  }
  if (cursor.queryIndex + 1 < queryCount) {
    return { queryIndex: cursor.queryIndex + 1, sourceIndex: 0, page: 1 };
  }
  return null;
}

/**
 * Each query may contribute at most its share of the job budget, so the first
 * (often broad) query cannot fill all slots and starve the others.
 */
export function perQueryQuota(maxJobs: number, queryCount: number): number {
  return Math.ceil(maxJobs / Math.max(1, queryCount));
}

/** Move to the first source, first page of the next query (null when none is left). */
function nextQuery(
  cursor: { queryIndex: number },
  queryCount: number,
): { queryIndex: number; sourceIndex: number; page: number } | null {
  return cursor.queryIndex + 1 < queryCount
    ? { queryIndex: cursor.queryIndex + 1, sourceIndex: 0, page: 1 }
    : null;
}

/** FETCHING: every query × enabled source, paged, until ~150 unique jobs. */
export function fetchingStep(deps: StepDeps): StepHandler {
  return async (ctx) => {
    const { state } = ctx;
    const input = await loadRunInput(ctx.runId);
    const queries = state.queries ?? [input.params.desiredJob];
    const sources = deps.sources();
    if (sources.length === 0) throw new FatalRunError(t.run.errors.noSources);
    const seen = new Set(state.seenKeys ?? []);
    const quota = perQueryQuota(PIPELINE.maxUniqueJobs, queries.length);
    const counts = queries.map((_, i) => state.queryCounts?.[i] ?? 0);
    let cursor = state.fetch ?? { queryIndex: 0, sourceIndex: 0, page: 1 };
    let exhausted = false;

    while (seen.size < PIPELINE.maxUniqueJobs && ctx.timeLeft() > MIN_TIME_FOR_PAGE_MS) {
      const query = queries[cursor.queryIndex];
      const source = sources[cursor.sourceIndex];
      if (!query || !source) {
        exhausted = true;
        break;
      }
      if ((counts[cursor.queryIndex] ?? 0) >= quota) {
        const next = nextQuery(cursor, queries.length);
        if (!next) {
          exhausted = true;
          break;
        }
        cursor = next;
        state.fetch = cursor;
        continue;
      }

      let jobs: NormalizedJobSummary[] = [];
      let hasMore = false;
      try {
        const page = await jobSourceLimiter(() =>
          source.search({
            query,
            city: input.params.searchCity,
            radiusKm: input.params.radiusKm,
            page: cursor.page,
          }),
        );
        if (!state.origin && page.origin) state.origin = page.origin;
        jobs = page.jobs;
        hasMore = page.hasMore;
      } catch (error) {
        // One failing query/source must not stop the run: skip it.
        state.sourceErrors = (state.sourceErrors ?? 0) + 1;
        logger.warn("job_source_search_failed", { runId: ctx.runId, source: source.id, error });
      }

      const fresh = dedupeJobs(jobs).filter((job) => !seen.has(jobDedupeKey(job)));
      const room = Math.min(
        PIPELINE.maxUniqueJobs - seen.size,
        quota - (counts[cursor.queryIndex] ?? 0),
      );
      const accepted = fresh.slice(0, Math.max(0, room));
      if (accepted.length > 0) {
        const rows = await upsertJobSummaries(accepted, deps.now());
        const distanceById = new Map(
          accepted.map((job) => [`${job.source}:${job.sourceId}`, distanceFor(state.origin, job)]),
        );
        await db.match.createMany({
          data: rows.map((row) => ({
            runId: ctx.runId,
            jobId: row.id,
            distanceKm: distanceById.get(`${row.source}:${row.sourceId}`) ?? null,
          })),
          skipDuplicates: true,
        });
        for (const job of accepted) seen.add(jobDedupeKey(job));
        counts[cursor.queryIndex] = (counts[cursor.queryIndex] ?? 0) + accepted.length;
      }
      state.seenKeys = [...seen];
      state.queryCounts = counts;

      const next = advanceCursor(
        cursor,
        hasMore,
        sources.length,
        queries.length,
        PIPELINE.maxPagesPerQuery,
      );
      ctx.report(
        (cursor.queryIndex + 1) / queries.length,
        format(t.run.detail.fetching, { query, count: seen.size }),
      );
      if (!next) {
        exhausted = true;
        break;
      }
      cursor = next;
      state.fetch = cursor;
    }

    if (!exhausted && seen.size < PIPELINE.maxUniqueJobs) return {}; // budget used up: next tick

    if (seen.size === 0 && (state.sourceErrors ?? 0) > 0) {
      throw new FatalRunError(t.run.errors.sourcesDown);
    }
    return { next: "PREFILTERING", detail: format(t.run.detail.fetched, { count: seen.size }) };
  };
}
