import { z } from "zod";
import { fetchWithRetry, type RetryOptions } from "@/lib/http";
import { stem } from "@/lib/matching/prefilter";
import { htmlToText, normalizeText } from "@/lib/text";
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
 * Arbeitnow job board API (optional source, off by default).
 *
 * `GET https://www.arbeitnow.com/api/job-board-api?page=N` returns the whole feed, 300 jobs
 * per page, newest first. As of 2026-12 it ignores every search or location parameter and
 * returns no coordinates, so this adapter filters each feed page itself: by keyword (title
 * and tags) and by city name (no radius). Remote jobs located in Germany are kept as well.
 * Terms: free public API, link back appreciated, commercial use needs an agreement.
 */

export const ARBEITNOW_FEED_URL = "https://www.arbeitnow.com/api/job-board-api";
export const ARBEITNOW_ATTRIBUTION = SOURCE_ATTRIBUTION.ARBEITNOW!;
/** Feed pages per query: the feed is ordered by date, older pages rarely add matches. */
export const ARBEITNOW_MAX_PAGES = 3;
const FEED_CACHE_MS = 15 * 60 * 1000;

const rawJob = z.looseObject({
  slug: z.string().min(1),
  company_name: z.string().default(""),
  title: z.string().min(1),
  description: z.string().default(""),
  remote: z.boolean().default(false),
  url: z.string().default(""),
  tags: z.array(z.string()).default([]),
  job_types: z.array(z.string()).default([]),
  location: z.string().default(""),
  created_at: z.number().optional(),
});
type RawJob = z.infer<typeof rawJob>;

const rawFeed = z.looseObject({
  // Entries that do not parse are dropped, not fatal (see parseFeed).
  data: z.array(z.unknown()),
  links: z.looseObject({ next: z.string().nullable().optional() }).optional(),
});

export interface ArbeitnowFeedPage {
  jobs: RawJob[];
  hasNext: boolean;
}

export function parseFeed(body: unknown): ArbeitnowFeedPage {
  const feed = rawFeed.safeParse(body);
  if (!feed.success) throw new JobSourceError("ARBEITNOW", "Unexpected Arbeitnow response shape");
  const jobs = feed.data.data.flatMap((entry) => {
    const job = rawJob.safeParse(entry);
    return job.success ? [job.data] : [];
  });
  return { jobs, hasNext: Boolean(feed.data.links?.next) };
}

/** English/German spellings of large cities, so "München" also finds "Munich". */
const CITY_ALIASES: Record<string, string[]> = {
  muenchen: ["munich"],
  koeln: ["cologne"],
  nuernberg: ["nuremberg"],
  hannover: ["hanover"],
  frankfurt: ["frankfurt am main", "frankfurt main"],
  "frankfurt am main": ["frankfurt"],
  duesseldorf: ["dusseldorf"],
};

function cityNames(city: string): string[] {
  const base = normalizeText(city.split(",")[0] ?? city);
  return [base, ...(CITY_ALIASES[base] ?? [])].filter(Boolean);
}

const GERMANY = /\b(germany|deutschland)\b/;

/** City match (whole words) or a remote job located in Germany / not located at all. */
export function matchesLocation(job: Pick<RawJob, "location" | "remote">, city: string): boolean {
  const location = ` ${normalizeText(job.location)} `;
  if (cityNames(city).some((name) => location.includes(` ${name} `))) return true;
  if (!job.remote) return false;
  const plain = normalizeText(job.location);
  return plain === "" || plain === "remote" || GERMANY.test(plain);
}

/** Generic words that would match half the feed. */
const STOPWORDS = new Set([
  "mitarbeiter",
  "mitarbeiterin",
  "fachkraft",
  "junior",
  "senior",
  "remote",
]);

/** Any meaningful query word (stemmed, ≥ 4 letters) found in the title or tags. */
export function matchesQuery(job: Pick<RawJob, "title" | "tags">, query: string): boolean {
  const terms = normalizeText(query)
    .split(" ")
    .filter((word) => word.length >= 4 && !STOPWORDS.has(word))
    .map(stem);
  if (terms.length === 0) return false;
  const haystack = normalizeText([job.title, ...job.tags].join(" "));
  return terms.some((term) => haystack.includes(term));
}

export function mapArbeitnowJob(job: RawJob): NormalizedJobDetails {
  const applyUrl = normalizeUrl(job.url) ?? `https://www.arbeitnow.com/jobs/${job.slug}`;
  const city = job.location.split(",")[0]?.trim() || (job.remote ? "Remote" : "");
  return {
    source: "ARBEITNOW",
    sourceId: job.slug,
    title: job.title.trim(),
    company: job.company_name.trim(),
    city,
    publishedAt: job.created_at ? new Date(job.created_at * 1000) : undefined,
    description: htmlToText(job.description),
    hasFullDetails: true,
    // The Arbeitnow page carries the employer's apply button (and is the link back).
    applyType: "EXTERNAL_URL",
    applyUrl,
    attribution: ARBEITNOW_ATTRIBUTION,
    raw: job,
  };
}

export interface ArbeitnowSourceConfig {
  enabled: boolean;
  feedUrl?: string;
  retry?: RetryOptions;
  now?: () => number;
}

export function createArbeitnowSource(config: ArbeitnowSourceConfig): JobSource {
  const feedUrl = config.feedUrl ?? ARBEITNOW_FEED_URL;
  const now = config.now ?? Date.now;
  // Every query reads the same feed pages: keep them per process for a few minutes.
  const cache = new Map<number, { at: number; page: Promise<ArbeitnowFeedPage> }>();

  function feedPage(page: number): Promise<ArbeitnowFeedPage> {
    const hit = cache.get(page);
    if (hit && now() - hit.at < FEED_CACHE_MS) return hit.page;
    const request = (async () => {
      const response = await fetchWithRetry(
        `${feedUrl}?page=${page}`,
        { headers: { Accept: "application/json" } },
        config.retry,
      );
      if (!response.ok) {
        throw new JobSourceError(
          "ARBEITNOW",
          `Arbeitnow responded ${response.status}`,
          response.status,
        );
      }
      return parseFeed(await response.json());
    })();
    cache.set(page, { at: now(), page: request });
    request.catch(() => cache.delete(page));
    return request;
  }

  return {
    id: "ARBEITNOW",
    isEnabled: () => config.enabled,

    async search(query: JobSearchQuery): Promise<JobSearchPage> {
      const feed = await feedPage(query.page);
      const nationwide = isNationwide(query);
      const jobs = feed.jobs
        .filter(
          (job) =>
            (nationwide || matchesLocation(job, query.city)) && matchesQuery(job, query.query),
        )
        .map(mapArbeitnowJob);
      return { jobs, hasMore: feed.hasNext && query.page < ARBEITNOW_MAX_PAGES };
    },

    async getDetails(sourceId: string): Promise<NormalizedJobDetails> {
      // No single-job endpoint: search results already hold everything. Look in the feed pages.
      for (let page = 1; page <= ARBEITNOW_MAX_PAGES; page++) {
        const feed = await feedPage(page);
        const job = feed.jobs.find((j) => j.slug === sourceId);
        if (job) return mapArbeitnowJob(job);
        if (!feed.hasNext) break;
      }
      throw new JobSourceError("ARBEITNOW", "Job no longer in the Arbeitnow feed", 404);
    },
  };
}
