import "server-only";
import { db } from "@/lib/db";
import type { UsageEvent } from "./structured";

/** Persist one Claude response's usage and add its cost to the run total (atomic increment). */
export function usageRecorder(target: { runId?: string; candidateId?: string }) {
  return async (event: UsageEvent): Promise<void> => {
    await db.$transaction([
      db.llmUsage.create({
        data: {
          runId: target.runId,
          candidateId: target.candidateId,
          purpose: event.purpose,
          model: event.model,
          inputTokens: event.inputTokens,
          outputTokens: event.outputTokens,
          cacheReadTokens: event.cacheReadTokens,
          cacheWriteTokens: event.cacheWriteTokens,
          costUsd: event.costUsd,
        },
      }),
      ...(target.runId
        ? [
            db.searchRun.update({
              where: { id: target.runId },
              data: { costUsd: { increment: event.costUsd } },
            }),
          ]
        : []),
    ]);
  };
}
