import { SESSION_TTL_SECONDS } from "./jwt";

const isProd = process.env.NODE_ENV === "production";

/**
 * `__Host-` prefix in production: the browser then requires Secure, Path=/ and no
 * Domain attribute, so the cookie cannot be set or overwritten by a subdomain.
 */
export const SESSION_COOKIE = isProd ? "__Host-cvjm_session" : "cvjm_session";

export const sessionCookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};
