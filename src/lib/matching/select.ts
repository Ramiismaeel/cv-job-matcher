import { MIN_ADDITIONAL_SHOWN, NEAR_MISS_BAND } from "@config/scoring";

export interface SelectableMatch {
  id: string;
  score: number | null;
  distanceKm?: number | null;
}

/** Best score first; ties: closer first, then id (stable). */
export function compareMatches(a: SelectableMatch, b: SelectableMatch): number {
  return (
    (b.score ?? -1) - (a.score ?? -1) ||
    (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) ||
    a.id.localeCompare(b.id)
  );
}

export interface Selection<T> {
  selected: T[];
  /** applicationsWanted − selected (0 when enough jobs qualified). */
  shortfall: number;
}

/** Spec §6 step 6: highest scores ≥ threshold, up to applicationsWanted. */
export function selectMatches<T extends SelectableMatch>(
  matches: readonly T[],
  threshold: number,
  applicationsWanted: number,
): Selection<T> {
  const selected = matches
    .filter((m) => m.score !== null && m.score >= threshold)
    .sort(compareMatches)
    .slice(0, applicationsWanted);
  return { selected, shortfall: Math.max(0, applicationsWanted - selected.length) };
}

/**
 * Jobs the operator may add by hand: not selected, scored at least
 * `threshold − NEAR_MISS_BAND` (this includes qualified jobs that did not fit
 * into applicationsWanted). If fewer than `minShown` qualify, the best of the
 * remaining scored jobs fill the list up to `minShown`.
 */
export function additionalCandidates<T extends SelectableMatch & { selected: boolean }>(
  matches: readonly T[],
  threshold: number,
  minShown = MIN_ADDITIONAL_SHOWN,
): T[] {
  const floor = threshold - NEAR_MISS_BAND;
  const scored = matches.filter((m) => !m.selected && m.score !== null).sort(compareMatches);
  const near = scored.filter((m) => (m.score ?? 0) >= floor);
  return near.length >= minShown ? near : scored.slice(0, minShown);
}
