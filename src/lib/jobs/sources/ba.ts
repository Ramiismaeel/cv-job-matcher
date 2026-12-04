import { z } from "zod";
import { fetchWithRetry, type RetryOptions } from "@/lib/http";
import { emailFromUrlField, extractContactPerson, extractEmail, normalizeUrl } from "../contact";
import { isValidPoint } from "../geo";
import {
  isNationwide,
  JobSourceError,
  type GeoPoint,
  type JobSearchPage,
  type JobSearchQuery,
  type JobSource,
  type NormalizedJobDetails,
  type NormalizedJobSummary,
} from "../types";

/**
 * Bundesagentur für Arbeit "Jobsuche" adapter.
 *
 * Public but unofficial API. As of 2026-12 the search works on `/pc/v6/jobs`
 * (v4 answers 403) and details on `/pc/v4/jobdetails/{base64(refnr)}` (v6
 * answers 403); both versions are configurable. All mapping of the raw shapes
 * (v4 and v6 field names) lives in this file and is covered by fixture tests.
 */

export const BA_BASE_URL = "https://rest.arbeitsagentur.de/jobboerse/jobsuche-service";
export const BA_API_KEY = "jobboerse-jobsuche";
export const BA_PAGE_SIZE = 50;

export function baPortalUrl(refnr: string): string {
  return `https://www.arbeitsagentur.de/jobsuche/jobdetail/${encodeURIComponent(refnr)}`;
}

// ---- Raw shapes (lenient: unknown fields pass through, everything optional) ----

const num = z
  .union([z.number(), z.string()])
  .transform((v) => Number(v))
  .pipe(z.number());

const v6Location = z.looseObject({
  adresse: z
    .looseObject({
      strasse: z.string().optional(),
      hausnummer: z.string().optional(),
      plz: z.string().optional(),
      ort: z.string().optional(),
    })
    .optional(),
  breite: z.number().optional(),
  laenge: z.number().optional(),
});

const v4Location = z.looseObject({
  strasse: z.string().optional(),
  plz: z.string().optional(),
  ort: z.string().optional(),
  koordinaten: z.looseObject({ lat: z.number().optional(), lon: z.number().optional() }).optional(),
  entfernung: num.optional(),
});

const rawJob = z.looseObject({
  // v6 / v4 identifiers
  referenznummer: z.string().optional(),
  refnr: z.string().optional(),
  stellenangebotsTitel: z.string().optional(),
  titel: z.string().optional(),
  beruf: z.string().optional(),
  hauptberuf: z.string().optional(),
  firma: z.string().optional(),
  arbeitgeber: z.string().optional(),
  stellenlokationen: z.array(v6Location).optional(),
  arbeitsort: v4Location.optional(),
  entfernung: num.optional(),
  datumErsteVeroeffentlichung: z.string().optional(),
  aktuelleVeroeffentlichungsdatum: z.string().optional(),
  externeURL: z.string().optional(),
  externeUrl: z.string().optional(),
  chiffrenummer: z.string().optional(),
  stellenangebotsBeschreibung: z.string().optional(),
  stellenbeschreibung: z.string().optional(),
});
type RawJob = z.infer<typeof rawJob>;

export const baSearchResponseSchema = z.looseObject({
  ergebnisliste: z.array(z.unknown()).optional(),
  stellenangebote: z.array(z.unknown()).optional(),
  maxErgebnisse: num.optional(),
  woOutput: z
    .looseObject({
      koordinaten: z.array(z.looseObject({ lat: z.number(), lon: z.number() })).optional(),
    })
    .optional(),
});

// ---- Mapping ----

function firstLocation(job: RawJob) {
  const v6 = job.stellenlokationen?.[0];
  if (v6) {
    const a = v6.adresse ?? {};
    return {
      street: [a.strasse, a.hausnummer].filter(Boolean).join(" ") || undefined,
      postalCode: a.plz,
      city: a.ort,
      lat: v6.breite,
      lng: v6.laenge,
    };
  }
  const v4 = job.arbeitsort;
  return {
    street: v4?.strasse,
    postalCode: v4?.plz,
    city: v4?.ort,
    lat: v4?.koordinaten?.lat,
    lng: v4?.koordinaten?.lon,
  };
}

function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** Map one search hit (v6 or v4). Returns null for entries without an id or title. */
export function mapBaJob(input: unknown): NormalizedJobSummary | null {
  const parsed = rawJob.safeParse(input);
  if (!parsed.success) return null;
  const job = parsed.data;
  const sourceId = job.referenznummer ?? job.refnr;
  const title = job.stellenangebotsTitel ?? job.titel ?? job.beruf ?? job.hauptberuf;
  if (!sourceId || !title) return null;

  const location = firstLocation(job);
  const distance = job.entfernung ?? job.arbeitsort?.entfernung;
  const hasPoint = isValidPoint(location.lat, location.lng);
  const externalField = job.externeURL ?? job.externeUrl;
  const externalUrl = normalizeUrl(externalField);
  // Some employers put an email address into the external URL field.
  const externalEmail = emailFromUrlField(externalField);

  return {
    source: "BA",
    sourceId,
    title: title.trim(),
    company: (job.firma ?? job.arbeitgeber ?? "").trim() || "Unbekannter Arbeitgeber",
    street: location.street,
    postalCode: location.postalCode,
    city: location.city?.trim() || "Unbekannt",
    lat: hasPoint ? location.lat : undefined,
    lng: hasPoint ? location.lng : undefined,
    distanceKm: distance !== undefined && Number.isFinite(distance) ? distance : undefined,
    publishedAt: parseDate(job.datumErsteVeroeffentlichung ?? job.aktuelleVeroeffentlichungsdatum),
    hasFullDetails: false,
    applyType: externalUrl ? "EXTERNAL_URL" : externalEmail ? "EMAIL" : undefined,
    applyUrl: externalUrl,
    applyEmail: externalEmail,
    raw: input,
  };
}

