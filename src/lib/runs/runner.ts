import "server-only";
import { PIPELINE } from "@config/pipeline";
import { env } from "@/env";
import { enabledSources } from "@/lib/jobs/sources";
import { llmClientForRunner, type LlmClient } from "@/lib/llm/client";
import type { LlmFatalKind } from "@/lib/llm/types";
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
      client: llmClientForRunner(),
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
    classifyFatal: (error) => fatalLlmMessage(error),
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

const FATAL_MESSAGES: Record<LlmFatalKind, string> = {
  auth: t.run.errors.claudeAuth,
  model: t.run.errors.claudeModel,
  credit: t.run.errors.claudeCredit,
  request: t.run.errors.claudeRequest,
};

/** Message for an LLM error that a retry cannot fix (configuration or account problems). */
export function fatalLlmMessage(
  error: unknown,
  client: LlmClient = llmClientForRunner(),
): string | undefined {
  const kind = client.classifyError(error);
  return kind ? FATAL_MESSAGES[kind] : undefined;
}
