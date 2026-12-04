import "server-only";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/env";
import { SESSION_COOKIE, sessionCookieOptions } from "./cookie";
import { signSession, verifySession, type SessionPayload } from "./jwt";

export async function createSessionCookie(username: string): Promise<void> {
  const token = await signSession(username, env.AUTH_SECRET);
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete({ name: SESSION_COOKIE, path: "/" });
}

/** Current session (validated signature, expiry and user still configured), or null. */
export async function getSession(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // The expiry check reads the current time. With Partial Prefetching the App Shell is
  // prerendered with cookies available, so wait for the real request before checking:
  // a prerendered "now" would be stale. Resolves immediately at request time.
  await io();
  const session = await verifySession(token, env.AUTH_SECRET);
  if (!session) return null;
  // A user removed from AUTH_USERS loses access immediately.
  const exists = env.AUTH_USERS.some(
    (u) => u.username.toLowerCase() === session.username.toLowerCase(),
  );
  return exists ? session : null;
}

/** For pages and Server Actions: redirects to /login when there is no session. */
export async function requireSession(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized");
    this.name = "UnauthorizedError";
  }
}

/** For Route Handlers: throws UnauthorizedError (mapped to 401 by `apiHandler`). */
export async function requireApiSession(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) throw new UnauthorizedError();
  return session;
}
