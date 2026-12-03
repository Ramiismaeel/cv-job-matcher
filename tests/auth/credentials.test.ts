import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import { verifyCredentials } from "@/lib/auth/credentials";

const users = [
  { username: "admin", passwordHash: bcrypt.hashSync("correct horse", 4) },
  { username: "Operator", passwordHash: bcrypt.hashSync("battery staple", 4) },
];

describe("verifyCredentials", () => {
  it("accepts valid credentials and returns the canonical username", async () => {
    expect(await verifyCredentials(users, "admin", "correct horse")).toBe("admin");
    expect(await verifyCredentials(users, "operator", "battery staple")).toBe("Operator");
  });

  it("rejects a wrong password", async () => {
    expect(await verifyCredentials(users, "admin", "battery staple")).toBeNull();
  });

  it("rejects an unknown user (still runs bcrypt)", async () => {
    const spy = (await import("vitest")).vi.spyOn(bcrypt, "compare");
    expect(await verifyCredentials(users, "mallory", "correct horse")).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
