/**
 * Runs the whole search pipeline from the command line against the configured
 * database and the real job sources, tick by tick, exactly like the run page.
 * Claude is replaced by a deterministic fake unless --real-claude is given, so
 * the pipeline can be tried without an API key (and without cost).
 *
 *   pnpm simulate:run -- --job "Frontend Entwickler" --city Göttingen --radius 50
 *   pnpm simulate:run -- --real-claude          # uses ANTHROPIC_API_KEY, costs money
 *
 * Creates a synthetic candidate ("Test Kandidat") and deletes it again unless --keep.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import type Anthropic from "@anthropic-ai/sdk";
import { PIPELINE } from "@config/pipeline";
import { env } from "@/env";
import { emptyProfile, type CandidateProfile } from "@/lib/cv/profile-schema";
import { db } from "@/lib/db";
import { enabledSources } from "@/lib/jobs/sources";
import { anthropicForRunner, type MessagesClient } from "@/lib/llm/client";
import { requestPackaging } from "@/lib/package/service";
import { createEngine } from "@/lib/runs/engine";
import { isActive } from "@/lib/runs/progress";
import { getRunResults } from "@/lib/runs/queries";
import { createSteps } from "@/lib/runs/steps";
import { prismaRunStore } from "@/lib/runs/store";

const { values } = parseArgs({
  options: {
    job: { type: "string", default: "Frontend Entwickler" },
    city: { type: "string", default: "Göttingen" },
    radius: { type: "string", default: "50" },
    wanted: { type: "string", default: "5" },
    threshold: { type: "string", default: "70" },
    "real-claude": { type: "boolean", default: false },
    keep: { type: "boolean", default: false },
    package: { type: "boolean", default: false },
  },
});

/** Generated files go to a local folder instead of R2. */
const OUTPUT_DIR = path.join(tmpdir(), "cvjm-simulate");
const localStorage = {
  async put(key: string, body: Uint8Array) {
    const file = path.join(OUTPUT_DIR, key);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, body);
  },
  async remove(keys: string[]) {
    for (const key of keys) rmSync(path.join(OUTPUT_DIR, key), { force: true });
  },
};

const profile: CandidateProfile = {
  ...emptyProfile(),
  fullName: "Test Kandidat",
  address: { street: null, postalCode: null, city: values.city },
  currentTitle: "Frontend-Entwickler",
  desiredJobSuggestions: [values.job],
  yearsOfExperience: 4,
  skills: ["JavaScript", "TypeScript", "React", "HTML", "CSS", "Git", "REST"],
  languages: [
    { name: "Deutsch", level: "C1" },
    { name: "Englisch", level: "C1" },
  ],
  experience: [
    {
      title: "Frontend-Entwickler",
      company: "Beispiel GmbH",
      from: "2021",
      to: "heute",
      highlights: ["React-Anwendungen mit TypeScript entwickelt"],
    },
  ],
  education: [{ degree: "B.Sc. Informatik", institution: "Universität Göttingen", year: "2021" }],
  summary: "Frontend-Entwickler mit vier Jahren Erfahrung in React und TypeScript.",
};

