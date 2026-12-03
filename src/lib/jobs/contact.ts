/**
 * Contact extraction from free-text job descriptions (the BA API no longer
 * returns structured contact data). Deterministic and conservative: when in
 * doubt, return nothing and the letter falls back to "Sehr geehrte Damen und Herren".
 */

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
const IGNORED_EMAIL = /^(?:no-?reply|do-?not-?reply|datenschutz|privacy|webmaster)@/i;

/** First plausible application email in the text. */
export function extractEmail(text: string): string | undefined {
  for (const match of text.matchAll(EMAIL)) {
    const email = match[0].replace(/\.+$/, "").toLowerCase();
    if (!IGNORED_EMAIL.test(email)) return email;
  }
  return undefined;
}

const NAME_PART = "[A-ZÄÖÜ][a-zäöüß]+(?:-[A-ZÄÖÜ][a-zäöüß]+)?";
const TITLE = "(?:(?:Dr|Prof)\\.\\s*)*";
// "Frau Dr. Anna Schmidt", "Herr Malte Langermann", "Frau Schmidt"
const PERSON = new RegExp(
  `\\b(Frau|Herr|Herrn)\\s+(${TITLE}${NAME_PART}(?:\\s+${NAME_PART})?)`,
  "g",
);
const CONTEXT =
  /ansprechpartner|kontakt|bewerbung|fragen|zu händen|z\. ?hd\.|wenden sie sich|melden sie sich|e-?mail|bei/i;
// Words that follow "Herr/Frau" in prose but are not names.
const NOT_A_NAME = /^(?:der|die|des|im|in|und|oder|über|unter|Ihrer|Ihre|Ihren)\b/;

/** "Herr Malte Langermann" / "Frau Dr. Schmidt", if a contact person is named near an application cue. */
export function extractContactPerson(text: string): string | undefined {
  for (const match of text.matchAll(PERSON)) {
    const [, salutationRaw, name] = match;
    if (!salutationRaw || !name || NOT_A_NAME.test(name)) continue;
    const start = match.index ?? 0;
    const context = text.slice(Math.max(0, start - 160), start + match[0].length + 80);
    if (!CONTEXT.test(context)) continue;
    const salutation = salutationRaw === "Herrn" ? "Herr" : salutationRaw;
    return `${salutation} ${name.replace(/\s+/g, " ").trim()}`;
  }
  return undefined;
}

const BARE_EMAIL = /^(?:mailto:)?([A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,})$/i;

/** "bewerbung@firma.de" or "mailto:…" in a URL field → the address; else undefined. */
export function emailFromUrlField(value: string | undefined | null): string | undefined {
  const match = value?.trim().match(BARE_EMAIL);
  return match?.[1]?.toLowerCase();
}

/**
 * Ensure a scheme on URLs like "www.firma.de/jobs". Returns undefined for
 * non-http(s), for email addresses and for URLs with credentials
 * ("https://user@host" hides the real host from the operator).
 */
export function normalizeUrl(value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (emailFromUrlField(trimmed)) return undefined;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.username || url.password) return undefined;
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}
