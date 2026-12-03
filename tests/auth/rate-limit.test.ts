import { describe, expect, it } from "vitest";
import {
  clientIpFromHeaders,
  hashIp,
  isLoginBlocked,
  LOGIN_WINDOW_MS,
  type LoginAttemptStore,
} from "@/lib/auth/rate-limit";

function memoryStore(): LoginAttemptStore & { rows: { ip: string; success: boolean; at: Date }[] } {
  const rows: { ip: string; success: boolean; at: Date }[] = [];
  return {
    rows,
    countFailuresSince: async (ip, since) =>
      rows.filter((r) => r.ip === ip && !r.success && r.at >= since).length,
    record: async (ip, success) => {
      rows.push({ ip, success, at: new Date() });
    },
  };
}

describe("login rate limit", () => {
  it("blocks after 5 failures within 15 minutes, per IP", async () => {
    const store = memoryStore();
    for (let i = 0; i < 4; i++) await store.record("ip-a", false);
    expect(await isLoginBlocked(store, "ip-a")).toBe(false);
    await store.record("ip-a", false);
    expect(await isLoginBlocked(store, "ip-a")).toBe(true);
    expect(await isLoginBlocked(store, "ip-b")).toBe(false);
  });

  it("forgets failures older than the window", async () => {
    const store = memoryStore();
    for (let i = 0; i < 5; i++) await store.record("ip-a", false);
    const later = new Date(Date.now() + LOGIN_WINDOW_MS + 1000);
    expect(await isLoginBlocked(store, "ip-a", later)).toBe(false);
  });

  it("hashes IPs with a key and reads the forwarded client IP", () => {
    expect(hashIp("1.2.3.4", "k1")).not.toBe(hashIp("1.2.3.4", "k2"));
    expect(hashIp("1.2.3.4", "k1")).toHaveLength(32);
    const headers = new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" });
    expect(clientIpFromHeaders(headers)).toBe("203.0.113.7");
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIpFromHeaders(new Headers())).toBe("unknown");
  });
});