/** Deterministic stand-in for Claude: answers expansion and scoring requests. */
function fakeClaude(): MessagesClient {
  const reply = (text: string, input: number, output: number) =>
    ({
      id: "msg_fake",
      type: "message",
      role: "assistant",
      model: "fake",
      content: [{ type: "text", text, citations: null }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: {
        input_tokens: input,
        output_tokens: output,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    }) as unknown as Anthropic.Message;

  const create = async (params: Anthropic.MessageCreateParamsNonStreaming) => {
    const system = (params.system as Anthropic.TextBlockParam[]).map((b) => b.text).join("\n");
    const user = String(params.messages[0]?.content ?? "");
    if (system.includes("search queries")) {
      const queries = ["Softwareentwickler", "Webentwickler", "Informatiker"];
      return reply(JSON.stringify({ queries }), 600, 40);
    }
    if (system.includes("Anschreiben")) {
      const company = user.match(/Firma: (.*)/)?.[1] ?? "Ihr Unternehmen";
      const sentence = `Simulierter Absatz für ${company} mit Bezug auf React und TypeScript aus dem Profil.`;
      const paragraph = Array.from({ length: 5 }, () => sentence).join(" ");
      return reply(
        JSON.stringify({ paragraphs: [paragraph, paragraph, paragraph, paragraph] }),
        3000,
        900,
      );
    }
    const postings = [...user.matchAll(/<job_posting ref="(J\d+)">\nTitel: (.*)/g)];
    const results = postings.map(([, ref, title = ""]) => {
      const lower = title.toLowerCase();
      const fit = /front|web|javascript|react|typescript/.test(lower)
        ? 85
        : /entwickl|developer|software|informatik/.test(lower)
          ? 70
          : 35;
      return {
        ref,
        mustHaveSkillsFound: fit > 50 ? ["JavaScript"] : [],
        missingSkills: fit > 50 ? [] : ["Fachfremde Anforderungen"],
        germanLevelRequired: "B2",
        hardBlockers: [],
        reasons: `Simulierte Bewertung (Titel-Heuristik): ${fit} %.`,
        skills: fit,
        experience: fit,
        language: 100,
        education: 80,
      };
    });
    return reply(JSON.stringify({ results }), 1500 + 900 * postings.length, 180 * postings.length);
  };
  return { messages: { create } } as unknown as MessagesClient;
}

async function main(): Promise<void> {
  const realClaude = values["real-claude"];
  const client = realClaude ? anthropicForRunner() : fakeClaude();
  const candidate = await db.candidate.create({
    data: { fullName: profile.fullName, city: values.city, profile, extractedAt: new Date() },
  });
  const run = await db.searchRun.create({
    data: {
      candidateId: candidate.id,
      params: {
        desiredJob: values.job,
        searchCity: values.city,
        radiusKm: Number(values.radius),
        applicationsWanted: Number(values.wanted),
        threshold: Number(values.threshold),
      },
    },
  });
  console.log(`run ${run.id} (${realClaude ? "real Claude" : "fake Claude"})`);

  const engine = createEngine({
    store: prismaRunStore,
    steps: createSteps({
      client,
      fastModel: env.CLAUDE_MODEL_FAST,
      writerModel: env.CLAUDE_MODEL_WRITER,
      sources: enabledSources,
      storage: localStorage,
      timeZone: env.APP_TIMEZONE,
      now: () => new Date(),
    }),
    budgetMs: PIPELINE.tickBudgetMs,
    lockMs: PIPELINE.lockMs,
    maxCostUsd: env.MAX_COST_PER_RUN_USD,
    maxConsecutiveErrors: PIPELINE.maxConsecutiveErrors,
    messages: {
      costLimit: (limit) => `cost limit ${limit} reached`,
      retrying: (attempt, max) => `retry ${attempt}/${max}`,
      failed: "failed",
    },
    onError: (_id, status, error) => console.warn(`step ${status} failed:`, error),
  });

  const started = Date.now();
  const drive = async () => {
    for (let tick = 1; tick <= 40; tick++) {
      const outcome = await engine.tick(run.id);
      const r = await db.searchRun.findUniqueOrThrow({ where: { id: run.id } });
      const elapsed = ((Date.now() - started) / 1000).toFixed(1);
      console.log(
        `tick ${tick} +${elapsed}s ${r.status} ${r.progress}% ${r.stepDetail} cost=$${Number(r.costUsd).toFixed(4)}`,
      );
      if (outcome.kind !== "ok" || !isActive(r.status)) {
        if (r.error) console.log(`error: ${r.error}`);
        break;
      }
    }
  };
  await drive();

  const results = await getRunResults(run.id);
  if (results) {
    console.log(
      `\njobs: ${results.totalJobs}, selected ${results.selected.length}/${results.wanted}, shortfall ${results.shortfall}`,
    );
    for (const m of results.selected) {
      const route = m.job.applyEmail ?? m.job.applyUrl ?? "";
      console.log(
        `  ${m.position}. [${m.score}] ${m.job.title} – ${m.job.company}, ${m.job.city} (${m.distanceKm ?? "?"} km) ${m.job.applyType} ${route}`,
      );
    }
    console.log(`additional candidates: ${results.additional.length}`);
    const withLetter = results.selected.filter((m) => m.letter?.content).length;
    console.log(`letters: ${withLetter}/${results.selected.length}`);
    const sample = results.selected.find((m) => m.letter?.content)?.letter?.content;
    if (sample) console.log(`sample: ${sample.subject} | ${sample.salutation}`);
  }
  if (values.package) {
    await requestPackaging(run.id);
    await drive();
    const done = await db.searchRun.findUniqueOrThrow({ where: { id: run.id } });
    if (done.zipFileKey) console.log(`ZIP: ${path.join(OUTPUT_DIR, done.zipFileKey)}`);
  }
  if (!values.keep) await db.candidate.delete({ where: { id: candidate.id } });
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
