import type { MatchRow } from "./queries";

type ApplyRoute = Pick<MatchRow["job"], "applyType" | "applyEmail">;

/** A job the candidate can apply to by writing to an address, without a portal or form. */
export function appliesByEmail(job: ApplyRoute): boolean {
  return job.applyType === "EMAIL" && Boolean(job.applyEmail);
}

/**
 * Splits rows into direct e-mail applications and the rest (portal, external link),
 * keeping the given order inside each group.
 */
export function groupByApplyRoute<T extends { job: ApplyRoute }>(
  rows: readonly T[],
): { email: T[]; other: T[] } {
  const email: T[] = [];
  const other: T[] = [];
  for (const row of rows) (appliesByEmail(row.job) ? email : other).push(row);
  return { email, other };
}
