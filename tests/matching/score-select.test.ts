import { describe, expect, it } from "vitest";
import { HARD_BLOCKER_CAP, SCORING_WEIGHTS } from "@config/scoring";
import { scoreTone } from "@/components/score-badge";
import { computeFinalScore } from "@/lib/matching/score";
import { additionalCandidates, selectMatches } from "@/lib/matching/select";

describe("SCORING_WEIGHTS", () => {
  it("sum to 1", () => {
    const sum = Object.values(SCORING_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });
});

describe("computeFinalScore", () => {
  it("is the weighted sum, rounded", () => {
    expect(
      computeFinalScore({ skills: 80, experience: 60, language: 100, education: 50 }, []),
    ).toBe(Math.round(0.4 * 80 + 0.25 * 60 + 0.2 * 100 + 0.15 * 50));
  });
  it("caps at 50 with any hard blocker (several still cap at 50)", () => {
    const perfect = { skills: 100, experience: 100, language: 100, education: 100 };
    expect(computeFinalScore(perfect, ["Führerschein Klasse C"])).toBe(HARD_BLOCKER_CAP);
    expect(computeFinalScore(perfect, ["a", "b"])).toBe(50);
    expect(
      computeFinalScore({ skills: 20, experience: 20, language: 20, education: 20 }, ["a"]),
    ).toBe(20);
  });
  it("ignores blank blockers and clamps out-of-range sub-scores", () => {
    expect(
      computeFinalScore({ skills: 150, experience: 100, language: 100, education: -5 }, [" "]),
    ).toBe(85);
  });
});

const m = (
  id: string,
  score: number | null,
  distanceKm: number | null = null,
  selected = false,
) => ({
  id,
  score,
  distanceKm,
  selected,
});

describe("selectMatches", () => {
  it("takes the best scores ≥ threshold up to the wanted count", () => {
    const { selected, shortfall } = selectMatches(
      [m("a", 72), m("b", 90), m("c", 69), m("d", 85), m("e", null)],
      70,
      2,
    );
    expect(selected.map((x) => x.id)).toEqual(["b", "d"]);
    expect(shortfall).toBe(0);
  });
  it("reports the shortfall", () => {
    const { selected, shortfall } = selectMatches([m("a", 72), m("b", 50)], 70, 5);
    expect(selected.map((x) => x.id)).toEqual(["a"]);
    expect(shortfall).toBe(4);
  });
  it("breaks ties by distance", () => {
    const { selected } = selectMatches([m("far", 80, 90), m("near", 80, 5), m("none", 80)], 70, 3);
    expect(selected.map((x) => x.id)).toEqual(["near", "far", "none"]);
  });
});

describe("additionalCandidates", () => {
  it("offers unselected jobs within 10 points below the threshold and over-cap qualified ones", () => {
    const rows = [
      m("sel", 90, null, true),
      m("over", 75),
      m("near", 61),
      m("low", 59),
      m("x", null),
    ];
    expect(additionalCandidates(rows, 70, 2).map((x) => x.id)).toEqual(["over", "near"]);
  });

  it("fills up with the best lower scores when few jobs are near the threshold", () => {
    const rows = [m("a", 58), m("b", 40), m("c", 49), m("d", null), m("sel", 90, null, true)];
    expect(additionalCandidates(rows, 70, 2).map((x) => x.id)).toEqual(["a", "c"]);
    expect(additionalCandidates(rows, 70).map((x) => x.id)).toEqual(["a", "c", "b"]);
  });
});

describe("scoreTone", () => {
  it("colours by score", () => {
    expect([90, 75, 62, 40].map(scoreTone)).toEqual(["high", "good", "medium", "low"]);
  });
});
