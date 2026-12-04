import { normalizeText, stripGenderSuffix } from "@/lib/text";

/**
 * Deterministic keyword prefilter (spec §6, step 3). No LLM: scores the overlap
 * between the profile's titles/skills and a job's title (and description, when
 * the source already delivered one). Normalizes case and umlauts and applies a
 * light German/English suffix stemmer, plus compound matching ("Entwickler"
 * matches "Softwareentwickler").
 */

const SUFFIXES = ["innen", "ungen", "erin", "ung", "ern", "er", "en", "in", "es", "e", "s", "n"];
const MIN_STEM = 4;
const MIN_COMPOUND = 5;
const STOPWORDS = new Set(
  "und oder der die das mit fuer for and the von zu im in am an bei als auf aus ein eine sowie job stelle m w d f x all genders gn mwd wmd vollzeit teilzeit junior senior".split(
    " ",
  ),
);

export function stem(token: string): string {
  for (const suffix of SUFFIXES) {
    if (token.endsWith(suffix) && token.length - suffix.length >= MIN_STEM) {
      return token.slice(0, -suffix.length);
    }
  }
  return token;
}

export function tokenize(text: string): string[] {
  return normalizeText(stripGenderSuffix(text))
    .split(" ")
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    .map(stem);
}

export interface PrefilterProfile {
  /** Desired job, suggested titles, current and past job titles. */
  titles: readonly string[];
  skills: readonly string[];
}

export interface PrefilterJob {
  title: string;
  description?: string | null;
}

interface Term {
  stems: string[];
  weightTitle: number;
  weightText: number;
}

const TITLE_IN_TITLE = 3;
const SKILL_IN_TITLE = 2;
const ANY_IN_TEXT = 1;

function buildTerms(profile: PrefilterProfile): Term[] {
  const seen = new Set<string>();
  const terms: Term[] = [];
  const add = (stems: string[], weightTitle: number) => {
    const key = stems.join(" ");
    if (stems.length === 0 || seen.has(key)) return;
    seen.add(key);
    terms.push({ stems, weightTitle, weightText: ANY_IN_TEXT });
  };
  // Titles count word by word ("Frontend Entwickler" → "frontend", "entwickl").
  for (const title of profile.titles) for (const s of tokenize(title)) add([s], TITLE_IN_TITLE);
  // Skills count as a phrase ("React Native" must match both words).
  for (const skill of profile.skills) add(tokenize(skill), SKILL_IN_TITLE);
  return terms;
}

/** 1 for an exact stem, 0.7 for a compound containment, else 0. */
function tokenMatch(needle: string, haystack: readonly string[]): number {
  let best = 0;
  for (const token of haystack) {
    if (token === needle) return 1;
    if (
      needle.length >= MIN_COMPOUND &&
      token.length >= MIN_COMPOUND &&
      (token.includes(needle) || needle.includes(token))
    ) {
      best = 0.7;
    }
  }
  return best;
}

function phraseMatch(stems: readonly string[], haystack: readonly string[]): number {
  let min = 1;
  for (const s of stems) {
    min = Math.min(min, tokenMatch(s, haystack));
    if (min === 0) return 0;
  }
  return min;
}

export function createPrefilter(profile: PrefilterProfile) {
  const terms = buildTerms(profile);
  return (job: PrefilterJob): number => {
    const titleTokens = tokenize(job.title);
    const textTokens = job.description ? tokenize(job.description) : [];
    let score = 0;
    for (const term of terms) {
      const inTitle = phraseMatch(term.stems, titleTokens) * term.weightTitle;
      const inText = textTokens.length ? phraseMatch(term.stems, textTokens) * term.weightText : 0;
      score += Math.max(inTitle, inText);
    }
    return Math.round(score * 100) / 100;
  };
}

/**
 * Training and student positions (Ausbildung, duales Studium, Praktikum,
 * Werkstudent, Abschlussarbeit) and Minijobs. Matched on the normalized title
 * (umlauts transliterated, lower case).
 */
const TRAINEE_PATTERNS: readonly RegExp[] = [
  /\bausbildung/,
  /\bazubi/,
  /auszubildende/,
  /\bumschulung/,
  /\bdual(?:es|er|en)? (?:studium|student|studiengang)/,
  /praktikum|praktikant/,
  /werkstudent/,
  /\b(?:bachelor|master|abschluss)arbeit/,
  /\bminijob/,
  /\bschueler/,
];

/** True for apprenticeship, student and internship positions and Minijobs. */
export function isTraineePosition(title: string): boolean {
  const text = normalizeText(title);
  return TRAINEE_PATTERNS.some((pattern) => pattern.test(text));
}

export function shortlistSize(applicationsWanted: number, factor: number, cap: number): number {
  return Math.min(factor * applicationsWanted, cap);
}

export interface RankableJob {
  id: string;
  prefilterScore: number;
  distanceKm?: number | null;
  publishedAt?: Date | null;
}

/** Highest prefilter score first; ties: closer, then newer, then id (stable). */
export function rankForShortlist<T extends RankableJob>(jobs: readonly T[], size: number): T[] {
  return [...jobs]
    .sort(
      (a, b) =>
        b.prefilterScore - a.prefilterScore ||
        (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) ||
        (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, size);
}
