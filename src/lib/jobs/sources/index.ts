import "server-only";
import { env } from "@/env";
import type { JobSource, JobSourceId } from "../types";
import { createAdzunaSource } from "./adzuna";
import { createArbeitnowSource } from "./arbeitnow";
import { createBaSource } from "./ba";
import { createJoobleSource } from "./jooble";

let sources: JobSource[] | undefined;

/** All configured adapters (enabled or not), created once per process. */
export function allSources(): JobSource[] {
  sources ??= [
    createBaSource({
      searchVersion: env.BA_SEARCH_API_VERSION,
      detailsVersion: env.BA_DETAILS_API_VERSION,
    }),
    createArbeitnowSource({ enabled: env.SOURCE_ARBEITNOW_ENABLED }),
    createAdzunaSource({ appId: env.ADZUNA_APP_ID, appKey: env.ADZUNA_APP_KEY }),
    createJoobleSource({ apiKey: env.JOOBLE_API_KEY }),
  ];
  return sources;
}

export function enabledSources(): JobSource[] {
  return allSources().filter((s) => s.isEnabled());
}

export function sourceById(id: JobSourceId): JobSource {
  const source = allSources().find((s) => s.id === id);
  if (!source) throw new Error(`Unknown job source: ${id}`);
  return source;
}
