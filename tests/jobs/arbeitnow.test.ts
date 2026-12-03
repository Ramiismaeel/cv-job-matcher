import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  createArbeitnowSource,
  mapArbeitnowJob,
  matchesLocation,
  matchesQuery,
  parseFeed,
} from "@/lib/jobs/sources/arbeitnow";

const fixture: unknown = JSON.parse(
  readFileSync(new URL("../fixtures/arbeitnow/feed-page1.json", import.meta.url), "utf8"),
);

describe("Arbeitnow adapter", () => {
  it("parses the real feed and maps a job", () => {
    const feed = parseFeed(fixture);
    expect(feed.jobs).toHaveLength(8);
    expect(feed.hasNext).toBe(true);
    const job = mapArbeitnowJob(feed.jobs[0]!);
    expect(job).toMatchObject({
      source: "ARBEITNOW",
      sourceId: "junior-talent-acquisition-manager-berlin-91120",
      company: "dsb Deutsche Sanierungsberatung GmbH",
      city: "Berlin",
      applyType: "EXTERNAL_URL",
      hasFullDetails: true,
      attribution: { label: "via Arbeitnow" },
    });
    expect(job.applyUrl).toMatch(/^https:\/\/www\.arbeitnow\.com\/jobs\//);
    expect(job.publishedAt?.getUTCFullYear()).toBe(2026);
    expect(job.description).not.toMatch(/<[a-z]/i);
    expect(job.description.length).toBeGreaterThan(200);
  });

  it("matches cities by name (with English aliases) and German remote jobs", () => {
    expect(matchesLocation({ location: "Berlin", remote: false }, "Berlin")).toBe(true);
    expect(matchesLocation({ location: "Munich", remote: false }, "München")).toBe(true);
    expect(matchesLocation({ location: "Düsseldorf", remote: false }, "Düsseldorf, NRW")).toBe(
      true,
    );
    expect(matchesLocation({ location: "Berlingen", remote: false }, "Berlin")).toBe(false);
    expect(matchesLocation({ location: "Remote", remote: true }, "Göttingen")).toBe(true);
    expect(matchesLocation({ location: "Germany - Remote", remote: true }, "Kassel")).toBe(true);
    expect(matchesLocation({ location: "United Kingdom - Remote *", remote: true }, "Kassel")).toBe(
      false,
    );
    expect(matchesLocation({ location: "Zürich", remote: false }, "Göttingen")).toBe(false);
  });

  it("matches query words in title and tags, ignoring generic words", () => {
    const job = {
      title: "Schnittstellenentwickler für Onlineshops (m/w/d)",
      tags: ["Web Development"],
    };
    expect(matchesQuery(job, "Softwareentwickler")).toBe(false);
    expect(matchesQuery(job, "Entwickler")).toBe(true);
    expect(matchesQuery(job, "Web Developer")).toBe(true);
    expect(matchesQuery(job, "Senior Mitarbeiter")).toBe(false);
  });

  it("searches a feed page with filters, caches pages and stops after 3 pages", async () => {
    const fetchImpl = vi.fn(async () => Response.json(fixture));
    const source = createArbeitnowSource({ enabled: true, retry: { fetchImpl, retries: 0 } });
    const page = await source.search({
      query: "Entwickler",
      city: "Düsseldorf",
      radiusKm: 25,
      page: 1,
    });
    expect(page.jobs.map((j) => j.sourceId)).toEqual([
      expect.stringMatching(/^schnittstellenentwickler-fur-onlineshops/),
    ]);
    expect(page.hasMore).toBe(true);
    await source.search({ query: "Recruiter", city: "Göttingen", radiusKm: 25, page: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const last = await source.search({
      query: "Entwickler",
      city: "Berlin",
      radiusKm: 25,
      page: 3,
    });
    expect(last.hasMore).toBe(false);
    const details = await source.getDetails("remote-recruiter-recruiting-lead-404929");
    expect(details.city).toBe("Remote");
    await expect(source.getDetails("gone")).rejects.toMatchObject({ status: 404 });
  });

  it("is off unless enabled", () => {
    expect(createArbeitnowSource({ enabled: false }).isEnabled()).toBe(false);
  });
});
