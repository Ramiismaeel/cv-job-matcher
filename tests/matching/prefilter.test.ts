import { describe, expect, it } from "vitest";
import {
  createPrefilter,
  rankForShortlist,
  shortlistSize,
  stem,
  tokenize,
} from "@/lib/matching/prefilter";

describe("stem / tokenize", () => {
  it("strips common German suffixes but keeps short words", () => {
    expect(stem("entwickler")).toBe("entwickl");
    expect(stem("entwicklerin")).toBe("entwickl"); // same stem as the masculine form
    expect(stem("pflege")).toBe("pfleg");
    expect(stem("java")).toBe("java");
  });
  it("normalizes, drops gender suffixes and stopwords", () => {
    expect(tokenize("Frontend-Entwickler (m/w/d) für React")).toEqual([
      "frontend",
      "entwickl",
      "react",
    ]);
  });
});

describe("createPrefilter", () => {
  const score = createPrefilter({
    titles: ["Frontend-Entwickler", "Webentwickler"],
    skills: ["React", "TypeScript", "React Native"],
  });

  it("ranks a matching title above an unrelated one", () => {
    const good = score({ title: "Frontend Developer / Entwickler React (m/w/d)" });
    const bad = score({ title: "Lagerhelfer (m/w/d)" });
    expect(good).toBeGreaterThan(bad);
    expect(bad).toBe(0);
  });

  it("matches compounds (Softwareentwickler contains entwickl)", () => {
    expect(score({ title: "Softwareentwickler (m/w/d)" })).toBeGreaterThan(0);
  });

  it("uses the description when present, with lower weight than the title", () => {
    const inTitle = score({ title: "TypeScript Engineer" });
    const inText = score({ title: "Engineer", description: "Wir arbeiten mit TypeScript." });
    expect(inTitle).toBeGreaterThan(inText);
    expect(inText).toBeGreaterThan(0);
  });

  it("requires every word of a multi-word skill", () => {
    const native = createPrefilter({ titles: [], skills: ["React Native"] });
    expect(native({ title: "React Native Developer" })).toBeGreaterThan(0);
    expect(native({ title: "Native Speaker Support" })).toBe(0);
  });

  it("is deterministic", () => {
    const job = { title: "Webentwickler React", description: "TypeScript, React" };
    expect(score(job)).toBe(score(job));
  });
});

describe("shortlist", () => {
  it("keeps min(4 × wanted, 60)", () => {
    expect(shortlistSize(10, 4, 60)).toBe(40);
    expect(shortlistSize(30, 4, 60)).toBe(60);
  });
  it("ranks by score, then distance, then recency", () => {
    const ranked = rankForShortlist(
      [
        { id: "a", prefilterScore: 2, distanceKm: 30 },
        { id: "b", prefilterScore: 5 },
        { id: "c", prefilterScore: 2, distanceKm: 10 },
        { id: "d", prefilterScore: 2, distanceKm: 10, publishedAt: new Date("2026-12-01") },
      ],
      3,
    );
    expect(ranked.map((j) => j.id)).toEqual(["b", "d", "c"]);
  });
});
