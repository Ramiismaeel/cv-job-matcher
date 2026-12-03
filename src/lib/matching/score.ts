import { HARD_BLOCKER_CAP, SCORING_WEIGHTS, type SubScoreKey } from "@config/scoring";

export type SubScores = Record<SubScoreKey, number>;

const clamp = (value: number) => Math.min(100, Math.max(0, value));

/**
 * Final match score (0–100), computed in code (spec §6): weighted sum of the
 * sub-scores, capped at HARD_BLOCKER_CAP when there is any hard blocker.
 */
export function computeFinalScore(
  subScores: SubScores,
  hardBlockers: readonly string[],
  weights: Record<SubScoreKey, number> = SCORING_WEIGHTS,
): number {
  let total = 0;
  for (const key of Object.keys(weights) as SubScoreKey[]) {
    total += weights[key] * clamp(subScores[key]);
  }
  const score = Math.round(total);
  const blockers = hardBlockers.filter((b) => b.trim() !== "");
  return blockers.length > 0 ? Math.min(score, HARD_BLOCKER_CAP) : score;
}
