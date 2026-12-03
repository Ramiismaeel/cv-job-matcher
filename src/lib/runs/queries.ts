import "server-only";
import type { RunStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { runParamsSchema } from "@/lib/candidates/search-form";
import { readLetter, type LetterContent } from "@/lib/letters/content";
import { additionalCandidates } from "@/lib/matching/select";
import { isActive } from "./progress";

export async function getRunSummary(id: string) {
  const run = await db.searchRun.findUnique({
    where: { id },
    include: { candidate: { select: { id: true, fullName: true } } },
  });
  if (!run) return null;
  return {
    ...run,
    params: runParamsSchema.parse(run.params),
    costUsd: Number(run.costUsd),
  };
}

/** What the run page polls (no personal data beyond what the page shows anyway). */
export interface RunStatusSnapshot {
  id: string;
  status: RunStatus;
  progress: number;
  stepDetail: string;
  error: string | null;
  costUsd: number;
  active: boolean;
  updatedAt: string;
}

export async function getRunStatus(id: string): Promise<RunStatusSnapshot | null> {
  const run = await db.searchRun.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      progress: true,
      stepDetail: true,
      error: true,
      costUsd: true,
      updatedAt: true,
    },
  });
  if (!run) return null;
  return {
    id: run.id,
    status: run.status,
    progress: run.progress,
    stepDetail: run.stepDetail,
    error: run.error,
    costUsd: Number(run.costUsd),
    active: isActive(run.status),
    updatedAt: run.updatedAt.toISOString(),
  };
}

export interface MatchRow {
  id: string;
  position: number | null;
  selected: boolean;
  score: number | null;
  subScores: Record<string, number> | null;
  reasons: string | null;
  mustHaveSkillsFound: string[];
  missingSkills: string[];
  hardBlockers: string[];
  germanLevelRequired: string | null;
  distanceKm: number | null;
  letter: { content: LetterContent | null; editedByUser: boolean } | null;
  job: {
    source: string;
    title: string;
    company: string;
    city: string;
    applyType: "EXTERNAL_URL" | "EMAIL" | "PORTAL";
    applyUrl: string | null;
    applyEmail: string | null;
    referenceNumber: string | null;
  };
}

export interface RunResults {
  wanted: number;
  threshold: number;
  totalJobs: number;
  costUsd: number;
  selected: MatchRow[];
  additional: MatchRow[];
  shortfall: number;
}

function subScoresOf(value: unknown): Record<string, number> | null {
  if (!value || typeof value !== "object") return null;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(value)) if (typeof v === "number") out[k] = v;
  return out;
}

export async function getRunResults(id: string): Promise<RunResults | null> {
  const run = await db.searchRun.findUnique({
    where: { id },
    select: { params: true, costUsd: true, _count: { select: { matches: true } } },
  });
  if (!run) return null;
  const params = runParamsSchema.parse(run.params);
  const matches = await db.match.findMany({
    where: { runId: id, scoredAt: { not: null } },
    include: {
      letter: { select: { content: true, editedByUser: true } },
      job: {
        select: {
          source: true,
          title: true,
          company: true,
          city: true,
          applyType: true,
          applyUrl: true,
          applyEmail: true,
          referenceNumber: true,
        },
      },
    },
  });
  const rows: MatchRow[] = matches.map((m) => ({
    id: m.id,
    position: m.position,
    selected: m.selected,
    score: m.score,
    subScores: subScoresOf(m.subScores),
    reasons: m.reasons,
    mustHaveSkillsFound: m.mustHaveSkillsFound,
    missingSkills: m.missingSkills,
    hardBlockers: m.hardBlockers,
    germanLevelRequired: m.germanLevelRequired,
    distanceKm: m.distanceKm,
    letter: m.letter
      ? { content: readLetter(m.letter.content), editedByUser: m.letter.editedByUser }
      : null,
    job: m.job,
  }));
  const selected = rows
    .filter((r) => r.selected)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  return {
    wanted: params.applicationsWanted,
    threshold: params.threshold,
    totalJobs: run._count.matches,
    costUsd: Number(run.costUsd),
    selected,
    additional: additionalCandidates(rows, params.threshold),
    shortfall: Math.max(0, params.applicationsWanted - selected.length),
  };
}
