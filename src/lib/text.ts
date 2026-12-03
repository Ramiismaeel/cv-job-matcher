/**
 * Text normalization shared by dedupe and the keyword prefilter:
 * lowercase, German umlauts transliterated (ä→ae, ö→oe, ü→ue, ß→ss), other
 * diacritics removed, everything that is not a letter/digit becomes a space.
 */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Gender suffixes in German job titles: (m/w/d), (w/m/d), (all genders), m/f/d … */
const GENDER_SUFFIX =
  /\(?\s*\b(?:[mwfdx]\s*[/|,]\s*){1,3}[mwfdx]\b\s*\)?|\(\s*(?:all genders?|gn\*?|d\/w\/m)\s*\)/gi;

export function stripGenderSuffix(title: string): string {
  return title.replace(GENDER_SUFFIX, " ").replace(/\s+/g, " ").trim();
}

const COMPANY_SUFFIX =
  /\b(gmbh(?: & co\.? kg)?|mbh|ag|kg|ohg|gbr|ug(?: haftungsbeschraenkt)?|se|e ?v|co|kgaa|inc|ltd|llc)\b/g;

/** Normalized key for cross-source dedupe: company | title | city. */
export function dedupeKey(company: string, title: string, city: string): string {
  const c = normalizeText(company).replace(COMPANY_SUFFIX, " ").replace(/\s+/g, " ").trim();
  const t = normalizeText(stripGenderSuffix(title));
  const l = normalizeText(city);
  return `${c}|${t}|${l}`;
}
