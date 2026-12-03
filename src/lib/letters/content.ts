import { z } from "zod";

/**
 * Structured Anschreiben (spec §7.1). Stored as Letter.content; rendered as PDF
 * (phase 6) and, in v2, usable as an email body (see letterToPlainText).
 */
export const LETTER_CLOSING = "Mit freundlichen Grüßen";

export const letterContentSchema = z.object({
  subject: z.string().trim().min(1).max(250),
  salutation: z.string().trim().min(1).max(120),
  paragraphs: z.array(z.string().trim().min(1).max(2500)).min(1).max(8),
  closing: z.string().trim().min(1).max(80),
  signatureName: z.string().trim().max(120),
});
export type LetterContent = z.infer<typeof letterContentSchema>;

/** What the operator may edit in the review (spec §7.3). */
export const letterEditSchema = z.object({
  subject: z.string().trim().min(3, "Bitte einen Betreff angeben.").max(250),
  paragraphs: z
    .array(z.string().trim().min(1))
    .min(1, "Bitte mindestens einen Absatz angeben.")
    .max(8, "Höchstens 8 Absätze."),
});
export type LetterEdit = z.infer<typeof letterEditSchema>;

export function readLetter(value: unknown): LetterContent | null {
  const result = letterContentSchema.safeParse(value);
  return result.success ? result.data : null;
}

/**
 * "Herr Malte Langermann" → "Sehr geehrter Herr Langermann,";
 * "Frau Dr. Anna Schmidt" → "Sehr geehrte Frau Dr. Schmidt,"; unknown → Damen und Herren.
 */
export function salutationFor(contactPerson: string | null | undefined): string {
  const match = contactPerson?.trim().match(/^(Herr|Frau)\s+((?:(?:Dr|Prof)\.\s*)*)(.+)$/);
  if (!match) return "Sehr geehrte Damen und Herren,";
  const [, form, titles = "", names = ""] = match;
  const surname = names.trim().split(/\s+/).pop();
  if (!surname) return "Sehr geehrte Damen und Herren,";
  const title = titles.replace(/\s+/g, " ").trim();
  const greeting = form === "Herr" ? "Sehr geehrter Herr" : "Sehr geehrte Frau";
  return `${greeting} ${title ? `${title} ` : ""}${surname},`;
}

/** Subject with the job title and, if there is one, the reference number. */
export function subjectFor(title: string, referenceNumber: string | null | undefined): string {
  const clean = title.replace(/\s+/g, " ").trim();
  return referenceNumber
    ? `Bewerbung als ${clean} – Referenznummer ${referenceNumber}`
    : `Bewerbung als ${clean}`;
}

export function wordCount(paragraphs: readonly string[]): number {
  return paragraphs
    .join(" ")
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Textarea → paragraphs: blank lines separate paragraphs, single line breaks join. */
export function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);
}

/** Plain-text form (email body in v2, clipboard). */
export function letterToPlainText(letter: LetterContent): string {
  return [
    letter.subject,
    "",
    letter.salutation,
    "",
    letter.paragraphs.join("\n\n"),
    "",
    letter.closing,
    letter.signatureName,
  ].join("\n");
}
