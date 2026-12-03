import { describe, expect, it } from "vitest";
import {
  ABANDONED_UPLOAD_MS,
  deleteCandidateData,
  LOGIN_ATTEMPT_RETENTION_MS,
  runCleanup,
  storagePrefixes,
  type CandidateFootprint,
  type RetentionStorage,
  type RetentionStore,
} from "@/lib/retention/cleanup";

const DAY = 24 * 60 * 60 * 1000;

function fakes(candidates: CandidateFootprint[], failOn = new Set<string>()) {
  const calls: string[] = [];
  const args: {
    idleBefore?: Date;
    abandonedBefore?: Date;
    limit?: number;
    jobs?: Date;
    logins?: Date;
  } = {};
  const store: RetentionStore = {
    async footprint(id) {
      return candidates.find((c) => c.id === id) ?? null;
    },
    async expired(idleBefore, abandonedBefore, limit) {
      Object.assign(args, { idleBefore, abandonedBefore, limit });
      return candidates.slice(0, limit);
    },
    async deleteCandidate(id) {
      calls.push(`row:${id}`);
    },
    async deleteUnusedJobs(before) {
      args.jobs = before;
      return 7;
    },
    async deleteLoginAttempts(before) {
      args.logins = before;
      return 3;
    },
  };
  const storage: RetentionStorage = {
    async deletePrefix(prefix) {
      if ([...failOn].some((id) => prefix.includes(id))) throw new Error("r2 down");
      calls.push(`files:${prefix}`);
      return 2;
    },
  };
  return { store, storage, calls, args };
}

describe("retention", () => {
  it("covers the CV and every run's ZIP prefix", () => {
    expect(storagePrefixes({ id: "c1", runIds: ["r1", "r2"] })).toEqual([
      "cvs/c1/",
      "runs/r1/",
      "runs/r2/",
    ]);
  });

  it("deletes files before the rows; unknown candidates report false", async () => {
    const { store, storage, calls } = fakes([{ id: "c1", runIds: ["r1"] }]);
    expect(await deleteCandidateData(store, storage, "c1")).toBe(true);
    expect(calls).toEqual(["files:cvs/c1/", "files:runs/r1/", "row:c1"]);
    expect(await deleteCandidateData(store, storage, "nope")).toBe(false);
  });

  it("keeps the rows when deleting files fails (so it can be retried)", async () => {
    const { store, storage, calls } = fakes([{ id: "c1", runIds: [] }], new Set(["c1"]));
    await expect(deleteCandidateData(store, storage, "c1")).rejects.toThrow("r2 down");
    expect(calls).toEqual([]);
  });

  it("sweeps expired candidates in batches, survives one failure, and computes the cutoffs", async () => {
    const now = new Date("2026-12-03T03:17:00Z");
    const candidates = ["a", "b", "c", "d"].map((id) => ({ id, runIds: [`run-${id}`] }));
    const { store, storage, calls, args } = fakes(candidates, new Set(["b"]));
    const errors: string[] = [];
    const report = await runCleanup(store, storage, {
      now,
      retentionDays: 30,
      batch: 3,
      onError: (id) => errors.push(id),
    });
    expect(report).toEqual({
      candidates: 2,
      failed: 1,
      files: 8,
      jobs: 7,
      loginAttempts: 3,
      more: true,
    });
    expect(errors).toEqual(["b"]);
    expect(calls).toContain("row:a");
    expect(calls).toContain("row:c");
    expect(calls).not.toContain("row:b");
    expect(calls).not.toContain("row:d");
    expect(args.limit).toBe(4);
    expect(args.idleBefore).toEqual(new Date(now.getTime() - 30 * DAY));
    expect(args.abandonedBefore).toEqual(new Date(now.getTime() - ABANDONED_UPLOAD_MS));
    expect(args.jobs).toEqual(args.idleBefore);
    expect(args.logins).toEqual(new Date(now.getTime() - LOGIN_ATTEMPT_RETENTION_MS));
  });
});
