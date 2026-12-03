import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Job } from "@/generated/prisma/client";
import type { JobSource, NormalizedJobSummary } from "@/lib/jobs/types";

const job = {
  findMany: vi.fn(),
  createMany: vi.fn(),
  update: vi.fn(),
};
vi.mock("@/lib/db", () => ({ db: { job } }));

const { ensureJobDetails, isFresh, upsertJobSummaries, JOB_CACHE_TTL_MS } =
  await import("@/lib/jobs/cache");

const NOW = new Date("2026-12-03T12:00:00Z");
const HOUR = 60 * 60 * 1000;

function summary(sourceId: string): NormalizedJobSummary {
  return {
    source: "BA",
    sourceId,
    title: "Koch (m/w/d)",
    company: "Müller GmbH",
    city: "Göttingen",
    hasFullDetails: false,
    raw: { id: sourceId },
  };
}

function row(sourceId: string, fetchedAt: Date, detailsFetchedAt: Date | null = null): Job {
  return {
    id: `job-${sourceId}`,
    source: "BA",
    sourceId,
    fetchedAt,
    detailsFetchedAt,
  } as Job;
}

beforeEach(() => vi.resetAllMocks());

describe("isFresh", () => {
  it("is true within 24 h only", () => {
    expect(isFresh(new Date(NOW.getTime() - JOB_CACHE_TTL_MS + 1), NOW)).toBe(true);
    expect(isFresh(new Date(NOW.getTime() - JOB_CACHE_TTL_MS), NOW)).toBe(false);
    expect(isFresh(null, NOW)).toBe(false);
  });
});

describe("upsertJobSummaries", () => {
  it("inserts new, refreshes stale, reuses fresh rows and keeps input order", async () => {
    const fresh = row("fresh", new Date(NOW.getTime() - HOUR));
    const stale = row("stale", new Date(NOW.getTime() - 30 * HOUR));
    const created = row("new", NOW);
    job.findMany
      .mockResolvedValueOnce([fresh, stale])
      .mockResolvedValueOnce([stale, created, fresh]);

    const rows = await upsertJobSummaries(
      [summary("new"), summary("fresh"), summary("stale")],
      NOW,
    );

    expect(job.createMany).toHaveBeenCalledOnce();
    const createArgs = job.createMany.mock.calls[0]![0];
    expect(createArgs.skipDuplicates).toBe(true);
    expect(createArgs.data).toEqual([
      expect.objectContaining({
        source: "BA",
        sourceId: "new",
        dedupeKey: "mueller|koch|goettingen",
        fetchedAt: NOW,
        detailsFetchedAt: null,
      }),
    ]);
    expect(job.update).toHaveBeenCalledOnce();
    expect(job.update.mock.calls[0]![0].where).toEqual({
      source_sourceId: { source: "BA", sourceId: "stale" },
    });
    expect(rows.map((r) => r.sourceId)).toEqual(["new", "fresh", "stale"]);
  });

  it("does nothing for an empty list", async () => {
    expect(await upsertJobSummaries([], NOW)).toEqual([]);
    expect(job.findMany).not.toHaveBeenCalled();
  });
});

describe("ensureJobDetails", () => {
  const source: JobSource = {
    id: "BA",
    isEnabled: () => true,
    search: vi.fn(),
    getDetails: vi.fn(async (sourceId: string) => ({
      ...summary(sourceId),
      description: "Beschreibung",
      hasFullDetails: true as const,
      applyType: "EMAIL" as const,
      applyEmail: "jobs@firma.de",
      contactPerson: "Frau Schmidt",
      referenceNumber: "REF-1",
    })),
  };

  it("returns fresh rows untouched", async () => {
    const fresh = row("a", NOW, new Date(NOW.getTime() - HOUR));
    expect(await ensureJobDetails(fresh, source, NOW)).toBe(fresh);
    expect(job.update).not.toHaveBeenCalled();
  });

  it("keeps the search location of a row that has coordinates", async () => {
    const located = { ...row("c", NOW, null), lat: 51.3, lng: 9.5, city: "Kassel" } as Job;
    job.update.mockImplementation(async (args: { data: object }) => ({ ...located, ...args.data }));
    await ensureJobDetails(located, source, NOW);
    const data = job.update.mock.calls[0]![0].data as Record<string, unknown>;
    expect(data).not.toHaveProperty("city");
    expect(data).not.toHaveProperty("lat");
  });

  it("fetches and stores missing details", async () => {
    const missing = { ...row("b", NOW, null), lat: null, lng: null } as Job;
    job.update.mockImplementation(async (args: { data: object }) => ({ ...missing, ...args.data }));
    const updated = await ensureJobDetails(missing, source, NOW);
    expect(job.update.mock.calls[0]![0].where).toEqual({ id: "job-b" });
    expect(updated).toMatchObject({
      applyType: "EMAIL",
      applyEmail: "jobs@firma.de",
      contactPerson: "Frau Schmidt",
      referenceNumber: "REF-1",
      detailsFetchedAt: NOW,
      city: "Göttingen",
    });
  });
});
