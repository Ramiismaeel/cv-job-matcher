import { stripGenderSuffix } from "@/lib/text";
import { formatGermanDate } from "./dates";

const TRANSLIT: Record<string, string> = {
  ä: "ae",
  ö: "oe",
  ü: "ue",
  Ä: "Ae",
  Ö: "Oe",
  Ü: "Ue",
  ß: "ss",
  ẞ: "SS",
};

/** ä→ae, ö→oe, ü→ue, ß→ss; other accents dropped (é→e). */
export function transliterate(value: string): string {
  return value
    .replace(/[äöüÄÖÜßẞ]/g, (c) => TRANSLIT[c] ?? c)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "");
}

/** Safe file-name part: transliterated, only [A-Za-z0-9-], words joined by "-", capped. */
export function safeFilePart(value: string, maxLength = 40): string {
  const cleaned = transliterate(value)
    .replace(/&/g, " und ")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.slice(0, maxLength).replace(/-+$/, "") || "x";
}

/** YYYY-MM-DD in the given time zone. */
export function isoDateIn(date: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** "{Vorname}_{Nachname}_Bewerbungen_{YYYY-MM-DD}.zip" (spec §10). */
export function zipFileName(fullName: string, date: Date, timeZone: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const first = safeFilePart(parts[0] ?? "Kandidat", 30);
  const last = parts.length > 1 ? safeFilePart(parts[parts.length - 1]!, 30) : "";
  return `${[first, last].filter(Boolean).join("_")}_Bewerbungen_${isoDateIn(date, timeZone)}.zip`;
}

/** "Anschreiben/{NN}_{Firma}_{Stelle}.pdf" */
export function letterFileName(position: number, company: string, title: string): string {
  const nn = String(position).padStart(2, "0");
  return `Anschreiben/${nn}_${safeFilePart(company, 40)}_${safeFilePart(stripGenderSuffix(title), 50)}.pdf`;
}

/** "Göttingen, 3. Dezember 2026" (place from the candidate, today's date in the app time zone). */
export function placeAndDate(
  city: string | null | undefined,
  date: Date,
  timeZone: string,
): string {
  const formatted = formatGermanDate(date, timeZone);
  return city?.trim() ? `${city.trim()}, ${formatted}` : formatted;
}

const STATES = new Set(
  [
    "Baden-Württemberg",
    "Bayern",
    "Berlin",
    "Brandenburg",
    "Bremen",
    "Hamburg",
    "Hessen",
    "Mecklenburg-Vorpommern",
    "Niedersachsen",
    "Nordrhein-Westfalen",
    "Rheinland-Pfalz",
    "Saarland",
    "Sachsen",
    "Sachsen-Anhalt",
    "Schleswig-Holstein",
    "Thüringen",
    "Württemberg",
  ].map((s) => s.toLowerCase()),
);

/** BA writes "Kassel, Hessen"; an address line needs just "Kassel". */
export function cityForAddress(city: string): string {
  const [head, ...rest] = city.split(",").map((p) => p.trim());
  if (head && rest.length > 0 && rest.every((p) => STATES.has(p.toLowerCase()))) return head;
  return city.trim();
}
