import { describe, expect, it } from "vitest";
import { dedupeJobs } from "@/lib/jobs/dedupe";
import type { NormalizedJobSummary } from "@/lib/jobs/types";
import { dedupeKey, normalizeText, stripGenderSuffix } from "@/lib/text";

describe("normalizeText", () => {
  it("transliterates umlauts and strips punctuation", () => {
    expect(normalizeText("Größe & Übermut: Café-Straße!")).toBe("groesse uebermut cafe strasse");
  });
  it("keeps C++ and C#", () => {
    expect(normalizeText("C++, C# und .NET")).toBe("c++ c# und net");
  });
});

describe("stripGenderSuffix", () => {
  it.each([
    ["Softwareentwickler (m/w/d)", "Softwareentwickler"],
    ["Entwickler (w/m/d) Frontend", "Entwickler Frontend"],
    ["Developer m/f/d", "Developer"],
    ["Pflegekraft (all genders)", "Pflegekraft"],
    ["Koch (m|w|d)", "Koch"],
  ])("%s → %s", (input, expected) => {
    expect(stripGenderSuffix(input)).toBe(expected);
  });
});

describe("dedupeKey", () => {
  it("ignores legal form, gender suffix and umlaut spelling", () => {
    expect(dedupeKey("Müller GmbH", "Koch (m/w/d)", "Göttingen")).toBe(
      dedupeKey("Mueller", "Koch (w/m/d)", "Goettingen"),
    );
  });
});

function job(partial: Partial<NormalizedJobSummary>): NormalizedJobSummary {
  return {
    source: "BA",
    sourceId: "1",
    title: "Koch (m/w/d)",
    company: "Müller GmbH",
    city: "Göttingen",
    hasFullDetails: false,
    raw: {},
    ...partial,
  };
}

describe("dedupeJobs", () => {
  it("removes repeated ids and cross-source duplicates, preferring BA", () => {
    const result = dedupeJobs([
      job({ source: "ARBEITNOW", sourceId: "a1", title: "Koch (w/m/d)", company: "Mueller" }),
      job({ source: "BA", sourceId: "b1" }),
      job({ source: "BA", sourceId: "b1" }),
      job({ source: "BA", sourceId: "b2", title: "Bäcker (m/w/d)" }),
    ]);
    expect(result.map((j) => `${j.source}:${j.sourceId}`)).toEqual(["BA:b1", "BA:b2"]);
  });

  it("keeps the first of two same-priority duplicates", () => {
    const result = dedupeJobs([job({ sourceId: "x" }), job({ sourceId: "y" })]);
    expect(result.map((j) => j.sourceId)).toEqual(["x"]);
  });
});
