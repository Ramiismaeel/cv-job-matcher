import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { SESSION_COOKIE } from "@/lib/auth/cookie";
import { signSession } from "@/lib/auth/jwt";
import { proxy } from "@/proxy";

function request(path: string, token?: string): NextRequest {
  const headers = new Headers();
  if (token) headers.set("cookie", `${SESSION_COOKIE}=${token}`);
  return new NextRequest(new URL(path, "http://localhost:3000"), { headers });
}

describe("proxy", () => {
  it("redirects anonymous page requests to /login with next", async () => {
    const res = await proxy(request("/runs/abc?tab=1"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fruns%2Fabc%3Ftab%3D1",
    );
  });

  it("returns 401 JSON for anonymous API requests", async () => {
    const res = await proxy(request("/api/runs/abc"));
    expect(res.status).toBe(401);
  });

  it("lets authenticated requests through and bounces them away from /login", async () => {
    const token = await signSession("admin", process.env.AUTH_SECRET ?? "");
    expect((await proxy(request("/", token))).headers.get("x-middleware-next")).toBe("1");
    const res = await proxy(request("/login", token));
    expect(res.headers.get("location")).toBe("http://localhost:3000/");
  });

  it("shows /login to anonymous users and rejects forged cookies", async () => {
    expect((await proxy(request("/login"))).headers.get("x-middleware-next")).toBe("1");
    const forged = await signSession("admin", "z".repeat(40));
    expect((await proxy(request("/", forged))).status).toBe(307);
  });
});
