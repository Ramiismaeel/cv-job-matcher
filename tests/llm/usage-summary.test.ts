import { describe, expect, it } from "vitest";
import {
  budgetStatus,
  summarizeUsage,
  usagePeriodStarts,
  type UsageTotals,
} from "@/lib/llm/usage-summary";

describe("usagePeriodStarts", () => {
  it("uses local midnight in Berlin (winter, UTC+1)", () => {
    const starts = usagePeriodStarts(new Date("2026-12-17T02:24:00Z"), "Europe/Berlin");
    expect(starts.today.toISOString()).toBe("2026-12-16T23:00:00.000Z");
    expect(starts.month.toISOString()).toBe("2026-11-30T23:00:00.000Z");
  });

  it("uses local midnight in Berlin (summer, UTC+2)", () => {
    const starts = usagePeriodStarts(new Date("2026-07-10T12:00:00Z"), "Europe/Berlin");
    expect(starts.today.toISOString()).toBe("2026-07-09T22:00:00.000Z");
    expect(starts.month.toISOString()).toBe("2026-06-30T22:00:00.000Z");
  });

  it("counts a time shortly after local midnight to the new day and month", () => {
    // 2027-01-01 00:30 in Berlin is still 2026-12-31 in UTC.
    const starts = usagePeriodStarts(new Date("2026-12-31T23:30:00Z"), "Europe/Berlin");
    expect(starts.today.toISOString()).toBe("2026-12-31T23:00:00.000Z");
    expect(starts.month.toISOString()).toBe("2026-12-31T23:00:00.000Z");
  });

  it("handles a month that starts in a different DST period than today", () => {
    // 1 April is summer time, 1 March winter time.
    const starts = usagePeriodStarts(new Date("2026-03-30T10:00:00Z"), "Europe/Berlin");
    expect(starts.today.toISOString()).toBe("2026-03-29T22:00:00.000Z");
    expect(starts.month.toISOString()).toBe("2026-02-28T23:00:00.000Z");
  });

  it("works in UTC", () => {
    const starts = usagePeriodStarts(new Date("2026-05-15T08:00:00Z"), "UTC");
    expect(starts.today.toISOString()).toBe("2026-05-15T00:00:00.000Z");
    expect(starts.month.toISOString()).toBe("2026-05-01T00:00:00.000Z");
  });
});

describe("summarizeUsage", () => {
  it("queries today and the month from their period starts", async () => {
    const asked: string[] = [];
    const totals = (costUsd: number): UsageTotals => ({
      costUsd,
      inputTokens: 1000,
      outputTokens: 200,
      calls: 3,
    });
    const summary = await summarizeUsage(
      {
        async totalsSince(since) {
          asked.push(since.toISOString());
          return totals(since.getUTCDate() === 1 ? 1.5 : 0.25);
        },
      },
      new Date("2026-05-15T08:00:00Z"),
      "UTC",
    );
    expect(asked.sort()).toEqual(["2026-05-01T00:00:00.000Z", "2026-05-15T00:00:00.000Z"]);
    expect(summary.today.costUsd).toBe(0.25);
    expect(summary.month.costUsd).toBe(1.5);
  });
});

describe("budgetStatus", () => {
  it("is null without a budget", () => {
    expect(budgetStatus(3, undefined)).toBeNull();
  });

  it("returns what is left of the budget", () => {
    expect(budgetStatus(5, 20)).toEqual({
      budgetUsd: 20,
      remainingUsd: 15,
      usedShare: 0.25,
      exceeded: false,
    });
  });

  it("caps at zero remaining when the budget is exceeded", () => {
    expect(budgetStatus(25, 20)).toEqual({
      budgetUsd: 20,
      remainingUsd: 0,
      usedShare: 1,
      exceeded: true,
    });
  });
});
