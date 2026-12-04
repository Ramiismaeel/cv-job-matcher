import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  createJoobleSource,
  joobleRadius,
  mapJoobleResponse,
  parseJoobleBody,
} from "@/lib/jobs/sources/jooble";

const fixtureText = readFileSync(
  new URL("../fixtures/jooble/search-docs-sample.json", import.meta.url),
  "utf8",
);

const germanJob = {
  id: -3925583806934766734,
  title: "<b>Koch</b> (m/w/d)",
  location: "Göttingen, Niedersachsen",
  snippet: "Wir suchen <b>Sie</b> &amp; Ihr Team …",
  link: "https://de.jooble.org/desc/-3925583806934766734?ckey=koch",
  company: "Hotel Gebhards",
  updated: "2026-12-01T08:00:00.0000000",
};

describe("Jooble adapter", () => {
  it("maps the documented response shape", () => {
    const { jobs, total } = mapJoobleResponse(parseJoobleBody(fixtureText));
    expect(total).toBe(1);
    expect(jobs[0]).toMatchObject({
      source: "JOOBLE",
      sourceId: "1234567890",
      title: "Sales Manager",
      company: "ABC Corp",
      city: "Kyiv",
      description: "This is a great opportunity to join our team...",
      applyType: "EXTERNAL_URL",
      applyUrl: "https://ua.jooble.org/jdp/12345",
      hasFullDetails: true,
      attribution: { label: "via Jooble" },
    });
    expect(jobs[0]!.publishedAt).toBeInstanceOf(Date);
  });

  it("keeps 64-bit ids exact and maps a German result", () => {
    // Written as raw JSON text: the id does not fit a JS number.
    const text = `{"totalCount":2,"jobs":[${JSON.stringify(germanJob).replace(
      /"id":-?[\d.e+]+/,
      '"id":-3925583806934766734',
    )},{"id":5,"title":""}]}`;
    const { jobs } = mapJoobleResponse(parseJoobleBody(text));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      sourceId: "-3925583806934766734",
      title: "Koch (m/w/d)",
      city: "Göttingen",
      description: "Wir suchen Sie & Ihr Team …",
    });
  });

  it("rounds the radius up to a value the API accepts", () => {
    expect(joobleRadius(1)).toBe(4);
    expect(joobleRadius(25)).toBe(26);
    expect(joobleRadius(30)).toBe(40);
    expect(joobleRadius(50)).toBe(80);
    expect(joobleRadius(200)).toBe(80);
  });

  it("posts the documented body with the key in the path and pages at most twice", async () => {
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            totalCount: 500,
            jobs: Array.from({ length: 50 }, (_, i) => ({ ...germanJob, id: i })),
          }),
        ),
    );
    const source = createJoobleSource({ apiKey: "key", retry: { fetchImpl, retries: 0 } });
    expect(source.isEnabled()).toBe(true);

    const first = await source.search({ query: "Koch", city: "Göttingen", radiusKm: 30, page: 1 });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe("https://jooble.org/api/key");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      keywords: "Koch",
      location: "Göttingen",
      radius: "40",
      page: 1,
      ResultOnPage: 50,
    });
    expect(first.hasMore).toBe(true);

    const second = await source.search({ query: "Koch", city: "Göttingen", radiusKm: 30, page: 2 });
    expect(second.hasMore).toBe(false); // daily request limit: two pages per query

    await source.search({ query: "Koch", city: "", radiusKm: 0, page: 1 });
    expect(JSON.parse(String(fetchImpl.mock.calls[2]![1]?.body))).toEqual({
      keywords: "Koch",
      location: "Deutschland",
      page: 1,
      ResultOnPage: 50,
    });
  });

  it("is enabled only with a key and hides it in errors", async () => {
    expect(createJoobleSource({}).isEnabled()).toBe(false);
    const fetchImpl = vi.fn(async () => new Response("Access Denied", { status: 403 }));
    const source = createJoobleSource({ apiKey: "secret", retry: { fetchImpl, retries: 0 } });
    const error = await source
      .search({ query: "x", city: "y", radiusKm: 5, page: 1 })
      .catch((e: unknown) => e);
    expect(String(error)).toContain("403");
    expect(String(error)).not.toContain("secret");
  });
});
