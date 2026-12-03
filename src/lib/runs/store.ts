import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { RunPatch, RunRecord, RunStore } from "./engine";
import { readRunState } from "./state";

/** RunStore on Postgres. The lock is a compare-and-set on `lockedUntil`. */
export const prismaRunStore: RunStore = {
  async acquireLock(id, now, until) {
    const { count } = await db.searchRun.updateMany({
      where: { id, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
      data: { lockedUntil: until },
    });
    return count === 1;
  },

  async releaseLock(id) {
    await db.searchRun.updateMany({ where: { id }, data: { lockedUntil: null } });
  },

  async load(id): Promise<RunRecord | null> {
    const run = await db.searchRun.findUnique({
      where: { id },
      select: { id: true, status: true, state: true, costUsd: true },
    });
    if (!run) return null;
    return {
      id: run.id,
      status: run.status,
      state: readRunState(run.state),
      costUsd: Number(run.costUsd),
    };
  },

  async save(id, expectedStatus, patch: RunPatch) {
    const { count } = await db.searchRun.updateMany({
      where: { id, status: expectedStatus },
      data: {
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.progress !== undefined ? { progress: patch.progress } : {}),
        ...(patch.stepDetail !== undefined ? { stepDetail: patch.stepDetail } : {}),
        ...(patch.state !== undefined ? { state: patch.state as Prisma.InputJsonValue } : {}),
        ...(patch.error !== undefined ? { error: patch.error } : {}),
        ...(patch.finishedAt !== undefined ? { finishedAt: patch.finishedAt } : {}),
      },
    });
    return count === 1;
  },

  async costOf(id) {
    const run = await db.searchRun.findUnique({ where: { id }, select: { costUsd: true } });
    return run ? Number(run.costUsd) : 0;
  },
};
