import { z } from "zod";
import { fetchWithRetry, type RetryOptions } from "@/lib/http";
import { htmlToText } from "@/lib/text";
import { SOURCE_ATTRIBUTION } from "../attribution";
import { normalizeUrl } from "../contact";
import { isValidPoint } from "../geo";
import {
  isNationwide,
  JobSourceError,
  type JobSearchPage,
  type JobSearchQuery,
  type JobSource,
  type NormalizedJobDetails,
} from "../types";

/**
 * Adzuna search API (optional source, enabled when ADZUNA_APP_ID and ADZUNA_APP_KEY are set).
 *
 * `GET https://api.adzuna.com/v1/api/jobs/de/search/{page}?app_id&app_key&what&where&distance`
 * (distance in km, documented in the API's swagger model). Results carry coordinates but only
 * a snippet of the description, and there is no endpoint for a single job, so the summary is
 * all there is: the job is scored on the snippet and applied to via Adzuna's redirect URL.
 */

export const ADZUNA_BASE_URL = "https://api.adzuna.com/v1/api/jobs/de/search";
export const ADZUNA_PAGE_SIZE = 50;
export const ADZUNA_ATTRIBUTION = SOURCE_ATTRIBUTION.ADZUNA!;

const rawJob = z.looseObject({
  id: z.union([z.string(), z.number()]).transform(String),
  title: z.string().default(""),
  description: z.string().default(""),
  created: z.string().optional(),
  redirect_url: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  company: z.looseObject({ display_name: z.string().optional() }).optional(),
  location: z
    .looseObject({ display_name: z.string().optional(), area: z.array(z.string()).optional() })
    .optional(),
});
type RawJob = z.infer<typeof rawJob>;

const rawResults = z.looseObject({
  results: z.array(z.unknown()),
  count: z.number().optional(),
});

/** The most specific area entry is the town ("Göttingen"); display_name may add a region. */
function cityOf(job: RawJob): string {
  const area = job.location?.area ?? [];
  const last = area.length > 1 ? area[area.length - 1] : undefined;
  return (last ?? job.location?.display_name?.split(",")[0] ?? "").trim();
}

export function mapAdzunaJob(job: RawJob): NormalizedJobDetails {
  const created = job.created ? new Date(job.created) : undefined;
  const hasPoint = isValidPoint(job.latitude, job.longitude);
  return {
    source: "ADZUNA",
    sourceId: job.id,
    title: job.title.trim(),
    company: job.company?.display_name?.trim() ?? "",
    city: cityOf(job),
    ...(hasPoint ? { lat: job.latitude, lng: job.longitude } : {}),
    publishedAt: created && !Number.isNaN(created.getTime()) ? created : undefined,
    // Only a snippet: Adzuna does not hand out full descriptions.
    description: htmlToText(job.description),
    hasFullDetails: true,
    applyType: "EXTERNAL_URL",
    applyUrl: normalizeUrl(job.redirect_url),
    attribution: ADZUNA_ATTRIBUTION,
    raw: job,
  };
}

export function mapAdzunaResponse(body: unknown): { jobs: NormalizedJobDetails[]; total?: number } {
  const parsed = rawResults.safeParse(body);
  if (!parsed.success) throw new JobSourceError("ADZUNA", "Unexpected Adzuna response shape");
  const jobs = parsed.data.results.flatMap((entry) => {
    const job = rawJob.safeParse(entry);
    return job.success && job.data.title.trim() ? [mapAdzunaJob(job.data)] : [];
  });
  return { jobs, total: parsed.data.count };
}

export interface AdzunaSourceConfig {
  appId?: string;
  appKey?: string;
  baseUrl?: string;
  retry?: RetryOptions;
}

export function createAdzunaSource(config: AdzunaSourceConfig): JobSource {
  const baseUrl = config.baseUrl ?? ADZUNA_BASE_URL;
  const enabled = Boolean(config.appId && config.appKey);

  return {
    id: "ADZUNA",
    isEnabled: () => enabled,

    async search(query: JobSearchQuery): Promise<JobSearchPage> {
      if (!config.appId || !config.appKey) {
        throw new JobSourceError("ADZUNA", "Adzuna credentials are not configured");
      }
      const params = new URLSearchParams({
        app_id: config.appId,
        app_key: config.appKey,
        results_per_page: String(ADZUNA_PAGE_SIZE),
        what: query.query,
        "content-type": "application/json",
      });
      // Without `where`/`distance` Adzuna searches all of Germany (the `de` endpoint).
      if (!isNationwide(query)) {
        params.set("where", query.city);
        params.set("distance", String(query.radiusKm));
      }
      const response = await fetchWithRetry(
        `${baseUrl}/${query.page}?${params}`,
        { headers: { Accept: "application/json" } },
        config.retry,
      );
      if (!response.ok) {
        // Never include the URL: it carries the credentials.
        throw new JobSourceError("ADZUNA", `Adzuna responded ${response.status}`, response.status);
      }
      const { jobs, total } = mapAdzunaResponse(await response.json());
      const hasMore =
        jobs.length > 0 &&
        (total === undefined
          ? jobs.length >= ADZUNA_PAGE_SIZE
          : query.page * ADZUNA_PAGE_SIZE < total);
      return { jobs, total, hasMore };
    },

    async getDetails(): Promise<NormalizedJobDetails> {
      // Search results are complete (hasFullDetails); there is no single-job endpoint.
      throw new JobSourceError("ADZUNA", "Adzuna has no job details endpoint", 404);
    },
  };
}
