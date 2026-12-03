import { describe, expect, it } from "vitest";
import type { RunStatus } from "@/generated/prisma/enums";
import {
  CostLimitError,
  createEngine,
  FatalRunError,
  type RunPatch,
  type RunRecord,
  type RunStore,
  type StepHandlers,
} from "@/lib/runs/engine";

class MemoryStore implements RunStore {
  lockedUntil: Date | null = null;
  saves: RunPatch[] = [];
  constructor(
    public run: RunRecord & { progress?: number; stepDetail?: string; error?: string | null },
  ) {}
  async acquireLock(id: string, now: Date, until: Date) {
    if (id !== this.run.id) return false;
    if (this.lockedUntil && this.lockedUntil >= now) return false;
    this.lockedUntil = until;
    return true;
  }
  async releaseLock() {
    this.lockedUntil = null;
  }
  async load(id: string) {
    return id === this.run.id ? { ...this.run, state: structuredClone(this.run.state) } : null;
  }
  async save(_id: string, expected: RunStatus, patch: RunPatch) {
    if (this.run.status !== expected) return false;
    this.saves.push(patch);
    Object.assign(this.run, patch);
    return true;
  }
  async costOf() {
    return this.run.costUsd;
  }
}

const messages = {
  costLimit: (limit: number) => `limit ${limit}`,
  retrying: (a: number, m: number) => `retry ${a}/${m}`,
  failed: "failed",
};

function setup(steps: StepHandlers, run: Partial<RunRecord> = {}, clock = { t: 0 }) {
  const store = new MemoryStore({ id: "r1", status: "QUEUED", state: {}, costUsd: 0, ...run });
  const engine = createEngine({
    store,
    steps,
    budgetMs: 40_000,
    lockMs: 75_000,
    maxCostUsd: 1,
    maxConsecutiveErrors: 3,
    messages,
    now: () => clock.t,
  });
  return { store, engine, clock };
}

