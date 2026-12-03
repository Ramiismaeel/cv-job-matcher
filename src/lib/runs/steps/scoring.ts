import "server-only";
import { PIPELINE } from "@config/pipeline";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { usageRecorder } from "@/lib/llm/usage";
import { scoreJobBatch, type JobScore, type ScoringJobInput } from "@/lib/matching/score-llm";
import { logger } from "@/lib/logger";
import { format, t } from "@/i18n";
import type { StepHandler } from "../engine";
import { loadRunInput, type StepDeps } from "./context";

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function scoreData(score: JobScore, now: Date): Prisma.MatchUpdateInput {
  return {
    score: score.score,
    subScores: score.subScores,
    reasons: score.reasons,
    mustHaveSkillsFound: score.mustHaveSkillsFound,
    missingSkills: score.missingSkills,
    hardBlockers: score.hardBlockers,
    germanLevelRequired: score.germanLevelRequired,
    scoredAt: now,
  };
}

/** SCORING: Claude judges the shortlist in batches; the final score is computed in code. */
export function scoringStep(deps: StepDeps): StepHandler {
  return async (ctx) => {
    const { state } = ctx;
    const attempts = (state.scoreAttempts ??= {});
    const input = await loadRunInput(ctx.runId);
    const onUsage = usageRecorder({ runId: ctx.runId });
    const total = await db.match.count({ where: { runId: ctx.runId, shortlisted: true } });

    while (ctx.timeLeft() > PIPELINE.minBudgetForLlmMs) {
      const pending = await db.match.findMany({
        where: { runId: ctx.runId, shortlisted: true, scoredAt: null },
        include: { job: true },
        orderBy: [{ prefilterScore: "desc" }, { id: "asc" }],
        take: PIPELINE.scoreBatchSize * PIPELINE.scoreParallelCalls,
      });
      if (pending.length === 0) return { next: "SELECTING" };
      await ctx.ensureCostBudget();

      const batches = chunk(
        pending.map((m): ScoringJobInput => ({
          matchId: m.id,
          title: m.job.title,
          company: m.job.company,
          city: m.job.city,
          distanceKm: m.distanceKm,
          description: m.job.description,
        })),
        PIPELINE.scoreBatchSize,
      );
      const results = await Promise.allSettled(
        batches.map((jobs) =>
          scoreJobBatch({
            client: deps.client,
            model: deps.fastModel,
            profile: input.profile,
            desiredJob: input.params.desiredJob,
            jobs,
            maxDescriptionChars: PIPELINE.scoreDescriptionChars,
            onUsage,
          }),
        ),
      );

      const now = deps.now();
      const failed: string[] = [];
      let firstError: unknown;
      const writes: Prisma.PrismaPromise<unknown>[] = [];
      results.forEach((result, i) => {
        if (result.status === "fulfilled") {
          for (const score of result.value.scores) {
            writes.push(
              db.match.update({ where: { id: score.matchId }, data: scoreData(score, now) }),
            );
          }
          failed.push(...result.value.missing);
        } else {
          firstError ??= result.reason;
          logger.warn("scoring_batch_failed", { runId: ctx.runId, error: result.reason });
          failed.push(...(batches[i] ?? []).map((j) => j.matchId));
        }
      });
      for (const matchId of failed) {
        const count = (attempts[matchId] ?? 0) + 1;
        attempts[matchId] = count;
        if (count >= PIPELINE.maxScoreAttempts) {
          // Give up on this job: scored, but without a score (never selected).
          writes.push(
            db.match.update({
              where: { id: matchId },
              data: { score: null, reasons: t.run.scoreFailed, scoredAt: now },
            }),
          );
        }
      }
      if (writes.length > 0) await db.$transaction(writes);
      if (results.every((r) => r.status === "rejected")) throw firstError;

      const remaining = await db.match.count({
        where: { runId: ctx.runId, shortlisted: true, scoredAt: null },
      });
      const done = total - remaining;
      ctx.report(total ? done / total : 1, format(t.run.detail.scoring, { done, total }));
    }
    return {};
  };
}
