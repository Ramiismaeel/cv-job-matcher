import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "@/lib/auth/redirect";

describe("safeRedirectPath", () => {
  it("allows same-origin paths", () => {
    expect(safeRedirectPath("/runs/abc?x=1")).toBe("/runs/abc?x=1");
  });
  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/login",
    "/api/x",
    "",
    42,
    null,
  ])("falls back for %s", (value) => {
    expect(safeRedirectPath(value)).toBe("/");
  });
});
