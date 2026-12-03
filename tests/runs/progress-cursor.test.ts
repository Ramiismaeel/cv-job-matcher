import { describe, expect, it } from "vitest";
import { isActive, progressFor } from "@/lib/runs/progress";
import { readRunState } from "@/lib/runs/state";
import { advanceCursor, distanceFor } from "@/lib/runs/steps/fetching";
import { chunk } from "@/lib/runs/steps/scoring";

describe("progressFor", () => {
  it("maps step fractions into the overall range", () => {
    expect(progressFor("EXPANDING")).toBe(0);
    expect(progressFor("FETCHING", 0.5)).toBe(15);
    expect(progressFor("SCORING", 1)).toBe(85);
    expect(progressFor("SCORING", 7)).toBe(85);
    expect(progressFor("REVIEW")).toBe(100);
  });
  it("REVIEW waits for the operator, PACKAGING is active", () => {
    expect(isActive("REVIEW")).toBe(false);
    expect(isActive("PACKAGING")).toBe(true);
    expect(isActive("FAILED")).toBe(false);
  });
});

describe("readRunState", () => {
  it("falls back to an empty state for corrupt JSON", () => {
    expect(readRunState({ queries: "nope" })).toEqual({});
    expect(readRunState(null)).toEqual({});
    expect(readRunState({ queries: ["a"] })).toEqual({ queries: ["a"] });
  });
});

describe("advanceCursor", () => {
  const start = { queryIndex: 0, sourceIndex: 0, page: 1 };
  it("pages while there is more, up to the page cap", () => {
    expect(advanceCursor(start, true, 1, 3, 3)).toEqual({ ...start, page: 2 });
    expect(advanceCursor({ ...start, page: 3 }, true, 1, 3, 3)).toEqual({
      queryIndex: 1,
      sourceIndex: 0,
      page: 1,
    });
  });
  it("moves to the next source, then the next query, then stops", () => {
    expect(advanceCursor(start, false, 2, 3, 3)).toEqual({
      queryIndex: 0,
      sourceIndex: 1,
      page: 1,
    });
    expect(advanceCursor({ queryIndex: 0, sourceIndex: 1, page: 2 }, false, 2, 3, 3)).toEqual({
      queryIndex: 1,
      sourceIndex: 0,
      page: 1,
    });
    expect(advanceCursor({ queryIndex: 2, sourceIndex: 1, page: 1 }, false, 2, 3, 3)).toBeNull();
  });
});

describe("distanceFor", () => {
  const origin = { lat: 51.5357, lng: 9.918 };
  it("prefers haversine from coordinates over the source's distance", () => {
    expect(distanceFor(origin, { lat: 51.7805, lng: 9.3872, distanceKm: 99 })).toBe(45.6);
  });
  it("falls back to the source distance, else null", () => {
    expect(distanceFor(undefined, { lat: 1, lng: 1, distanceKm: 12 })).toBe(12);
    expect(distanceFor(origin, {})).toBeNull();
  });
});

describe("chunk", () => {
  it("splits into batches", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 3)).toEqual([]);
  });
});
