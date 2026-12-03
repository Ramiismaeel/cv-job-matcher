/**
 * Live check of the Bundesagentur für Arbeit adapter (no database needed):
 * searches "Frontend Entwickler" in Göttingen within 50 km and prints 5 results,
 * then loads the details of the first one.
 *   pnpm smoke:ba                  # optional: --query "…" --city "…" --radius 25
 *   pnpm smoke:ba --save-fixtures  # also writes tests/fixtures/ba/live-*.json
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { BA_API_KEY, BA_BASE_URL, createBaSource } from "@/lib/jobs/sources/ba";

const { values } = parseArgs({
  options: {
    query: { type: "string", default: "Frontend Entwickler" },
    city: { type: "string", default: "Göttingen" },
    radius: { type: "string", default: "50" },
    "save-fixtures": { type: "boolean", default: false },
  },
});

const searchVersion = (process.env.BA_SEARCH_API_VERSION as "v4" | "v6" | undefined) ?? "v6";
const detailsVersion = (process.env.BA_DETAILS_API_VERSION as "v4" | "v6" | undefined) ?? "v4";

async function main(): Promise<void> {
  const ba = createBaSource({ searchVersion, detailsVersion });
  const query = {
    query: values.query,
    city: values.city,
    radiusKm: Number(values.radius),
    page: 1,
  };
  console.log(`Search (${searchVersion}):`, query);
  const page = await ba.search(query);
  console.log(`total: ${page.total ?? "?"}, origin: ${JSON.stringify(page.origin)}`);
  for (const job of page.jobs.slice(0, 5)) {
    console.log(
      `- ${job.title} | ${job.company} | ${job.postalCode ?? ""} ${job.city} | ${job.distanceKm ?? "?"} km | ${job.sourceId}`,
    );
  }
  const first = page.jobs[0];
  if (!first) return;

  const details = await ba.getDetails(first.sourceId);
  console.log(`\nDetails (${detailsVersion}) of ${first.sourceId}:`);
  console.log({
    applyType: details.applyType,
    applyUrl: details.applyUrl,
    applyEmail: details.applyEmail,
    contactPerson: details.contactPerson,
    referenceNumber: details.referenceNumber,
    descriptionChars: details.description.length,
  });

  if (values["save-fixtures"]) {
    const headers = { "X-API-Key": BA_API_KEY };
    const params = new URLSearchParams({
      was: query.query,
      wo: query.city,
      umkreis: String(query.radiusKm),
      angebotsart: "1",
      page: "1",
      size: "10",
    });
    const search = await (
      await fetch(`${BA_BASE_URL}/pc/${searchVersion}/jobs?${params}`, { headers })
    ).json();
    writeFileSync("tests/fixtures/ba/live-search.json", JSON.stringify(search, null, 2) + "\n");
    writeFileSync(
      "tests/fixtures/ba/live-details.json",
      JSON.stringify(details.raw, null, 2) + "\n",
    );
    console.log("saved tests/fixtures/ba/live-search.json and live-details.json");
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
