import { createHmac } from "node:crypto";

export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

/** Storage port, so the policy is testable without a database. */
export interface LoginAttemptStore {
  countFailuresSince(ipKey: string, since: Date): Promise<number>;
  record(ipKey: string, success: boolean): Promise<void>;
}

/**
 * IPs are personal data (GDPR), so only a keyed hash is stored. The HMAC key is
 * the app secret, so the hashes cannot be reversed with a rainbow table.
 */
export function hashIp(ip: string, secret: string): string {
  return createHmac("sha256", secret).update(ip).digest("hex").slice(0, 32);
}

export async function isLoginBlocked(
  store: LoginAttemptStore,
  ipKey: string,
  now: Date = new Date(),
): Promise<boolean> {
  const failures = await store.countFailuresSince(ipKey, new Date(now.getTime() - LOGIN_WINDOW_MS));
  return failures >= LOGIN_MAX_FAILURES;
}

/** Best-effort client IP: Vercel overwrites x-forwarded-for with the real client IP. */
export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}
