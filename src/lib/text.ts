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

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  bdquo: "„",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  euro: "€",
  auml: "ä",
  ouml: "ö",
  uuml: "ü",
  Auml: "Ä",
  Ouml: "Ö",
  Uuml: "Ü",
  szlig: "ß",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code =
        entity[1] === "x" || entity[1] === "X"
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    return ENTITIES[entity] ?? match;
  });
}

/**
 * Plain text from an HTML job description: block elements become line breaks,
 * list items get "- ", tags are removed, entities decoded, whitespace tidied.
 * Not a sanitizer: the result is only ever rendered as text.
 */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<\/(p|div|h[1-6]|ul|ol|tr|section|article)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
