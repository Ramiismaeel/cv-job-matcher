/**
 * Match scoring configuration (spec §6, step 5). The final score is computed in
 * code from the LLM's sub-scores; tune the weights here. They must sum to 1.
 */
export const SCORING_WEIGHTS = {
  skills: 0.4,
  experience: 0.25,
  language: 0.2,
  education: 0.15,
} as const;

export type SubScoreKey = keyof typeof SCORING_WEIGHTS;

/** Any hard blocker (missing licence, required degree, …) caps the final score here. */
export const HARD_BLOCKER_CAP = 50;

/**
 * "Near misses" offered for manual adding: scored below the threshold by at most
 * this many points (default threshold 70 → 60–69, as in the spec).
 */
export const NEAR_MISS_BAND = 10;

/**
 * "Weitere Treffer" always lists at least this many of the best scored jobs, even
 * below the near-miss band, so a run with no qualified job is never an empty page.
 */
export const MIN_ADDITIONAL_SHOWN = 10;
