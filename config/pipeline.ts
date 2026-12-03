/**
 * Search pipeline limits (spec §6). Change here, not in the step code.
 */
export const PIPELINE = {
  /** Time budget of one tick; the route's maxDuration is 60 s. */
  tickBudgetMs: 40_000,
  /** A crashed tick releases its lock after this long (must exceed maxDuration). */
  lockMs: 75_000,
  /** Search queries from EXPANDING (the desired job itself is always the first). */
  minQueries: 3,
  maxQueries: 5,
  /** Stop FETCHING once this many unique jobs are collected. */
  maxUniqueJobs: 150,
  /** Result pages per query and source (50 hits each). */
  maxPagesPerQuery: 3,
  /** PREFILTERING keeps the top min(factor × applicationsWanted, cap). */
  shortlistFactor: 4,
  shortlistCap: 60,
  /** Jobs enriched in parallel per round (bounded again by the source limiter). */
  enrichBatch: 6,
  /** Jobs per scoring call and scoring calls per round. */
  scoreBatchSize: 4,
  scoreParallelCalls: 3,
  /** Job description characters sent to the scorer (cost control). */
  scoreDescriptionChars: 6_000,
  /** Scoring attempts per job before it is given up (scored 0). */
  maxScoreAttempts: 2,
  /** Letters written in parallel per round, and the budget a round needs (thinking is on). */
  letterParallelCalls: 3,
  minBudgetForLetterMs: 25_000,
  /** Letter attempts per job before it is left for "Neu generieren" in the review. */
  maxLetterAttempts: 2,
  /** Consecutive failing ticks before the run is marked FAILED. */
  maxConsecutiveErrors: 3,
  /** Pause before the retry after the 1st, 2nd, … consecutive error. */
  retryDelaysMs: [5_000, 20_000],
  /** Only start an LLM round when at least this much budget is left. */
  minBudgetForLlmMs: 15_000,
} as const;
