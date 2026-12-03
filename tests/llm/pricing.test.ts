import { describe, expect, it } from "vitest";
import { computeCostUsd, PRICING } from "@/lib/llm/pricing";

const usage = (input: number, output: number, cacheRead = 0, cacheWrite = 0) => ({
  inputTokens: input,
  outputTokens: output,
  cacheReadTokens: cacheRead,
  cacheWriteTokens: cacheWrite,
});

describe("computeCostUsd", () => {
  it("prices Haiku 5.5 on the short-prompt card", () => {
    // 1M in × $0.10 + 1M out × $0.50 = $0.60, but tier switches above 100K prompt tokens,
    // so use 100K: 100K × 0.10/M + 100K × 0.50/M = 0.01 + 0.05
    expect(computeCostUsd("claude-haiku-5-5", usage(100_000, 100_000))).toBeCloseTo(0.06, 6);
  });

  it("switches Haiku 5.5 to the long-prompt card above 100K prompt tokens", () => {
    expect(computeCostUsd("claude-haiku-5-5", usage(100_001, 0))).toBeCloseTo(0.0500005, 6);
    // cache reads count towards prompt length
    expect(computeCostUsd("claude-haiku-5-5", usage(50_000, 0, 60_000))).toBeCloseTo(
      (50_000 * 0.5 + 60_000 * 0.05) / 1e6,
      6,
    );
  });

  it("includes cache read and write tokens", () => {
    const cost = computeCostUsd("claude-sonnet-5-5", usage(1000, 500, 4000, 2000));
    expect(cost).toBeCloseTo((1000 * 2 + 500 * 10 + 4000 * 0.1 + 2000 * 2.5) / 1e6, 6);
  });

  it("prices unknown models conservatively (never cheaper than any known model)", () => {
    const u = usage(10_000, 10_000);
    const unknown = computeCostUsd("claude-future-9", u);
    for (const model of Object.keys(PRICING)) {
      expect(unknown).toBeGreaterThanOrEqual(computeCostUsd(model, u));
    }
  });
});
