import { describe, expect, it } from "vitest";
import { emptyProfile, type CandidateProfile } from "@/lib/cv/profile-schema";
import {
  generateLetter,
  inventedNumbers,
  LETTER_SYSTEM,
  letterBodySchema,
} from "@/lib/letters/generate";
import type { UsageEvent } from "@/lib/llm/structured";
import { fakeClient, message } from "../helpers/fake-anthropic";

const words = (n: number, word = "Wort") => Array.from({ length: n }, () => word).join(" ");
/** Four paragraphs, `perParagraph` words each. */
const body = (perParagraph: number, extra = "") => [
  `${extra}${words(perParagraph)}`,
  words(perParagraph),
  words(perParagraph),
  words(perParagraph),
];

const profile: CandidateProfile = {
  ...emptyProfile(),
  fullName: "Lena Müller",
  email: "lena@example.de",
  phone: "0551 123456",
  address: { street: "Weender Str. 1", postalCode: "37073", city: "Göttingen" },
  currentTitle: "Frontend-Entwicklerin",
  yearsOfExperience: 5,
  skills: ["React", "TypeScript"],
  experience: [
    {
      title: "Frontend-Entwicklerin",
      company: "Beispiel GmbH",
      from: "2020",
      to: "heute",
      highlights: ["Ladezeit um 40 % gesenkt"],
    },
  ],
};

const job = {
  title: "Frontend Entwickler (m/w/d)",
  company: "Muster AG",
  city: "Kassel",
  description: "Wir suchen Verstärkung für unser Team von 12 Personen. React ist Pflicht.",
  contactPerson: "Frau Dr. Anna Schmidt",
  referenceNumber: "10000-1-S",
};
const analysis = { mustHaveSkillsFound: ["React"], missingSkills: ["Vue"], reasons: "Passt." };
const noUsage = async (_e: UsageEvent) => {};

describe("inventedNumbers", () => {
  it("finds numbers that are in neither profile nor ad", () => {
    expect(
      inventedNumbers(["Seit 2020 senkte ich Ladezeiten um 40 % in 15 Projekten."], "2020 40 %"),
    ).toEqual(["15"]);
    expect(inventedNumbers(["Fünf Jahre Erfahrung."], "")).toEqual([]);
  });
});

describe("letterBodySchema", () => {
  const schema = letterBodySchema("Profil 2020 40");

  it("accepts about 150–240 words (one page) in 3–4 paragraphs", () => {
    expect(schema.safeParse({ paragraphs: body(50) }).success).toBe(true);
    expect(schema.safeParse({ paragraphs: body(60) }).success).toBe(true);
  });

  it("rejects too short or too long letters with the word count", () => {
    const short = schema.safeParse({ paragraphs: body(30) });
    expect(short.success).toBe(false);
    expect(short.error?.issues[0]?.message).toContain("120 Wörter");
    // 260 words no longer fit on one A4 page.
    expect(schema.safeParse({ paragraphs: body(65) }).success).toBe(false);
  });

  it("rejects clichés, salutations inside the body and invented numbers", () => {
    for (const extra of [
      "Hiermit bewerbe ich mich auf die Stelle. ",
      "Sehr geehrte Frau Schmidt, ",
      "In 17 Projekten habe ich gearbeitet. ",
    ]) {
      expect(schema.safeParse({ paragraphs: body(48, extra) }).success, extra).toBe(false);
    }
  });
});

describe("generateLetter", () => {
  it("retries a letter that breaks the rules, then fills subject, salutation and signature in code", async () => {
    const bad = { paragraphs: body(48, "Hiermit bewerbe ich mich bei Ihnen. ") };
    const good = { paragraphs: body(48, "ich habe in 12 Monaten ") };
    const { client, requests } = fakeClient([
      message({ text: JSON.stringify(bad) }),
      message({ text: JSON.stringify(good) }),
    ]);
    const { content } = await generateLetter({
      client,
      model: "claude-haiku-5-5",
      profile,
      candidateName: "Lena Müller",
      desiredJob: "Frontend-Entwicklerin",
      job,
      analysis,
      onUsage: noUsage,
    });

    expect(content).toEqual({
      subject: "Bewerbung als Frontend Entwickler (m/w/d) – Referenznummer 10000-1-S",
      salutation: "Sehr geehrte Frau Dr. Schmidt,",
      paragraphs: good.paragraphs,
      closing: "Mit freundlichen Grüßen",
      signatureName: "Lena Müller",
    });
    expect(requests).toHaveLength(2);
    const retryNote = requests[1]!.messages.at(-1)!.content as string;
    expect(retryNote).toContain("Verbotene Floskel");

    const first = requests[0]!;
    expect(first.thinking).toEqual({ type: "adaptive" });
    expect((first.system as { text: string }[])[0]!.text).toBe(LETTER_SYSTEM);
    const prompt = first.messages[0]!.content as string;
    expect(prompt).toContain("Muster AG");
    expect(prompt).toContain("Nicht belegte Anforderungen (nicht behaupten): Vue");
    for (const secret of ["lena@example.de", "0551", "Weender"])
      expect(prompt).not.toContain(secret);
  });
});
