import { z } from "zod";

/**
 * Resumable working state of a run (SearchRun.state). Every step reads what it
 * needs from here or from the DB, so a tick can stop anywhere and the next tick
 * continues. Unknown/corrupt JSON falls back to an empty state.
 */
export const runStateSchema = z.object({
  queries: z.array(z.string()).optional(),
  origin: z.object({ lat: z.number(), lng: z.number() }).optional(),
  fetch: z
    .object({
      queryIndex: z.number().int().min(0),
      sourceIndex: z.number().int().min(0),
      page: z.number().int().min(1),
    })
    .optional(),
  /** Dedupe keys of the jobs collected so far (≤ maxUniqueJobs). */
  seenKeys: z.array(z.string()).optional(),
  /** Jobs accepted per query (index = query index), for the per-query quota. */
  queryCounts: z.array(z.number().int().min(0)).optional(),
  sourceErrors: z.number().int().min(0).optional(),
  enrichAttempts: z.record(z.string(), z.number().int()).optional(),
  scoreAttempts: z.record(z.string(), z.number().int()).optional(),
  letterAttempts: z.record(z.string(), z.number().int()).optional(),
  shortlistSize: z.number().int().optional(),
  shortfall: z.number().int().optional(),
  consecutiveErrors: z.number().int().min(0).optional(),
  /** Epoch ms before which no retry is attempted after an error. */
  retryAt: z.number().optional(),
});

export type RunState = z.infer<typeof runStateSchema>;

export function readRunState(value: unknown): RunState {
  const result = runStateSchema.safeParse(value);
  return result.success ? result.data : {};
}
