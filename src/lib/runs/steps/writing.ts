import "server-only";
import { PIPELINE } from "@config/pipeline";
import { db } from "@/lib/db";
import { writeLetterForMatch } from "@/lib/letters/service";
import { logger } from "@/lib/logger";
import { format, t } from "@/i18n";
import type { StepHandler } from "../engine";
import type { StepDeps } from "./context";

/** WRITING: one Anschreiben per selected job (writer model, a few in parallel). */
export function writingStep(deps: StepDeps): StepHandler {
  return async (ctx) => {
    const attempts = (ctx.state.letterAttempts ??= {});
    const total = await db.match.count({ where: { runId: ctx.runId, selected: true } });

    while (ctx.timeLeft() > PIPELINE.minBudgetForLetterMs) {
      const pending = await db.match.findMany({
        where: { runId: ctx.runId, selected: true, letter: null },
        select: { id: true },
        orderBy: { position: "asc" },
      });
      // Jobs whose letter failed repeatedly stay without one; the review offers "Neu generieren".
      const todo = pending
        .filter((m) => (attempts[m.id] ?? 0) < PIPELINE.maxLetterAttempts)
        .slice(0, PIPELINE.letterParallelCalls);
      if (todo.length === 0) return { next: "REVIEW" };
      await ctx.ensureCostBudget();

      const results = await Promise.allSettled(
        todo.map((m) =>
          writeLetterForMatch({
            client: deps.client,
            model: deps.writerModel,
            runId: ctx.runId,
            matchId: m.id,
          }),
        ),
      );
      let firstError: unknown;
      results.forEach((result, i) => {
        if (result.status === "rejected") {
          const id = todo[i]!.id;
          attempts[id] = (attempts[id] ?? 0) + 1;
          firstError ??= result.reason;
          logger.warn("letter_failed", { runId: ctx.runId, matchId: id, error: result.reason });
        }
      });
      if (results.every((r) => r.status === "rejected")) throw firstError;

      const done = await db.letter.count({
        where: { match: { runId: ctx.runId, selected: true } },
      });
      ctx.report(total ? done / total : 1, format(t.run.detail.writing, { done, total }));
    }
    return {};
  };
}
