import { describe, expect, it } from "vitest";
import {
  letterEditSchema,
  letterToPlainText,
  salutationFor,
  splitParagraphs,
  subjectFor,
  wordCount,
} from "@/lib/letters/content";

describe("salutationFor", () => {
  it.each([
    ["Herr Malte Langermann", "Sehr geehrter Herr Langermann,"],
    ["Frau Dr. Anna Schmidt", "Sehr geehrte Frau Dr. Schmidt,"],
    ["Herr Prof. Dr. Jens Weber", "Sehr geehrter Herr Prof. Dr. Weber,"],
    ["Frau Schmidt-Lange", "Sehr geehrte Frau Schmidt-Lange,"],
    [null, "Sehr geehrte Damen und Herren,"],
    ["Personalabteilung", "Sehr geehrte Damen und Herren,"],
  ])("%s → %s", (input, expected) => {
    expect(salutationFor(input)).toBe(expected);
  });
});

describe("subjectFor", () => {
  it("includes title and reference number if present", () => {
    expect(subjectFor("Koch  (m/w/d)", "10000-1-S")).toBe(
      "Bewerbung als Koch (m/w/d) – Referenznummer 10000-1-S",
    );
    expect(subjectFor("Koch (m/w/d)", null)).toBe("Bewerbung als Koch (m/w/d)");
  });
});

describe("wordCount / splitParagraphs", () => {
  it("counts words, not punctuation", () => {
    expect(wordCount(["Ich bin – wirklich – motiviert.", "Zweiter Absatz"])).toBe(6);
  });
  it("splits on blank lines and joins wrapped lines", () => {
    expect(splitParagraphs("Erster\nAbsatz.\n\n  \nZweiter Absatz.\n")).toEqual([
      "Erster Absatz.",
      "Zweiter Absatz.",
    ]);
    expect(splitParagraphs("   ")).toEqual([]);
  });
});

describe("letterEditSchema", () => {
  it("requires a subject and at least one paragraph", () => {
    expect(letterEditSchema.safeParse({ subject: "Bewerbung", paragraphs: ["Text"] }).success).toBe(
      true,
    );
    expect(letterEditSchema.safeParse({ subject: "", paragraphs: ["Text"] }).success).toBe(false);
    expect(letterEditSchema.safeParse({ subject: "Bewerbung", paragraphs: [] }).success).toBe(
      false,
    );
  });
});

describe("letterToPlainText", () => {
  it("keeps the letter structure", () => {
    expect(
      letterToPlainText({
        subject: "Bewerbung als Koch",
        salutation: "Sehr geehrte Damen und Herren,",
        paragraphs: ["A", "B"],
        closing: "Mit freundlichen Grüßen",
        signatureName: "Lena Müller",
      }),
    ).toBe(
      "Bewerbung als Koch\n\nSehr geehrte Damen und Herren,\n\nA\n\nB\n\nMit freundlichen Grüßen\nLena Müller",
    );
  });
});
