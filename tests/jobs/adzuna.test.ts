import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createAdzunaSource, mapAdzunaResponse } from "@/lib/jobs/sources/adzuna";

const fixture: unknown = JSON.parse(
  readFileSync(new URL("../fixtures/adzuna/search-docs-sample.json", import.meta.url), "utf8"),
);

describe("Adzuna adapter", () => {
  it("maps the documented response shape", () => {
    const { jobs, total } = mapAdzunaResponse(fixture);
    expect(total).toBe(2);
    expect(jobs[0]).toMatchObject({
      source: "ADZUNA",
      sourceId: "129698749",
      title: "Javascript Developer",
      company: "Corporate Project Solutions",
      city: "Marlow",
      lat: 51.571999,
      lng: -0.776902,
      applyType: "EXTERNAL_URL",
      applyUrl: "http://adzuna.co.uk/jobs/land/ad/129698749...",
      hasFullDetails: true,
      attribution: { label: "Jobs by Adzuna" },
    });
    expect(jobs[0]!.publishedAt?.toISOString()).toBe("2013-11-08T18:07:39.000Z");
    expect(jobs[1]).toMatchObject({ city: "The City", sourceId: "126977586" });
    expect(jobs[1]!.lat).toBeUndefined();
  });

  it("maps a German result (numeric id, area list)", () => {
    const { jobs } = mapAdzunaResponse({
      results: [
        {
          id: 4711,
          title: "Koch (m/w/d)",
          description: "Wir suchen <b>Sie</b> &amp; Ihr Team …",
          company: { display_name: "Hotel Gebhards" },
          location: {
            display_name: "Göttingen, Niedersachsen",
            area: ["Deutschland", "Niedersachsen", "Göttingen"],
          },
          latitude: 51.53,
          longitude: 9.93,
          redirect_url: "https://www.adzuna.de/land/ad/4711?se=x",
        },
        { id: "no-title" },
      ],
    });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      sourceId: "4711",
      city: "Göttingen",
      description: "Wir suchen Sie & Ihr Team …",
    });
  });

  it("sends the documented query parameters and pages by count", async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request) =>
      Response.json({ ...(fixture as object), count: 120 }),
    );
    const source = createAdzunaSource({
      appId: "id",
      appKey: "key",
      retry: { fetchImpl, retries: 0 },
    });
    expect(source.isEnabled()).toBe(true);
    const page = await source.search({ query: "Koch", city: "Göttingen", radiusKm: 30, page: 2 });
    const url = new URL(String(fetchImpl.mock.calls[0]![0]));
    expect(url.pathname).toBe("/v1/api/jobs/de/search/2");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      app_id: "id",
      app_key: "key",
      what: "Koch",
      where: "Göttingen",
      distance: "30",
      results_per_page: "50",
    });
    expect(page.hasMore).toBe(true);
  });

  it("is enabled only with both credentials and hides them in errors", async () => {
    expect(createAdzunaSource({ appId: "id" }).isEnabled()).toBe(false);
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 401 }));
    const source = createAdzunaSource({
      appId: "id",
      appKey: "secret",
      retry: { fetchImpl, retries: 0 },
    });
    const error = await source
      .search({ query: "x", city: "y", radiusKm: 5, page: 1 })
      .catch((e: unknown) => e);
    expect(String(error)).toContain("401");
    expect(String(error)).not.toContain("secret");
  });
});
