/**
 * Job source adapter contract (spec §8). Each source maps its own API shape to
 * these types inside its adapter file; nothing outside `sources/` knows a
 * source's raw format.
 */
export type JobSourceId = "BA" | "ARBEITNOW" | "ADZUNA" | "JOOBLE";
export type ApplyType = "EXTERNAL_URL" | "EMAIL" | "PORTAL";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface JobSearchQuery {
  query: string;
  /** Empty together with radiusKm 0: search all of Germany. */
  city: string;
  /** 0 = all of Germany (no location filter). */
  radiusKm: number;
  /** 1-based. */
  page: number;
}

/** Radius value that means "search all of Germany". */
export const NATIONWIDE_RADIUS_KM = 0;

/** True when the search has no location filter (all of Germany). */
export function isNationwide(query: Pick<JobSearchQuery, "city" | "radiusKm">): boolean {
  return query.radiusKm <= NATIONWIDE_RADIUS_KM || query.city.trim() === "";
}

export interface NormalizedJobSummary {
  source: JobSourceId;
  sourceId: string;
  title: string;
  company: string;
  street?: string;
  postalCode?: string;
  city: string;
  lat?: number;
  lng?: number;
  /** Distance from the search location, if the source reports it. */
  distanceKm?: number;
  publishedAt?: Date;
  /** Full description when the source returns it in search results. */
  description?: string;
  /** True when the summary already holds everything `getDetails` would add. */
  hasFullDetails: boolean;
  applyType?: ApplyType;
  applyUrl?: string;
  applyEmail?: string;
  /** Attribution required by a source's terms (shown next to the job). */
  attribution?: { label: string; url: string };
  raw: unknown;
}

export interface NormalizedJobDetails extends NormalizedJobSummary {
  description: string;
  applyType: ApplyType;
  contactPerson?: string;
  referenceNumber?: string;
  hasFullDetails: true;
}

export interface JobSearchPage {
  jobs: NormalizedJobSummary[];
  /** Total hits reported by the source (to stop paging). */
  total?: number;
  /** Coordinates the source resolved for the search city. */
  origin?: GeoPoint;
  /** Whether a further page exists for this query. */
  hasMore: boolean;
}

export interface JobSource {
  id: JobSourceId;
  isEnabled(): boolean;
  search(query: JobSearchQuery): Promise<JobSearchPage>;
  getDetails(sourceId: string): Promise<NormalizedJobDetails>;
}

export class JobSourceError extends Error {
  constructor(
    readonly source: JobSourceId,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "JobSourceError";
  }
}