/**
 * Map a details response. Apply logic (spec §8): external URL → EXTERNAL_URL;
 * else a contact email in the ad → EMAIL; else PORTAL (BA job page).
 */
export function mapBaDetails(input: unknown, fallbackId?: string): NormalizedJobDetails {
  const summary = mapBaJob(
    input &&
      typeof input === "object" &&
      fallbackId &&
      !("referenznummer" in input) &&
      !("refnr" in input)
      ? { ...input, referenznummer: fallbackId }
      : input,
  );
  if (!summary) throw new JobSourceError("BA", "Unexpected job details shape");
  const job = rawJob.parse(input);
  const description = (job.stellenangebotsBeschreibung ?? job.stellenbeschreibung ?? "").trim();
  const email = summary.applyEmail ?? extractEmail(description);
  const contactPerson = extractContactPerson(description);

  let applyType: NormalizedJobDetails["applyType"];
  let applyUrl: string | undefined;
  if (summary.applyUrl) {
    applyType = "EXTERNAL_URL";
    applyUrl = summary.applyUrl;
  } else if (email) {
    applyType = "EMAIL";
  } else {
    applyType = "PORTAL";
    applyUrl = baPortalUrl(summary.sourceId);
  }

  return {
    ...summary,
    description,
    hasFullDetails: true,
    applyType,
    applyUrl,
    applyEmail: email,
    contactPerson,
    referenceNumber: job.chiffrenummer ?? summary.sourceId,
    raw: input,
  };
}

export function mapBaSearchResponse(input: unknown): JobSearchPage {
  const parsed = baSearchResponseSchema.safeParse(input);
  if (!parsed.success) throw new JobSourceError("BA", "Unexpected search response shape");
  const list = parsed.data.ergebnisliste ?? parsed.data.stellenangebote ?? [];
  const jobs = list.map(mapBaJob).filter((j): j is NormalizedJobSummary => j !== null);
  const point = parsed.data.woOutput?.koordinaten?.[0];
  const origin: GeoPoint | undefined =
    point && isValidPoint(point.lat, point.lon) ? { lat: point.lat, lng: point.lon } : undefined;
  const total = parsed.data.maxErgebnisse;
  // Paging is decided by the caller, which knows the page number (see search()).
  return { jobs, total, origin, hasMore: false };
}

// ---- HTTP client ----

export interface BaSourceConfig {
  searchVersion: "v4" | "v6";
  detailsVersion: "v4" | "v6";
  baseUrl?: string;
  retry?: RetryOptions;
}

export function createBaSource(config: BaSourceConfig): JobSource {
  const baseUrl = config.baseUrl ?? BA_BASE_URL;

  async function getJson(url: string): Promise<unknown> {
    const response = await fetchWithRetry(
      url,
      { headers: { "X-API-Key": BA_API_KEY, Accept: "application/json" } },
      config.retry,
    );
    if (!response.ok) {
      throw new JobSourceError("BA", `BA API responded ${response.status}`, response.status);
    }
    return response.json();
  }

  return {
    id: "BA",
    isEnabled: () => true,

    async search(query: JobSearchQuery): Promise<JobSearchPage> {
      const params = new URLSearchParams({ was: query.query });
      // Without `wo`/`umkreis` the BA searches all of Germany ("LANDSUCHE").
      if (!isNationwide(query)) {
        params.set("wo", query.city);
        params.set("umkreis", String(query.radiusKm));
      }
      params.set("angebotsart", "1");
      params.set("page", String(query.page));
      params.set("size", String(BA_PAGE_SIZE));
      const body = await getJson(`${baseUrl}/pc/${config.searchVersion}/jobs?${params}`);
      const page = mapBaSearchResponse(body);
      const hasMore =
        page.jobs.length > 0 &&
        (page.total === undefined
          ? page.jobs.length >= BA_PAGE_SIZE
          : query.page * BA_PAGE_SIZE < page.total);
      return { ...page, hasMore };
    },

    async getDetails(sourceId: string): Promise<NormalizedJobDetails> {
      const encoded = Buffer.from(sourceId, "utf8").toString("base64");
      const body = await getJson(`${baseUrl}/pc/${config.detailsVersion}/jobdetails/${encoded}`);
      return mapBaDetails(body, sourceId);
    },
  };
}
