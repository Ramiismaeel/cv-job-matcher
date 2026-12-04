/**
 * Live check of the optional job sources (no database needed).
 *   pnpm smoke:sources --source arbeitnow --query "Entwickler" --city Berlin
 *   pnpm smoke:sources --source adzuna --query "Koch" --city Göttingen --radius 30
 *   pnpm smoke:sources --source jooble --query "Koch" --city Göttingen --radius 30
 *   … --save-fixtures   # writes tests/fixtures/{arbeitnow|adzuna|jooble}/live-*.json
 * Adzuna needs ADZUNA_APP_ID and ADZUNA_APP_KEY, Jooble needs JOOBLE_API_KEY (in .env).
 * Each Jooble call counts against its daily limit of 100 requests.
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { ADZUNA_BASE_URL, createAdzunaSource } from "@/lib/jobs/sources/adzuna";
import { ARBEITNOW_FEED_URL, createArbeitnowSource } from "@/lib/jobs/sources/arbeitnow";
import { createJoobleSource, JOOBLE_BASE_URL, parseJoobleBody } from "@/lib/jobs/sources/jooble";

const { values } = parseArgs({
  options: {
    source: { type: "string", default: "arbeitnow" },
    query: { type: "string", default: "Entwickler" },
    city: { type: "string", default: "Berlin" },
    radius: { type: "string", default: "25" },
    "save-fixtures": { type: "boolean", default: false },
  },
});

async function main(): Promise<void> {
  const appId = process.env.ADZUNA_APP_ID?.trim();
  const appKey = process.env.ADZUNA_APP_KEY?.trim();
  const joobleKey = process.env.JOOBLE_API_KEY?.trim();
  const isAdzuna = values.source === "adzuna";
  const isJooble = values.source === "jooble";
  if (isAdzuna && (!appId || !appKey)) {
    throw new Error("Set ADZUNA_APP_ID and ADZUNA_APP_KEY to test Adzuna.");
  }
  if (isJooble && !joobleKey) throw new Error("Set JOOBLE_API_KEY to test Jooble.");
  const source = isAdzuna
    ? createAdzunaSource({ appId, appKey })
    : isJooble
      ? createJoobleSource({ apiKey: joobleKey })
      : createArbeitnowSource({ enabled: true });
  const query = {
    query: values.query,
    city: values.city,
    radiusKm: Number(values.radius),
    page: 1,
  };
  console.log(`${source.id} search:`, query);
  const page = await source.search(query);
  console.log(`jobs: ${page.jobs.length}, total: ${page.total ?? "?"}, more: ${page.hasMore}`);
  for (const job of page.jobs.slice(0, 8)) {
    console.log(
      `- ${job.title} | ${job.company} | ${job.city} | ${job.lat ?? "?"},${job.lng ?? "?"} | ${job.description?.length ?? 0} chars | ${job.applyUrl}`,
    );
  }

  if (values["save-fixtures"] && isJooble) {
    // Raw response, trimmed to 10 entries. The URL carries the key: never print it.
    const response = await fetch(`${JOOBLE_BASE_URL}/${encodeURIComponent(joobleKey!)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        keywords: query.query,
        location: query.city,
        radius: "40",
        page: 1,
        ResultOnPage: 10,
      }),
    });
    const file = "tests/fixtures/jooble/live-search.json";
    writeFileSync(file, JSON.stringify(parseJoobleBody(await response.text()), null, 2) + "\n");
    console.log(`saved ${file} (ids written as strings)`);
  } else if (values["save-fixtures"]) {
    // Raw response, trimmed to 10 entries. Adzuna's URL carries the keys: never print it.
    const url = isAdzuna
      ? `${ADZUNA_BASE_URL}/1?${new URLSearchParams({
          app_id: appId!,
          app_key: appKey!,
          results_per_page: "10",
          what: query.query,
          where: query.city,
          distance: String(query.radiusKm),
        })}`
      : `${ARBEITNOW_FEED_URL}?page=1`;
    const body = (await (await fetch(url, { headers: { Accept: "application/json" } })).json()) as
      { results?: unknown[]; data?: unknown[] } | undefined;
    if (body?.results) body.results = body.results.slice(0, 10);
    if (body?.data) body.data = body.data.slice(0, 10);
    const file = `tests/fixtures/${values.source}/live-search.json`;
    writeFileSync(file, JSON.stringify(body, null, 2) + "\n");
    console.log(`saved ${file}`);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
