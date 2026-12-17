import "server-only";
import { db } from "@/lib/db";
import type { UsageSummaryStore } from "./usage-summary";

export const usageSummaryStore: UsageSummaryStore = {
  async totalsSince(since) {
    const result = await db.llmUsage.aggregate({
      where: { createdAt: { gte: since } },
      _sum: { costUsd: true, inputTokens: true, outputTokens: true },
      _count: { _all: true },
    });
    return {
      costUsd: Number(result._sum.costUsd ?? 0),
      inputTokens: result._sum.inputTokens ?? 0,
      outputTokens: result._sum.outputTokens ?? 0,
      calls: result._count._all,
    };
  },
};
