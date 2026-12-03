import type { RunStatus } from "@/generated/prisma/enums";
import { isActive, progressFor } from "./progress";
import type { RunState } from "./state";

/**
 * Tick engine of the resumable step runner (spec §6). Storage, steps and time
 * are injected, so the state machine is tested without a database and the
 * runner can later move to a queue (Inngest, Trigger.dev, Vercel Workflow)
 * without touching step logic: a queue worker would call `tick` in a loop.
 */

export interface RunRecord {
  id: string;
  status: RunStatus;
  state: RunState;
  costUsd: number;
}

export interface RunPatch {
  status?: RunStatus;
  progress?: number;
  stepDetail?: string;
  state?: RunState;
  error?: string | null;
  finishedAt?: Date | null;
}

export interface RunStore {
  /** Atomically take the lock if it is free or expired. False if another tick holds it. */
  acquireLock(id: string, now: Date, until: Date): Promise<boolean>;
  releaseLock(id: string): Promise<void>;
  load(id: string): Promise<RunRecord | null>;
  /**
   * Write only if the run is still in `expectedStatus` (an operator may have
   * cancelled it meanwhile). Returns false if nothing was written.
   */
  save(id: string, expectedStatus: RunStatus, patch: RunPatch): Promise<boolean>;
  costOf(id: string): Promise<number>;
}

export interface StepContext {
  runId: string;
  state: RunState;
  /** Milliseconds left in this tick's budget. */
  timeLeft(): number;
  /** Throws CostLimitError when the run has spent its budget. Call before LLM work. */
  ensureCostBudget(): Promise<void>;
  /** Report intermediate progress inside a long step (persisted at the end of the step). */
  report(fraction: number, detail: string): void;
}

export interface StepResult {
  /** Next status. Omit to stay in this step (work continues next tick). */
  next?: RunStatus;
  fraction?: number;
  detail?: string;
}

export type StepHandler = (ctx: StepContext) => Promise<StepResult>;
export type StepHandlers = Partial<Record<RunStatus, StepHandler>>;

/** Stops the run immediately, with a German message for the operator. */
export class FatalRunError extends Error {
  constructor(readonly userMessage: string) {
    super(userMessage);
    this.name = "FatalRunError";
  }
}

export class CostLimitError extends FatalRunError {
  constructor(userMessage: string) {
    super(userMessage);
    this.name = "CostLimitError";
  }
}

export interface EngineMessages {
  costLimit: (limitUsd: number) => string;
  retrying: (attempt: number, max: number) => string;
  failed: string;
}

export interface EngineConfig {
  store: RunStore;
  steps: StepHandlers;
  budgetMs: number;
  lockMs: number;
  maxCostUsd: number;
  maxConsecutiveErrors: number;
  /** Wait before retrying after the n-th consecutive error (last value repeats). */
  retryDelaysMs?: readonly number[];
  /** Errors that retrying cannot fix (bad API key, …) → German message; else undefined. */
  classifyFatal?: (error: unknown) => string | undefined;
  /**
   * Steps whose failure should not end the run: on a fatal error or exhausted retries the run
   * moves to `status` and shows `message` (e.g. PACKAGING → REVIEW, so the reviewed letters stay
   * usable when the upload fails).
   */
  fallbackOnFailure?: Partial<Record<RunStatus, { status: RunStatus; message: string }>>;
  messages: EngineMessages;
  now?: () => number;
  onError?: (runId: string, status: RunStatus, error: unknown) => void;
}

export type TickOutcome =
  { kind: "locked" } | { kind: "not_found" } | { kind: "ok"; status: RunStatus; worked: boolean };

export interface JobRunner {
  tick(runId: string): Promise<TickOutcome>;
}

