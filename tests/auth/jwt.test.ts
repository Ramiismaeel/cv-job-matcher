import { describe, expect, it } from "vitest";
import { SESSION_TTL_SECONDS, signSession, verifySession } from "@/lib/auth/jwt";

const secret = "s".repeat(40);

describe("session JWT", () => {
  it("round-trips the username", async () => {
    const token = await signSession("admin", secret);
    const session = await verifySession(token, secret);
    expect(session?.username).toBe("admin");
  });

  it("expires after 7 days", async () => {
    const issued = new Date("2026-01-01T00:00:00Z");
    const token = await signSession("admin", secret, issued);
    const justBefore = new Date(issued.getTime() + (SESSION_TTL_SECONDS - 60) * 1000);
    const after = new Date(issued.getTime() + (SESSION_TTL_SECONDS + 60) * 1000);
    expect(await verifySession(token, secret, justBefore)).not.toBeNull();
    expect(await verifySession(token, secret, after)).toBeNull();
  });

  it("rejects a wrong secret, a tampered token and garbage", async () => {
    const token = await signSession("admin", secret);
    expect(await verifySession(token, "x".repeat(40))).toBeNull();
    const [h, p, s] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: "root" })).toString("base64url");
    expect(await verifySession(`${h}.${forged}.${s}`, secret)).toBeNull();
    expect(await verifySession(`${h}.${p}.`, secret)).toBeNull();
    expect(await verifySession("not-a-jwt", secret)).toBeNull();
    expect(await verifySession(undefined, secret)).toBeNull();
  });

  it("rejects alg=none tokens", async () => {
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({ sub: "admin", exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString("base64url");
    expect(await verifySession(`${header}.${payload}.`, secret)).toBeNull();
  });
});
