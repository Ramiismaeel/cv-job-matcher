import { z } from "zod";

/**
 * Candidate profile, as extracted from the CV and then edited by the operator.
 * Optional facts are `nullable` (not `optional`) so the JSON schema sent to
 * Claude lists every key and the model must decide "unknown" explicitly.
 */

export const LANGUAGE_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2", "NATIVE"] as const;
export const languageLevelSchema = z.enum(LANGUAGE_LEVELS);
export type LanguageLevel = z.infer<typeof languageLevelSchema>;

const text = (max: number) => z.string().trim().max(max);
const nullableText = (max: number) => text(max).nullable();

export const languageSchema = z.object({
  name: text(60).min(1).describe("Language name in German, e.g. 'Deutsch', 'Englisch'"),
  level: languageLevelSchema.describe("CEFR level, or NATIVE for a mother tongue"),
});
export type Language = z.infer<typeof languageSchema>;

export const profileSchema = z.object({
  fullName: text(120).describe("Full name of the candidate"),
  email: nullableText(200),
  phone: nullableText(60),
  address: z.object({
    street: nullableText(160).describe("Street and house number"),
    postalCode: nullableText(16),
    city: nullableText(100),
  }),
  currentTitle: nullableText(160).describe("Most recent or current job title"),
  desiredJobSuggestions: z
    .array(text(120).min(1))
    .min(1)
    .max(5)
    .describe(
      "3–5 realistic German job titles to search for, based on the actual work experience, best fit first",
    ),
  yearsOfExperience: z.number().min(0).max(60).nullable().describe("Total professional years"),
  skills: z.array(text(80).min(1)).max(80).describe("Hard skills: tools, technologies, methods"),
  softSkills: z.array(text(80).min(1)).max(30),
  languages: z.array(languageSchema).max(20),
  education: z
    .array(
      z.object({
        degree: text(200),
        institution: text(200),
        year: nullableText(20).describe("Year of completion or 'laufend'"),
      }),
    )
    .max(20),
  experience: z
    .array(
      z.object({
        title: text(200),
        company: text(200),
        from: nullableText(20).describe("Start, e.g. '2019-04' or '2019'"),
        to: nullableText(20).describe("End, e.g. '2023-01', or 'heute' if ongoing"),
        highlights: z.array(text(400)).max(10).describe("Concrete responsibilities and results"),
      }),
    )
    .max(30),
  certifications: z.array(text(200)).max(30),
  drivingLicense: nullableText(60).describe("Driving licence classes, e.g. 'Klasse B'"),
  earliestStartDate: nullableText(60).describe("Only if stated in the CV"),
  salaryExpectation: nullableText(60).describe("Only if stated in the CV"),
  summary: text(1200).describe("2–3 sentence professional summary in German"),
});

export type CandidateProfile = z.infer<typeof profileSchema>;

export function emptyProfile(): CandidateProfile {
  return {
    fullName: "",
    email: null,
    phone: null,
    address: { street: null, postalCode: null, city: null },
    currentTitle: null,
    desiredJobSuggestions: [],
    yearsOfExperience: null,
    skills: [],
    softSkills: [],
    languages: [],
    education: [],
    experience: [],
    certifications: [],
    drivingLicense: null,
    earliestStartDate: null,
    salaryExpectation: null,
    summary: "",
  };
}

/** Parse a stored profile; falls back to an empty profile for missing/corrupt JSON. */
export function readProfile(value: unknown): CandidateProfile {
  const result = profileSchema.safeParse(value);
  return result.success ? result.data : emptyProfile();
}
