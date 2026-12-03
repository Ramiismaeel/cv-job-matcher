import { describe, expect, it } from "vitest";
import { createLimiter } from "@/lib/concurrency";

describe("createLimiter", () => {
  it("never runs more than `max` tasks at once and preserves results", async () => {
    const limit = createLimiter(2);
    let active = 0;
    let peak = 0;
    const results = await Promise.all(
      Array.from({ length: 7 }, (_, i) =>
        limit(async () => {
          active++;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, 5));
          active--;
          return i * 2;
        }),
      ),
    );
    expect(peak).toBe(2);
    expect(results).toEqual([0, 2, 4, 6, 8, 10, 12]);
  });

  it("keeps going after a rejected task", async () => {
    const limit = createLimiter(1);
    await expect(limit(() => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    await expect(limit(async () => "ok")).resolves.toBe("ok");
  });
});