describe("tick engine", () => {
  it("runs finished steps back to back within one tick", async () => {
    const { store, engine } = setup({
      QUEUED: async () => ({ next: "EXPANDING" }),
      EXPANDING: async (ctx) => {
        ctx.state.queries = ["Koch"];
        return { next: "FETCHING" };
      },
      FETCHING: async () => ({ fraction: 0.5, detail: "halb" }), // budget used up
    });
    const outcome = await engine.tick("r1");
    expect(outcome).toEqual({ kind: "ok", status: "FETCHING", worked: true });
    expect(store.run).toMatchObject({ status: "FETCHING", progress: 15, stepDetail: "halb" });
    expect(store.run.state.queries).toEqual(["Koch"]);
    expect(store.lockedUntil).toBeNull();
  });

  it("refuses a second tick while the lock is held, and takes over an expired lock", async () => {
    const { store, engine, clock } = setup({ QUEUED: async () => ({ next: "REVIEW" }) });
    store.lockedUntil = new Date(10_000);
    expect(await engine.tick("r1")).toEqual({ kind: "locked" });
    expect(store.run.status).toBe("QUEUED");
    clock.t = 20_000;
    expect(await engine.tick("r1")).toMatchObject({ kind: "ok", status: "REVIEW" });
  });

  it("reports unknown runs", async () => {
    const { engine } = setup({});
    expect(await engine.tick("nope")).toEqual({ kind: "not_found" });
  });

  it("does nothing for runs waiting in REVIEW or finished", async () => {
    const { store, engine } = setup({}, { status: "REVIEW" });
    expect(await engine.tick("r1")).toEqual({ kind: "ok", status: "REVIEW", worked: false });
    expect(store.saves).toHaveLength(0);
  });

  it("retries transient errors and fails after the limit", async () => {
    const { store, engine } = setup(
      {
        FETCHING: async () => {
          throw new Error("network");
        },
      },
      { status: "FETCHING" },
    );
    await engine.tick("r1");
    expect(store.run).toMatchObject({ status: "FETCHING", stepDetail: "retry 1/3" });
    await engine.tick("r1");
    const outcome = await engine.tick("r1");
    expect(outcome).toMatchObject({ status: "FAILED" });
    expect(store.run.error).toBe("failed");
    expect(store.lockedUntil).toBeNull();
  });

  it("falls back instead of failing for steps with a fallback (PACKAGING → REVIEW)", async () => {
    const store = new MemoryStore({ id: "r1", status: "PACKAGING", state: {}, costUsd: 0 });
    const engine = createEngine({
      store,
      steps: {
        PACKAGING: async () => {
          throw new Error("upload failed");
        },
      },
      budgetMs: 40_000,
      lockMs: 75_000,
      maxCostUsd: 1,
      maxConsecutiveErrors: 2,
      classifyFatal: (e) => (e instanceof Error && e.message === "fatal" ? "fatal" : undefined),
      fallbackOnFailure: { PACKAGING: { status: "REVIEW", message: "zip failed" } },
      messages,
    });
    await engine.tick("r1");
    expect(store.run).toMatchObject({ status: "PACKAGING", stepDetail: "retry 1/2" });
    const outcome = await engine.tick("r1");
    expect(outcome).toMatchObject({ status: "REVIEW" });
    expect(store.run).toMatchObject({ status: "REVIEW", stepDetail: "zip failed" });
    expect(store.run.state.consecutiveErrors).toBe(0);
    expect(store.saves.at(-1)).not.toHaveProperty("finishedAt");
  });

  it("waits for the retry delay before the next attempt", async () => {
    const clock = { t: 0 };
    let calls = 0;
    const store = new MemoryStore({ id: "r1", status: "FETCHING", state: {}, costUsd: 0 });
    const engine = createEngine({
      store,
      steps: {
        FETCHING: async () => {
          calls++;
          throw new Error("503");
        },
      },
      budgetMs: 40_000,
      lockMs: 75_000,
      maxCostUsd: 1,
      maxConsecutiveErrors: 3,
      retryDelaysMs: [5_000, 20_000],
      messages,
      now: () => clock.t,
    });
    await engine.tick("r1");
    expect(store.run.state.retryAt).toBe(5_000);
    clock.t = 4_000;
    expect(await engine.tick("r1")).toEqual({ kind: "ok", status: "FETCHING", worked: false });
    expect(calls).toBe(1);
    clock.t = 5_000;
    await engine.tick("r1");
    expect(calls).toBe(2);
    expect(store.run.state.retryAt).toBe(25_000);
  });

  it("fails at once on errors classified as fatal", async () => {
    const store = new MemoryStore({ id: "r1", status: "EXPANDING", state: {}, costUsd: 0 });
    const engine = createEngine({
      store,
      steps: {
        EXPANDING: async () => {
          throw new Error("401 invalid x-api-key");
        },
      },
      budgetMs: 40_000,
      lockMs: 75_000,
      maxCostUsd: 1,
      maxConsecutiveErrors: 3,
      classifyFatal: (e) => (String(e).includes("401") ? "Schlüssel ungültig" : undefined),
      messages,
    });
    await engine.tick("r1");
    expect(store.run).toMatchObject({ status: "FAILED", error: "Schlüssel ungültig" });
  });

  it("resets the error counter after a successful step", async () => {
    let calls = 0;
    const { store, engine } = setup(
      {
        FETCHING: async () => {
          calls++;
          if (calls === 1) throw new Error("blip");
          return { next: "PREFILTERING" };
        },
      },
      { status: "FETCHING" },
    );
    await engine.tick("r1");
    expect(store.run.state.consecutiveErrors).toBe(1);
    await engine.tick("r1");
    expect(store.run.state.consecutiveErrors).toBe(0);
    expect(store.run.status).toBe("PREFILTERING");
  });

  it("fails immediately on a fatal error with its message", async () => {
    const { store, engine } = setup(
      {
        FETCHING: async () => {
          throw new FatalRunError("Jobbörse weg");
        },
      },
      { status: "FETCHING" },
    );
    await engine.tick("r1");
    expect(store.run).toMatchObject({ status: "FAILED", error: "Jobbörse weg" });
  });

  it("cost guard: ensureCostBudget stops the run", async () => {
    const { store, engine } = setup(
      {
        SCORING: async (ctx) => {
          await ctx.ensureCostBudget();
          return { next: "SELECTING" };
        },
      },
      { status: "SCORING", costUsd: 1.2 },
    );
    await engine.tick("r1");
    expect(store.run).toMatchObject({ status: "FAILED", error: "limit 1" });
  });

  it("cost guard: a run that went over budget during a step does not continue", async () => {
    const { store, engine } = setup(
      {
        SCORING: async () => {
          store.run.costUsd = 1.5;
          return { fraction: 0.5 };
        },
      },
      { status: "SCORING" },
    );
    expect(await engine.tick("r1")).toMatchObject({ status: "FAILED" });
    expect(store.run.error).toBe("limit 1");
    expect(new CostLimitError("x")).toBeInstanceOf(FatalRunError);
  });

  it("stops without overwriting when the run was cancelled meanwhile", async () => {
    const { store, engine } = setup(
      {
        FETCHING: async () => {
          store.run.status = "CANCELLED";
          return { next: "PREFILTERING" };
        },
      },
      { status: "FETCHING" },
    );
    expect(await engine.tick("r1")).toMatchObject({ status: "CANCELLED" });
    expect(store.run.status).toBe("CANCELLED");
  });

  it("does not start a step once the budget is spent", async () => {
    const clock = { t: 0 };
    let fetched = 0;
    const { store, engine } = setup(
      {
        EXPANDING: async () => {
          clock.t = 41_000;
          return { next: "FETCHING" };
        },
        FETCHING: async () => {
          fetched++;
          return {};
        },
      },
      { status: "EXPANDING" },
      clock,
    );
    await engine.tick("r1");
    expect(store.run.status).toBe("FETCHING");
    expect(fetched).toBe(0);
  });
});
