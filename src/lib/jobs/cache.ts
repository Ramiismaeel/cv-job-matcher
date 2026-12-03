import "server-only";
import type { Job, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { jobDedupeKey } from "./dedupe";
import type { JobSource, NormalizedJobDetails, NormalizedJobSummary } from "./types";

/** Job rows fetched within this window are reused instead of re-fetched (spec §4). */
export const JOB_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export function isFresh(date: Date | null | undefined, now = new Date()): boolean {
  return Boolean(date && now.getTime() - date.getTime() < JOB_CACHE_TTL_MS);
}

function summaryData(job: NormalizedJobSummary, now: Date) {
  return {
    title: job.title,
    company: job.company,
    street: job.street ?? null,
    postalCode: job.postalCode ?? null,
    city: job.city,
    lat: job.lat ?? null,
    lng: job.lng ?? null,
    publishedAt: job.publishedAt ?? null,
    dedupeKey: jobDedupeKey(job),
    fetchedAt: now,
    raw: job.raw as Prisma.InputJsonValue,
    ...(job.hasFullDetails
      ? {
          description: job.description ?? "",
          applyType: job.applyType ?? "PORTAL",
          applyUrl: job.applyUrl ?? null,
          applyEmail: job.applyEmail ?? null,
          detailsFetchedAt: now,
        }
      : {
          // Summary only: keep a known apply route (URL or email), details come later.
          ...(job.applyType
            ? {
                applyType: job.applyType,
                applyUrl: job.applyUrl ?? null,
                applyEmail: job.applyEmail ?? null,
              }
            : {}),
          detailsFetchedAt: null,
        }),
  };
}

/**
 * Store search results in the Job cache. Rows fetched in the last 24 h are
 * reused unchanged; new rows are inserted; stale rows are refreshed.
 * Returns the Job rows in input order.
 */
export async function upsertJobSummaries(
  jobs: readonly NormalizedJobSummary[],
  now = new Date(),
): Promise<Job[]> {
  if (jobs.length === 0) return [];
  const existing = await db.job.findMany({
    where: { OR: jobs.map((j) => ({ source: j.source, sourceId: j.sourceId })) },
  });
  const byKey = new Map(existing.map((row) => [`${row.source}:${row.sourceId}`, row]));

  const toCreate = jobs.filter((j) => !byKey.has(`${j.source}:${j.sourceId}`));
  if (toCreate.length > 0) {
    await db.job.createMany({
      data: toCreate.map((j) => ({
        source: j.source,
        sourceId: j.sourceId,
        ...summaryData(j, now),
      })),
      skipDuplicates: true,
    });
  }
  const stale = jobs.filter((j) => {
    const row = byKey.get(`${j.source}:${j.sourceId}`);
    return row && !isFresh(row.fetchedAt, now);
  });
  for (const job of stale) {
    await db.job.update({
      where: { source_sourceId: { source: job.source, sourceId: job.sourceId } },
      data: summaryData(job, now),
    });
  }

  const rows = await db.job.findMany({
    where: { OR: jobs.map((j) => ({ source: j.source, sourceId: j.sourceId })) },
  });
  const rowByKey = new Map(rows.map((row) => [`${row.source}:${row.sourceId}`, row]));
  return jobs
    .map((j) => rowByKey.get(`${j.source}:${j.sourceId}`))
    .filter((row): row is Job => row !== undefined);
}

/**
 * Job ads with several locations list them in a different order in search and
 * details responses. The search lists the location relevant to the query first,
 * so a row that already has coordinates keeps its location.
 */
function detailsData(details: NormalizedJobDetails, now: Date, keepLocation: boolean) {
  return {
    title: details.title,
    company: details.company,
    ...(keepLocation
      ? {}
      : {
          street: details.street ?? null,
          postalCode: details.postalCode ?? null,
          city: details.city,
          lat: details.lat ?? null,
          lng: details.lng ?? null,
        }),
    description: details.description,
    applyType: details.applyType,
    applyUrl: details.applyUrl ?? null,
    applyEmail: details.applyEmail ?? null,
    contactPerson: details.contactPerson ?? null,
    referenceNumber: details.referenceNumber ?? null,
    publishedAt: details.publishedAt ?? null,
    dedupeKey: jobDedupeKey(details),
    detailsFetchedAt: now,
  };
}

/** Make sure a Job row has full details (fetching them if missing or older than 24 h). */
export async function ensureJobDetails(
  job: Job,
  source: JobSource,
  now = new Date(),
): Promise<Job> {
  if (isFresh(job.detailsFetchedAt, now)) return job;
  const details = await source.getDetails(job.sourceId);
  const keepLocation = job.lat !== null && job.lng !== null;
  return db.job.update({ where: { id: job.id }, data: detailsData(details, now, keepLocation) });
}
