import { dedupeKey } from "@/lib/text";
import type { JobSourceId, NormalizedJobSummary } from "./types";

/** Lower = preferred when the same job appears in several sources (BA has the richest data). */
const SOURCE_PRIORITY: Record<JobSourceId, number> = {
  BA: 0,
  ADZUNA: 1,
  ARBEITNOW: 2,
  JOOBLE: 3,
};

export function jobDedupeKey(
  job: Pick<NormalizedJobSummary, "company" | "title" | "city">,
): string {
  return dedupeKey(job.company, job.title, job.city);
}

/**
 * Removes duplicates: same source + id, and across sources the same normalized
 * company + title + city. Keeps the first occurrence, except that a
 * higher-priority source replaces a cross-source duplicate. Order is stable.
 */
export function dedupeJobs(jobs: readonly NormalizedJobSummary[]): NormalizedJobSummary[] {
  const byId = new Set<string>();
  const byKey = new Map<string, number>();
  const out: NormalizedJobSummary[] = [];
  for (const job of jobs) {
    const id = `${job.source}:${job.sourceId}`;
    if (byId.has(id)) continue;
    byId.add(id);
    const key = jobDedupeKey(job);
    const existingIndex = byKey.get(key);
    if (existingIndex === undefined) {
      byKey.set(key, out.length);
      out.push(job);
      continue;
    }
    const existing = out[existingIndex];
    if (existing && SOURCE_PRIORITY[job.source] < SOURCE_PRIORITY[existing.source]) {
      out[existingIndex] = job;
    }
  }
  return out;
}
