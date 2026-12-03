import "server-only";
import { db } from "@/lib/db";
import { deletePrefix } from "@/lib/r2";
import type { RetentionStorage, RetentionStore } from "./cleanup";

const withRuns = { id: true, runs: { select: { id: true } } } as const;

function toFootprint(row: { id: string; runs: { id: string }[] }) {
  return { id: row.id, runIds: row.runs.map((r) => r.id) };
}

export const prismaRetentionStore: RetentionStore = {
  async footprint(candidateId) {
    const row = await db.candidate.findUnique({ where: { id: candidateId }, select: withRuns });
    return row ? toFootprint(row) : null;
  },

  async expired(idleBefore, abandonedBefore, limit) {
    const rows = await db.candidate.findMany({
      where: {
        OR: [
          { updatedAt: { lt: idleBefore }, runs: { none: { updatedAt: { gte: idleBefore } } } },
          { extractedAt: null, createdAt: { lt: abandonedBefore } },
        ],
      },
      orderBy: { updatedAt: "asc" },
      take: limit,
      select: withRuns,
    });
    return rows.map(toFootprint);
  },

  async deleteCandidate(candidateId) {
    // deleteMany: a candidate deleted meanwhile (double click, cron) is not an error.
    await db.candidate.deleteMany({ where: { id: candidateId } });
  },

  async deleteUnusedJobs(before) {
    const { count } = await db.job.deleteMany({
      where: { fetchedAt: { lt: before }, matches: { none: {} } },
    });
    return count;
  },

  async deleteLoginAttempts(before) {
    const { count } = await db.loginAttempt.deleteMany({ where: { createdAt: { lt: before } } });
    return count;
  },
};

export const r2RetentionStorage: RetentionStorage = { deletePrefix };
