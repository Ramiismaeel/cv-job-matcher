/**
 * AI usage totals for the header: today and the current calendar month, in the app's time
 * zone. Reads the `LlmUsage` rows written by `usage.ts`; the store is injected for tests.
 */

export interface UsageTotals {
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  calls: number;
}

export interface UsageSummary {
  today: UsageTotals;
  month: UsageTotals;
}

export interface UsageSummaryStore {
  /** Sums of all usage rows created at or after `since`. */
  totalsSince(since: Date): Promise<UsageTotals>;
}

/** Offset of `timeZone` from UTC at `instant`, in milliseconds. */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Local calendar date (year, month 1–12, day) of `instant` in `timeZone`. */
function localDate(instant: Date, timeZone: string): { year: number; month: number; day: number } {
  const local = new Date(instant.getTime() + zoneOffsetMs(instant, timeZone));
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
  };
}

/** The instant of local midnight on the given date in `timeZone`. */
function localMidnight(year: number, month: number, day: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, day);
  // Two passes settle the offset when midnight lies next to a DST change.
  let instant = guess - zoneOffsetMs(new Date(guess), timeZone);
  instant = guess - zoneOffsetMs(new Date(instant), timeZone);
  return new Date(instant);
}

/** Start of the local day and of the local calendar month that contain `now`. */
export function usagePeriodStarts(now: Date, timeZone: string): { today: Date; month: Date } {
  const { year, month, day } = localDate(now, timeZone);
  return {
    today: localMidnight(year, month, day, timeZone),
    month: localMidnight(year, month, 1, timeZone),
  };
}

export interface BudgetStatus {
  budgetUsd: number;
  remainingUsd: number;
  /** Share of the budget used, 0–1 (capped at 1). */
  usedShare: number;
  exceeded: boolean;
}

/** Remaining monthly budget; null when no budget is configured. */
export function budgetStatus(spentUsd: number, budgetUsd: number | undefined): BudgetStatus | null {
  if (budgetUsd === undefined || budgetUsd <= 0) return null;
  return {
    budgetUsd,
    remainingUsd: Math.max(0, budgetUsd - spentUsd),
    usedShare: Math.min(1, spentUsd / budgetUsd),
    exceeded: spentUsd > budgetUsd,
  };
}

export async function summarizeUsage(
  store: UsageSummaryStore,
  now: Date,
  timeZone: string,
): Promise<UsageSummary> {
  const starts = usagePeriodStarts(now, timeZone);
  const [today, month] = await Promise.all([
    store.totalsSince(starts.today),
    store.totalsSince(starts.month),
  ]);
  return { today, month };
}
