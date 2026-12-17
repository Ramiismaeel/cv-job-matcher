import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env-schema";

const base = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  R2_ACCOUNT_ID: "a",
  R2_ACCESS_KEY_ID: "b",
  R2_SECRET_ACCESS_KEY: "c",
  R2_BUCKET: "d",
  ANTHROPIC_API_KEY: "k",
  AUTH_SECRET: "x".repeat(32),
  AUTH_USERS: process.env.AUTH_USERS,
  CRON_SECRET: "y".repeat(16),
};

describe("parseEnv", () => {
  it("applies defaults", () => {
    const env = parseEnv(base);
    expect(env.CLAUDE_MODEL_FAST).toBe("claude-haiku-5-5");
    expect(env.CLAUDE_MODEL_WRITER).toBe("claude-haiku-5-5");
    expect(env.MAX_COST_PER_RUN_USD).toBe(0.75);
    expect(env.AI_MONTHLY_BUDGET_USD).toBeUndefined();
    expect(env.RETENTION_DAYS).toBe(30);
    expect(env.APP_TIMEZONE).toBe("Europe/Berlin");
    expect(env.SOURCE_ARBEITNOW_ENABLED).toBe(false);
    expect(env.ADZUNA_APP_ID).toBeUndefined();
    expect(env.AUTH_USERS[0]?.username).toBe("admin");
  });

  it("parses booleans, numbers and blank optionals", () => {
    const env = parseEnv({
      ...base,
      SOURCE_ARBEITNOW_ENABLED: "true",
      MAX_COST_PER_RUN_USD: "1.5",
      ADZUNA_APP_ID: "  ",
    });
    expect(env.SOURCE_ARBEITNOW_ENABLED).toBe(true);
    expect(env.MAX_COST_PER_RUN_USD).toBe(1.5);
    expect(env.ADZUNA_APP_ID).toBeUndefined();
  });

  it("parses the optional monthly AI budget", () => {
    expect(parseEnv({ ...base, AI_MONTHLY_BUDGET_USD: "25" }).AI_MONTHLY_BUDGET_USD).toBe(25);
    expect(parseEnv({ ...base, AI_MONTHLY_BUDGET_USD: " " }).AI_MONTHLY_BUDGET_USD).toBeUndefined();
    expect(() => parseEnv({ ...base, AI_MONTHLY_BUDGET_USD: "-1" })).toThrow();
  });

  it("lists every problem without echoing secret values", () => {
    const run = () =>
      parseEnv({
        ...base,
        AUTH_SECRET: "short-secret-value",
        AUTH_USERS: "not json",
        R2_BUCKET: "",
      });
    expect(run).toThrowError(/AUTH_SECRET/);
    expect(run).toThrowError(/AUTH_USERS: must be valid JSON/);
    expect(run).toThrowError(/R2_BUCKET/);
    expect(run).not.toThrowError(/short-secret-value/);
  });

  it("rejects non-bcrypt password hashes and duplicate users", () => {
    expect(() =>
      parseEnv({ ...base, AUTH_USERS: JSON.stringify([{ username: "a", passwordHash: "plain" }]) }),
    ).toThrowError(/bcrypt/);
    const hash = JSON.parse(base.AUTH_USERS ?? "[]")[0].passwordHash as string;
    expect(() =>
      parseEnv({
        ...base,
        AUTH_USERS: JSON.stringify([
          { username: "Admin", passwordHash: hash },
          { username: "admin", passwordHash: hash },
        ]),
      }),
    ).toThrowError(/unique/);
  });

  it("accepts password hashes written with escaped dollar signs", () => {
    const hash = JSON.parse(base.AUTH_USERS ?? "[]")[0].passwordHash as string;
    const escaped = `[{"username":"admin","passwordHash":"${hash.replaceAll("$", "\\$")}"}]`;
    const env = parseEnv({ ...base, AUTH_USERS: escaped });
    expect(env.AUTH_USERS[0]?.passwordHash).toBe(hash);
  });
});
