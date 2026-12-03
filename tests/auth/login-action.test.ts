import { beforeEach, describe, expect, it, vi } from "vitest";

const rows: { ip: string; success: boolean }[] = [];
const createSessionCookie = vi.fn();

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/auth/login-store", () => ({
  prismaLoginAttemptStore: {
    countFailuresSince: async (ip: string) => rows.filter((r) => r.ip === ip && !r.success).length,
    record: async (ip: string, success: boolean) => {
      rows.push({ ip, success });
    },
  },
}));
vi.mock("@/lib/auth/session", () => ({
  createSessionCookie: (u: string) => createSessionCookie(u),
  clearSessionCookie: vi.fn(),
}));

const { loginAction } = await import("@/app/login/actions");

function form(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

describe("loginAction", () => {
  beforeEach(() => {
    rows.length = 0;
    createSessionCookie.mockReset();
  });

  it("logs in and redirects to a safe next path", async () => {
    await expect(
      loginAction({}, form({ username: "admin", password: "correct horse", next: "/runs/1" })),
    ).rejects.toThrow("REDIRECT:/runs/1");
    expect(createSessionCookie).toHaveBeenCalledWith("admin");
    expect(rows).toEqual([expect.objectContaining({ success: true })]);
    // Only a hash of the IP is stored.
    expect(rows[0]?.ip).not.toContain("203.0.113.9");
  });

  it("ignores an unsafe next path", async () => {
    await expect(
      loginAction(
        {},
        form({ username: "admin", password: "correct horse", next: "//evil.example" }),
      ),
    ).rejects.toThrow("REDIRECT:/");
  });

  it("rejects wrong credentials, then blocks after 5 failures", async () => {
    for (let i = 0; i < 5; i++) {
      const state = await loginAction({}, form({ username: "admin", password: "nope" }));
      expect(state.error).toMatch(/falsch/);
    }
    const blocked = await loginAction({}, form({ username: "admin", password: "correct horse" }));
    expect(blocked.error).toMatch(/Zu viele/);
    expect(createSessionCookie).not.toHaveBeenCalled();
  });

  it("validates missing fields", async () => {
    const state = await loginAction({}, form({ username: "", password: "" }));
    expect(state.error).toMatch(/eingeben/);
    expect(rows).toHaveLength(0);
  });
});
