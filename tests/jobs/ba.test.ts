import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BA_API_KEY,
  baPortalUrl,
  createBaSource,
  mapBaDetails,
  mapBaJob,
  mapBaSearchResponse,
} from "@/lib/jobs/sources/ba";
import { JobSourceError } from "@/lib/jobs/types";

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(join(__dirname, "../fixtures/ba", `${name}.json`), "utf8"));
}

describe("mapBaSearchResponse (real v6 responses)", () => {
  it("maps the Berlin search page with total and origin", () => {
    const page = mapBaSearchResponse(fixture("search-v6-berlin-softwareentwickler"));
    expect(page.total).toBe(194);
    expect(page.origin).toEqual({ lat: 52.5112613, lng: 13.4255145 });
    expect(page.jobs).toHaveLength(8);

    const first = page.jobs[0]!;
    expect(first).toMatchObject({
      source: "BA",
      title: "Softwareentwickler (m/w/d)",
      company: "bayoonet AG",
      postalCode: "10115",
      city: "Berlin",
      lat: 52.5319761,
      lng: 13.3867379,
      hasFullDetails: false,
      applyType: "EXTERNAL_URL",
    });
    expect(first.applyUrl).toMatch(/^https:\/\/www\.yourfirm\.de\/job\/detail\/YF-48852\//);
    expect(first.publishedAt?.toISOString().slice(0, 10)).toBe("2026-11-09");
  });

  it("keeps the BA distance and the Göttingen origin", () => {
    const page = mapBaSearchResponse(fixture("search-v6-goettingen-frontend"));
    expect(page.origin).toEqual({ lat: 51.5357282, lng: 9.9179853 });
    expect(page.jobs.map((j) => [j.sourceId, j.distanceKm])).toEqual([
      ["10000-1206302328-S", 46],
      ["10001-1002227258-S", 40],
    ]);
    expect(page.jobs[0]).toMatchObject({ street: "Rohrweg 33", city: "Höxter" });
  });

  it("rejects a non-object response", () => {
    expect(() => mapBaSearchResponse("nope")).toThrow(JobSourceError);
  });

  it("treats a response without results as an empty page", () => {
    expect(mapBaSearchResponse({ maxErgebnisse: 0 })).toEqual({
      jobs: [],
      total: 0,
      origin: undefined,
      hasMore: false,
    });
  });
});

describe("mapBaJob (synthetic v4 shape)", () => {
  it("maps legacy v4 field names", () => {
    const job = mapBaJob({
      refnr: "10000-1-S",
      titel: "Fachinformatiker (w/m/d)",
      arbeitgeber: "Muster GmbH",
      arbeitsort: {
        plz: "37073",
        ort: "Göttingen",
        strasse: "Weender Str. 1",
        koordinaten: { lat: 51.53, lon: 9.93 },
        entfernung: "3",
      },
      aktuelleVeroeffentlichungsdatum: "2026-11-30",
    });
    expect(job).toMatchObject({
      sourceId: "10000-1-S",
      title: "Fachinformatiker (w/m/d)",
      company: "Muster GmbH",
      street: "Weender Str. 1",
      city: "Göttingen",
      lat: 51.53,
      lng: 9.93,
      distanceKm: 3,
      applyType: undefined,
    });
  });

  it("skips entries without id or title and fills placeholders", () => {
    expect(mapBaJob({ titel: "Ohne Nummer" })).toBeNull();
    expect(mapBaJob({ refnr: "1" })).toBeNull();
    expect(mapBaJob(null)).toBeNull();
    expect(mapBaJob({ refnr: "1", titel: "X" })).toMatchObject({
      company: "Unbekannter Arbeitgeber",
      city: "Unbekannt",
    });
  });

  it("drops invalid coordinates", () => {
    const job = mapBaJob({
      refnr: "1",
      titel: "X",
      stellenlokationen: [{ adresse: { ort: "Kassel" }, breite: 999, laenge: 9 }],
    });
    expect(job).toMatchObject({ city: "Kassel", lat: undefined, lng: undefined });
  });

  it("treats an email address in the external URL field as the apply email", () => {
    const job = mapBaJob({ refnr: "1", titel: "X", externeURL: "bewerbung@cassel.de" });
    expect(job).toMatchObject({
      applyType: "EMAIL",
      applyUrl: undefined,
      applyEmail: "bewerbung@cassel.de",
    });
    const details = mapBaDetails({
      refnr: "1",
      titel: "X",
      externeURL: "bewerbung@cassel.de",
      stellenangebotsBeschreibung: "Fragen an info@cassel.de",
    });
    expect(details).toMatchObject({ applyType: "EMAIL", applyEmail: "bewerbung@cassel.de" });
  });

  it("adds a scheme to external URLs", () => {
    expect(mapBaJob({ refnr: "1", titel: "X", externeURL: "www.firma.de/jobs" })?.applyUrl).toBe(
      "https://www.firma.de/jobs",
    );
  });
});

describe("mapBaDetails apply logic (real v4 details)", () => {
  it("external URL wins over an email in the text", () => {
    const details = mapBaDetails(fixture("details-v4-external-url"));
    expect(details.applyType).toBe("EXTERNAL_URL");
    expect(details.applyUrl).toMatch(/^https:\/\/www\.yourfirm\.de\//);
    expect(details.applyEmail).toBe("jobs@bayoo.net");
    expect(details.referenceNumber).toBe("12117-YF-48852-YF-S");
    expect(details.hasFullDetails).toBe(true);
    expect(details.description.length).toBeGreaterThan(200);
  });

  it("email in the text → EMAIL, Chiffre number as reference", () => {
    const details = mapBaDetails(fixture("details-v4-chiffre-email"));
    expect(details.applyType).toBe("EMAIL");
    expect(details.applyUrl).toBeUndefined();
    expect(details.applyEmail).toBe("berlin@actief-personal.de");
    expect(details.referenceNumber).toBe("39797");
  });

  it("extracts the named contact person", () => {
    const details = mapBaDetails(fixture("details-v4-contact-person"));
    expect(details.applyType).toBe("EMAIL");
    expect(details.applyEmail).toBe("mlangermann@radiodata.biz");
    expect(details.contactPerson).toBe("Herr Malte Langermann");
    expect(details.street).toBe("Newtonstr. 18");
  });

  it("no URL and no email → PORTAL with the BA job page", () => {
    const details = mapBaDetails(fixture("details-v4-goettingen-first"));
    expect(details.applyType).toBe("PORTAL");
    expect(details.applyUrl).toBe(
      "https://www.arbeitsagentur.de/jobsuche/jobdetail/10000-1206302328-S",
    );
    expect(details.applyEmail).toBeUndefined();
    expect(details.contactPerson).toBeUndefined();
  });

  it("uses the requested id when the details body has none", () => {
    const details = mapBaDetails({ titel: "X", stellenbeschreibung: "Text" }, "999-S");
    expect(details.sourceId).toBe("999-S");
    expect(details.applyUrl).toBe(baPortalUrl("999-S"));
  });

  it("throws on unusable details", () => {
    expect(() => mapBaDetails({})).toThrow(JobSourceError);
  });
});

describe("createBaSource", () => {
  function fakeFetch(responses: Array<{ status: number; body: unknown }>) {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const impl = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), headers: (init?.headers ?? {}) as Record<string, string> });
      const next = responses.shift() ?? { status: 500, body: {} };
      return new Response(JSON.stringify(next.body), { status: next.status });
    }) as typeof fetch;
    return { impl, calls };
  }

  it("builds the search URL with the API key header", async () => {
    const { impl, calls } = fakeFetch([
      { status: 200, body: fixture("search-v6-goettingen-frontend") },
    ]);
    const source = createBaSource({
      searchVersion: "v6",
      detailsVersion: "v4",
      baseUrl: "https://ba.test",
      retry: { fetchImpl: impl, sleep: async () => {} },
    });
    const page = await source.search({
      query: "Frontend Entwickler",
      city: "Göttingen",
      radiusKm: 50,
      page: 2,
    });
    expect(page.jobs).toHaveLength(2);
    expect(page.hasMore).toBe(false); // total 2 < page 2 × 50
    const url = new URL(calls[0]!.url);
    expect(url.origin + url.pathname).toBe("https://ba.test/pc/v6/jobs");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      was: "Frontend Entwickler",
      wo: "Göttingen",
      umkreis: "50",
      angebotsart: "1",
      page: "2",
      size: "50",
    });
    expect(calls[0]!.headers["X-API-Key"]).toBe(BA_API_KEY);
  });

  it("searches all of Germany without wo/umkreis when the radius is 0", async () => {
    const { impl, calls } = fakeFetch([
      { status: 200, body: fixture("search-v6-goettingen-frontend") },
    ]);
    const source = createBaSource({
      searchVersion: "v6",
      detailsVersion: "v4",
      baseUrl: "https://ba.test",
      retry: { fetchImpl: impl, sleep: async () => {} },
    });
    await source.search({ query: "Photovoltaik-Techniker", city: "", radiusKm: 0, page: 1 });
    const params = new URL(calls[0]!.url).searchParams;
    expect(params.has("wo")).toBe(false);
    expect(params.has("umkreis")).toBe(false);
    expect(params.get("was")).toBe("Photovoltaik-Techniker");
  });

  it("requests details by base64 reference number", async () => {
    const { impl, calls } = fakeFetch([
      { status: 200, body: fixture("details-v4-goettingen-first") },
    ]);
    const source = createBaSource({
      searchVersion: "v6",
      detailsVersion: "v4",
      baseUrl: "https://ba.test",
      retry: { fetchImpl: impl, sleep: async () => {} },
    });
    const details = await source.getDetails("10000-1206302328-S");
    expect(calls[0]!.url).toBe(
      `https://ba.test/pc/v4/jobdetails/${Buffer.from("10000-1206302328-S").toString("base64")}`,
    );
    expect(details.applyType).toBe("PORTAL");
  });

  it("throws JobSourceError with the HTTP status on a non-retryable error", async () => {
    const { impl } = fakeFetch([{ status: 403, body: {} }]);
    const source = createBaSource({
      searchVersion: "v4",
      detailsVersion: "v4",
      retry: { fetchImpl: impl, sleep: async () => {} },
    });
    await expect(
      source.search({ query: "x", city: "y", radiusKm: 25, page: 1 }),
    ).rejects.toMatchObject({ name: "JobSourceError", status: 403 });
  });
});
