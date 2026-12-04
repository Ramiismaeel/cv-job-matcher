import { z } from "zod";
import { fetchWithRetry, type RetryOptions } from "@/lib/http";
import { htmlToText } from "@/lib/text";
import { SOURCE_ATTRIBUTION } from "../attribution";
import { normalizeUrl } from "../contact";
import {
  isNationwide,
  JobSourceError,
  type JobSearchPage,
  type JobSearchQuery,
  type JobSource,
  type NormalizedJobDetails,
} from "../types";

/**
 * Jooble REST API (optional source, enabled when JOOBLE_API_KEY is set).
 *
 * `POST https://jooble.org/api/{key}` with a JSON body `{ keywords, location, radius, page,
 * ResultOnPage }` (help.jooble.org "REST API documentation", checked 2026-12-04). Each country
 * needs its own key: a key registered on de.jooble.org returns German jobs. Results carry a
 * location name and a snippet, no coordinates and no single-job endpoint, so like Adzuna the
 * job is scored on the snippet and applied to via Jooble's link.
 *
 * The free plan allows 100 requests per key and day, so this adapter reads at most
 * `JOOBLE_MAX_PAGES` pages per query (a run with 5 queries uses at most 10 requests).
 */

export const JOOBLE_BASE_URL = "https://jooble.org/api";
export const JOOBLE_PAGE_SIZE = 50;
export const JOOBLE_MAX_PAGES = 2;
/** The only radius values (km) the API accepts. */
export const JOOBLE_RADII_KM = [4, 8, 16, 26, 40, 80] as const;
export const JOOBLE_ATTRIBUTION = SOURCE_ATTRIBUTION.JOOBLE!;

const rawJob = z.looseObject({
  // Turned into a string before parsing (see parseJoobleBody): ids exceed 2^53.
  id: z.union([z.string(), z.number()]).transform(String),
  title: z.string().default(""),
  location: z.string().default(""),
  snippet: z.string().default(""),
  link: z.string().optional(),
  company: z.string().default(""),
  updated: z.string().optional(),
});
type RawJob = z.infer<typeof rawJob>;

const rawResults = z.looseObject({
  jobs: z.array(z.unknown()),
  totalCount: z.number().optional(),
});

/**
 * Parses a response body, keeping the numeric job ids as strings: Jooble's ids are 64-bit
 * and `JSON.parse` would round them.
 */
export function parseJoobleBody(text: string): unknown {
  return JSON.parse(text.replace(/("id"\s*:\s*)(-?\d+)/g, '$1"$2"'));
}

/** The smallest allowed radius that covers the requested one (80 km at most). */
export function joobleRadius(radiusKm: number): number {
  return JOOBLE_RADII_KM.find((r) => r >= radiusKm) ?? 80;
}

/** "Göttingen, Niedersachsen" → "Göttingen". */
function cityOf(location: string): string {
  return location.split(",")[0]?.trim() ?? "";
}

function dateOf(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function mapJoobleJob(job: RawJob): NormalizedJobDetails {
  return {
    source: "JOOBLE",
    sourceId: job.id,
    title: htmlToText(job.title).trim(),
    company: job.company.trim(),
    city: cityOf(job.location),
    publishedAt: dateOf(job.updated),
    // Only a snippet: Jooble does not hand out full descriptions.
    description: htmlToText(job.snippet),
    hasFullDetails: true,
    applyType: "EXTERNAL_URL",
    applyUrl: normalizeUrl(job.link),
    attribution: JOOBLE_ATTRIBUTION,
    raw: job,
  };
}

export function mapJoobleResponse(body: unknown): { jobs: NormalizedJobDetails[]; total?: number } {
  const parsed = rawResults.safeParse(body);
  if (!parsed.success) throw new JobSourceError("JOOBLE", "Unexpected Jooble response shape");
  const jobs = parsed.data.jobs.flatMap((entry) => {
    const job = rawJob.safeParse(entry);
    return job.success && job.data.title.trim() ? [mapJoobleJob(job.data)] : [];
  });
  return { jobs, total: parsed.data.totalCount };
}

export interface JoobleSourceConfig {
  apiKey?: string;
  baseUrl?: string;
  retry?: RetryOptions;
}

export function createJoobleSource(config: JoobleSourceConfig): JobSource {
  const baseUrl = config.baseUrl ?? JOOBLE_BASE_URL;

  return {
    id: "JOOBLE",
    isEnabled: () => Boolean(config.apiKey),

    async search(query: JobSearchQuery): Promise<JobSearchPage> {
      if (!config.apiKey) throw new JobSourceError("JOOBLE", "Jooble API key is not configured");
      const nationwide = isNationwide(query);
      const body = {
        keywords: query.query,
        // The API requires a location; the German key limits results to Germany anyway.
        location: nationwide ? "Deutschland" : query.city,
        ...(nationwide ? {} : { radius: String(joobleRadius(query.radiusKm)) }),
        page: query.page,
        ResultOnPage: JOOBLE_PAGE_SIZE,
      };
      const response = await fetchWithRetry(
        `${baseUrl}/${encodeURIComponent(config.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(body),
        },
        config.retry,
      );
      if (!response.ok) {
        // Never include the URL: it carries the key. 429 = daily request limit reached.
        throw new JobSourceError("JOOBLE", `Jooble responded ${response.status}`, response.status);
      }
      const { jobs, total } = mapJoobleResponse(parseJoobleBody(await response.text()));
      // The page size actually served decides whether more pages exist.
      const hasMore =
        jobs.length > 0 &&
        query.page < JOOBLE_MAX_PAGES &&
        (total === undefined ? jobs.length >= JOOBLE_PAGE_SIZE : query.page * jobs.length < total);
      return { jobs, total, hasMore };
    },

    async getDetails(): Promise<NormalizedJobDetails> {
      // Search results are complete (hasFullDetails); there is no single-job endpoint.
      throw new JobSourceError("JOOBLE", "Jooble has no job details endpoint", 404);
    },
  };
}
