import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SessionModule from "@/lib/auth/session";

let loggedIn = true;
const presignPut = vi.fn(async () => "https://r2.example/signed");

vi.mock("@/lib/auth/session", async () => {
  const actual = await vi.importActual<typeof SessionModule>("@/lib/auth/session");
  return {
    ...actual,
    requireApiSession: async () => {
      if (!loggedIn) throw new actual.UnauthorizedError();
      return { username: "admin", expiresAt: 0 };
    },
  };
});
vi.mock("@/lib/candidates/service", () => ({
  createCandidateForUpload: async () => ({ id: "cand_1", cvFileKey: "cvs/cand_1/x.pdf" }),
}));
vi.mock("@/lib/r2", () => ({ presignPut: (...args: unknown[]) => presignPut(...(args as [])) }));

const { POST } = await import("@/app/api/uploads/cv/route");

const post = (body: unknown) =>
  POST(
    new Request("http://localhost/api/uploads/cv", { method: "POST", body: JSON.stringify(body) }),
    {},
  );

describe("POST /api/uploads/cv", () => {
  beforeEach(() => {
    loggedIn = true;
    presignPut.mockClear();
  });

  it("returns a presigned URL bound to type and exact size", async () => {
    const res = await post({ contentType: "application/pdf", size: 12345 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      candidateId: "cand_1",
      uploadUrl: "https://r2.example/signed",
    });
    expect(presignPut).toHaveBeenCalledWith({
      key: "cvs/cand_1/x.pdf",
      contentType: "application/pdf",
      contentLength: 12345,
    });
  });

  it("rejects other content types and files over 10 MB", async () => {
    const wrongType = await post({ contentType: "application/msword", size: 100 });
    expect(wrongType.status).toBe(400);
    expect((await wrongType.json()).issues[0].message).toMatch(/PDF/);
    const tooBig = await post({ contentType: "application/pdf", size: 10 * 1024 * 1024 + 1 });
    expect(tooBig.status).toBe(400);
    expect(presignPut).not.toHaveBeenCalled();
  });

  it("requires a session even without the proxy", async () => {
    loggedIn = false;
    const res = await post({ contentType: "application/pdf", size: 100 });
    expect(res.status).toBe(401);
  });
});
