import { z } from "zod";

/**
 * Environment schema. Kept free of `server-only` so it can be unit-tested and
 * reused by scripts; `src/env.ts` is the server-side entry point.
 */

const bcryptHash = z
  .string()
  .regex(
    /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/,
    "must be a bcrypt hash (use `pnpm hash-password`)",
  );

export const authUserSchema = z.object({
  username: z.string().min(1).max(64),
  passwordHash: bcryptHash,
});
export type AuthUser = z.infer<typeof authUserSchema>;

const authUsers = z
  .string()
  .transform((value, ctx) => {
    try {
      // Hashes are written as `\$2b\$12\$…` in .env: Next.js expands `$name` there and
      // would mangle a bare hash, while Node's --env-file and dotenv keep the backslashes.
      // `\$` is never valid JSON, so unescaping it here gives every loader the same value.
      return JSON.parse(value.replaceAll("\\$", "$")) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "must be valid JSON" });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .array(authUserSchema)
      .min(1, "define at least one user")
      .refine(
        (users) => new Set(users.map((u) => u.username.toLowerCase())).size === users.length,
        "usernames must be unique",
      ),
  );

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined));

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  DATABASE_URL: z.url(),
  DIRECT_URL: z.url().optional(),

  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1),

  ANTHROPIC_API_KEY: z.string().min(1),
  CLAUDE_MODEL_FAST: z.string().min(1).default("claude-haiku-5-5"),
  CLAUDE_MODEL_WRITER: z.string().min(1).default("claude-haiku-5-5"),
  MAX_COST_PER_RUN_USD: z.coerce.number().positive().default(0.75),
  /** Optional monthly AI budget; the header then shows how much of it is left. */
  AI_MONTHLY_BUDGET_USD: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.coerce.number().positive().optional(),
  ),

  AUTH_SECRET: z.string().min(32, "must be at least 32 characters (use `openssl rand -base64 48`)"),
  AUTH_USERS: authUsers,

  APP_TIMEZONE: z.string().min(1).default("Europe/Berlin"),
  RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(30),

  // BA Jobsuche API versions (as of 2026-12: search works on v6, details on v4).
  BA_SEARCH_API_VERSION: z.enum(["v4", "v6"]).default("v6"),
  BA_DETAILS_API_VERSION: z.enum(["v4", "v6"]).default("v4"),
  SOURCE_ARBEITNOW_ENABLED: z.stringbool().default(false),
  ADZUNA_APP_ID: optionalString,
  ADZUNA_APP_KEY: optionalString,
  JOOBLE_API_KEY: optionalString,

  CRON_SECRET: z.string().min(16, "must be at least 16 characters"),
});

export type Env = z.infer<typeof envSchema>;

/** Parse an env-like record; throws one readable error listing every problem. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => {
      const key = issue.path.join(".") || "(root)";
      // Never echo values: they may be secrets.
      return `  - ${key}: ${issue.message}`;
    });
    throw new Error(`Invalid environment configuration:\n${lines.join("\n")}\nSee .env.example.`);
  }
  return result.data;
}