export function createEngine(config: EngineConfig): JobRunner {
  const now = config.now ?? Date.now;

  return {
    async tick(runId) {
      const started = now();
      const acquired = await config.store.acquireLock(
        runId,
        new Date(started),
        new Date(started + config.lockMs),
      );
      if (!acquired) {
        return (await config.store.load(runId)) ? { kind: "locked" } : { kind: "not_found" };
      }

      try {
        const run = await config.store.load(runId);
        if (!run) return { kind: "not_found" };
        let status = run.status;
        const state: RunState = run.state;
        let worked = false;
        // worked = false: nothing to do yet (waiting out a retry delay).
        if (state.retryAt !== undefined && started < state.retryAt && isActive(status)) {
          return { kind: "ok", status, worked: false };
        }

        const timeLeft = () => config.budgetMs - (now() - started);
        const ensureCostBudget = async () => {
          const cost = await config.store.costOf(runId);
          if (cost >= config.maxCostUsd) {
            throw new CostLimitError(config.messages.costLimit(config.maxCostUsd));
          }
        };

        while (isActive(status) && timeLeft() > 0) {
          const handler = config.steps[status];
          if (!handler) break; // e.g. PACKAGING before phase 6: nothing to do here
          let reported: { fraction: number; detail: string } | undefined;
          const ctx: StepContext = {
            runId,
            state,
            timeLeft,
            ensureCostBudget,
            report: (fraction, detail) => {
              reported = { fraction, detail };
            },
          };

          let result: StepResult;
          try {
            result = await handler(ctx);
          } catch (error) {
            config.onError?.(runId, status, error);
            const fatalMessage =
              error instanceof FatalRunError ? error.userMessage : config.classifyFatal?.(error);
            const attempt = (state.consecutiveErrors ?? 0) + 1;
            const fallback = config.fallbackOnFailure?.[status];
            if (
              fallback &&
              (fatalMessage !== undefined || attempt >= config.maxConsecutiveErrors)
            ) {
              state.consecutiveErrors = 0;
              delete state.retryAt;
              await config.store.save(runId, status, {
                status: fallback.status,
                progress: progressFor(fallback.status, 0),
                stepDetail: fallback.message,
                state,
              });
              return { kind: "ok", status: fallback.status, worked: true };
            }
            if (fatalMessage !== undefined) {
              await config.store.save(runId, status, {
                status: "FAILED",
                error: fatalMessage,
                stepDetail: "",
                state,
                finishedAt: new Date(now()),
              });
              return { kind: "ok", status: "FAILED", worked: true };
            }
            state.consecutiveErrors = attempt;
            if (attempt >= config.maxConsecutiveErrors) {
              await config.store.save(runId, status, {
                status: "FAILED",
                error: config.messages.failed,
                state,
                finishedAt: new Date(now()),
              });
              return { kind: "ok", status: "FAILED", worked: true };
            }
            const delays = config.retryDelaysMs ?? [];
            const delay = delays[Math.min(attempt, delays.length) - 1] ?? 0;
            state.retryAt = now() + delay;
            await config.store.save(runId, status, {
              stepDetail: config.messages.retrying(attempt, config.maxConsecutiveErrors),
              state,
            });
            return { kind: "ok", status, worked: true };
          }

          worked = true;
          state.consecutiveErrors = 0;
          delete state.retryAt;
          const next = result.next ?? status;
          const finished = next !== status;
          const fraction = finished ? 0 : (result.fraction ?? reported?.fraction ?? 0);
          const saved = await config.store.save(runId, status, {
            status: next,
            progress: progressFor(next, fraction),
            stepDetail: finished ? "" : (result.detail ?? reported?.detail ?? ""),
            state,
            ...(next === "DONE" ? { finishedAt: new Date(now()) } : {}),
          });
          if (!saved) {
            // Status changed under us (cancelled). Stop without touching it.
            const current = await config.store.load(runId);
            return { kind: "ok", status: current?.status ?? status, worked };
          }
          status = next;
          // A step that did not finish stopped because its budget ran out.
          if (!finished) break;
        }

        // Cost guard after the work as well: a run over budget never continues.
        if (isActive(status) && (await config.store.costOf(runId)) >= config.maxCostUsd) {
          await config.store.save(runId, status, {
            status: "FAILED",
            error: config.messages.costLimit(config.maxCostUsd),
            finishedAt: new Date(now()),
          });
          return { kind: "ok", status: "FAILED", worked };
        }
        return { kind: "ok", status, worked };
      } finally {
        await config.store.releaseLock(runId);
      }
    },
  };
}
