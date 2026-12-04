import type { JobSourceId } from "./types";

/** Credit line required or requested by a source's terms (shown next to its jobs). */
export const SOURCE_ATTRIBUTION: Partial<Record<JobSourceId, { label: string; url: string }>> = {
  ARBEITNOW: { label: "via Arbeitnow", url: "https://www.arbeitnow.com" },
  ADZUNA: { label: "Jobs by Adzuna", url: "https://www.adzuna.de" },
  JOOBLE: { label: "via Jooble", url: "https://de.jooble.org" },
};

export function attributionFor(source: string): { label: string; url: string } | undefined {
  return SOURCE_ATTRIBUTION[source as JobSourceId];
}
