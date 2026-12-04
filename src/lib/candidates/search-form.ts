import { z } from "zod";
import { languageSchema } from "@/lib/cv/profile-schema";

/** 0 = all of Germany (no location filter), see `isNationwide` in jobs/types. */
export const RADIUS_OPTIONS = [0, 10, 25, 50, 100, 200] as const;
export const DEFAULT_RADIUS_KM = 0;
export const DEFAULT_APPLICATIONS = 10;
export const DEFAULT_THRESHOLD = 70;

const optionalText = (max: number) => z.string().trim().max(max).default("");

/**
 * The prefilled, operator-edited form (spec §5). Shared by the client form and
 * the Server Action, so both validate identically. Messages are German UI text.
 */
export const searchFormSchema = z
  .object({
    candidateId: z.string().min(1),
    fullName: z.string().trim().min(2, "Bitte den vollständigen Namen angeben.").max(120),
    street: optionalText(160),
    postalCode: z
      .string()
      .trim()
      .regex(/^(\d{5})?$/, "Die PLZ muss aus 5 Ziffern bestehen.")
      .default(""),
    city: z.string().trim().min(2, "Bitte den Wohnort angeben.").max(100),
    email: z
      .string()
      .trim()
      .max(200)
      .refine((v) => v === "" || z.email().safeParse(v).success, "Ungültige E-Mail-Adresse.")
      .default(""),
    phone: optionalText(60),
    desiredJob: z.string().trim().min(2, "Bitte die gewünschte Stelle angeben.").max(120),
    applicationsWanted: z.coerce
      .number()
      .int()
      .min(1, "Mindestens 1 Bewerbung.")
      .max(30, "Höchstens 30 Bewerbungen."),
    searchCity: z.string().trim().max(100).default(""),
    radiusKm: z.coerce
      .number()
      .refine((v) => (RADIUS_OPTIONS as readonly number[]).includes(v), "Ungültiger Umkreis."),
    threshold: z.coerce.number().int().min(30, "Mindestens 30 %.").max(100, "Höchstens 100 %."),
    skills: z.array(z.string().trim().min(1).max(80)).max(80),
    languages: z.array(languageSchema).max(20),
    summary: z.string().trim().max(1200, "Höchstens 1200 Zeichen."),
  })
  // A city is needed only for a radius search; "Ganz Deutschland" ignores it.
  .refine((v) => v.radiusKm === 0 || v.searchCity.length >= 2, {
    path: ["searchCity"],
    message: "Bitte einen Suchort angeben oder „Ganz Deutschland“ wählen.",
  })
  .transform((v) => (v.radiusKm === 0 ? { ...v, searchCity: "" } : v));

export type SearchFormValues = z.infer<typeof searchFormSchema>;
export type SearchFormInput = z.input<typeof searchFormSchema>;

/** The subset stored in SearchRun.params. */
export const runParamsSchema = z.object({
  desiredJob: z.string(),
  searchCity: z.string(),
  radiusKm: z.number(),
  applicationsWanted: z.number().int(),
  threshold: z.number().int(),
});
export type RunParams = z.infer<typeof runParamsSchema>;

/** Field → first error message, for inline form errors. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
