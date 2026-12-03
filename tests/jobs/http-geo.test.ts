import { describe, expect, it } from "vitest";
import { fetchWithRetry } from "@/lib/http";
import { haversineKm, isValidPoint } from "@/lib/jobs/geo";

function sequence(
  steps: Array<number | Error | { status: number; headers: Record<string, string> }>,
) {
  let calls = 0;
  const impl = (async () => {
    const step = steps[Math.min(calls++, steps.length - 1)]!;
    if (step instanceof Error) throw step;
    if (typeof step === "number") return new Response("", { status: step });
    return new Response("", { status: step.status, headers: step.headers });
  }) as typeof fetch;
  return { impl, count: () => calls };
}

describe("fetchWithRetry", () => {
  it("retries 5xx and network errors, then succeeds", async () => {
    const waits: number[] = [];
    const { impl, count } = sequence([503, new TypeError("fetch failed"), 200]);
    const res = await fetchWithRetry(
      "https://x.test",
      {},
      {
        fetchImpl: impl,
        sleep: async (ms) => void waits.push(ms),
        baseDelayMs: 100,
      },
    );
    expect(res.status).toBe(200);
    expect(count()).toBe(3);
    expect(waits).toHaveLength(2);
    expect(waits[0]).toBeGreaterThanOrEqual(75);
    expect(waits[1]).toBeGreaterThanOrEqual(150);
  });

  it("does not retry 4xx other than 408/425/429", async () => {
    const { impl, count } = sequence([404]);
    const res = await fetchWithRetry(
      "https://x.test",
      {},
      { fetchImpl: impl, sleep: async () => {} },
    );
    expect(res.status).toBe(404);
    expect(count()).toBe(1);
  });

  it("honours Retry-After, capped at maxDelayMs", async () => {
    const waits: number[] = [];
    const { impl } = sequence([{ status: 429, headers: { "retry-after": "60" } }, 200]);
    await fetchWithRetry(
      "https://x.test",
      {},
      {
        fetchImpl: impl,
        sleep: async (ms) => void waits.push(ms),
        maxDelayMs: 5000,
      },
    );
    expect(waits).toEqual([5000]);
  });

  it("returns the last response or throws the last error after the retries run out", async () => {
    const a = sequence([500]);
    const res = await fetchWithRetry(
      "https://x.test",
      {},
      {
        fetchImpl: a.impl,
        sleep: async () => {},
        retries: 2,
      },
    );
    expect(res.status).toBe(500);
    expect(a.count()).toBe(3);

    const b = sequence([new TypeError("down")]);
    await expect(
      fetchWithRetry(
        "https://x.test",
        {},
        { fetchImpl: b.impl, sleep: async () => {}, retries: 1 },
      ),
    ).rejects.toThrow("down");
  });
});

describe("haversineKm", () => {
  it("Göttingen → Kassel is about 38 km", () => {
    const d = haversineKm({ lat: 51.5413, lng: 9.9158 }, { lat: 51.3127, lng: 9.4797 });
    expect(d).toBeGreaterThan(36);
    expect(d).toBeLessThan(40);
  });
  it("is zero for the same point", () => {
    expect(haversineKm({ lat: 52, lng: 13 }, { lat: 52, lng: 13 })).toBe(0);
  });
});

describe("isValidPoint", () => {
  it("accepts real coordinates only", () => {
    expect(isValidPoint(51.5, 9.9)).toBe(true);
    expect(isValidPoint(91, 0)).toBe(false);
    expect(isValidPoint(undefined, 0)).toBe(false);
    expect(isValidPoint(Number.NaN, 0)).toBe(false);
  });
});
