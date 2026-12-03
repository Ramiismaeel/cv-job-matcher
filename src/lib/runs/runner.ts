import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { PIPELINE } from "@config/pipeline";
import { env } from "@/env";
import { enabledSources } from "@/lib/jobs/sources";
import { anthropicForRunner } from "@/lib/llm/client";
import { deleteObjects, putObject } from "@/lib/r2";
import { logger } from "@/lib/logger";
import { format, t } from "@/i18n";
import { createEngine, FatalRunError, type JobRunner } from "./engine";
import { createSteps } from "./steps";
import { prismaRunStore } from "./store";

let runner: JobRunner | undefined;

/** The app's JobRunner: tick-driven, on Postgres. Swap here for a queue-based runner. */
export function getRunner(): JobRunner {
  runner ??= createEngine({
    store: prismaRunStore,
    steps: createSteps({
      client: anthropicForRunner(),
      fastModel: env.CLAUDE_MODEL_FAST,
      writerModel: env.CLAUDE_MODEL_WRITER,
      sources: enabledSources,
      storage: {
        put: (key, body, contentType) => putObject({ key, body, contentType }),
        remove: (keys) => deleteObjects(keys),
      },
      timeZone: env.APP_TIMEZONE,
      now: () => new Date(),
    }),
    budgetMs: PIPELINE.tickBudgetMs,
    lockMs: PIPELINE.lockMs,
    maxCostUsd: env.MAX_COST_PER_RUN_USD,
    maxConsecutiveErrors: PIPELINE.maxConsecutiveErrors,
    retryDelaysMs: PIPELINE.retryDelaysMs,
    classifyFatal: classifyClaudeError,
    fallbackOnFailure: { PACKAGING: { status: "REVIEW", message: t.package.errors.failed } },
    messages: {
      costLimit: (limit) => format(t.run.errors.costLimit, { limit: limit.toFixed(2) }),
      retrying: (attempt, max) => format(t.run.errors.retrying, { attempt, max }),
      failed: t.run.errors.failed,
    },
    onError: (runId, status, error) =>
      logger[error instanceof FatalRunError ? "warn" : "error"]("run_step_failed", {
        runId,
        status,
        error,
      }),
  });
  return runner;
}

/** Claude errors that a retry cannot fix: configuration or account problems. */
export function classifyClaudeError(error: unknown): string | undefined {
  if (error instanceof Anthropic.AuthenticationError) return t.run.errors.claudeAuth;
  if (error instanceof Anthropic.PermissionDeniedError) return t.run.errors.claudeAuth;
  if (error instanceof Anthropic.NotFoundError) return t.run.errors.claudeModel;
  if (error instanceof Anthropic.BadRequestError) {
    return /credit balance/i.test(error.message)
      ? t.run.errors.claudeCredit
      : t.run.errors.claudeRequest;
  }
  return undefined;
}
