import { jwtVerify, SignJWT, errors } from "jose";

/**
 * Session tokens: HS256 JWTs signed with AUTH_SECRET. No `server-only` import
 * on purpose, so the Proxy can verify tokens too; the secret is always passed in.
 */

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const ISSUER = "cv-job-matcher";
const AUDIENCE = "cv-job-matcher:operator";

export interface SessionPayload {
  username: string;
  /** Expiry as UNIX seconds. */
  expiresAt: number;
}

function key(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function signSession(
  username: string,
  secret: string,
  now: Date = new Date(),
): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(username)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(iat)
    .setExpirationTime(iat + SESSION_TTL_SECONDS)
    .sign(key(secret));
}

/** Returns the session, or null for a missing/invalid/expired/tampered token. */
export async function verifySession(
  token: string | undefined,
  secret: string,
  now: Date = new Date(),
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      algorithms: ["HS256"],
      issuer: ISSUER,
      audience: AUDIENCE,
      currentDate: now,
    });
    if (typeof payload.sub !== "string" || payload.sub === "" || typeof payload.exp !== "number") {
      return null;
    }
    return { username: payload.sub, expiresAt: payload.exp };
  } catch (error) {
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}
