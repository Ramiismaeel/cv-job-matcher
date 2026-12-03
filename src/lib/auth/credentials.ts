import { createHash, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import type { AuthUser } from "@/lib/env-schema";

// Valid bcrypt hash of a random string. Compared against when the username is
// unknown, so a wrong username costs the same time as a wrong password.
const DUMMY_HASH = "$2b$12$1bJSiL0QjdsohLDZWrrq0ektg16uDYxovqZ/SlD6DzxzK1vRdlfim";

function digest(value: string): Buffer {
  return createHash("sha256").update(value.normalize("NFKC").toLowerCase()).digest();
}

/**
 * Checks credentials in (near) constant time: scans every user without an early
 * exit, compares usernames via fixed-length digests, and always runs bcrypt.
 * Returns the canonical username on success.
 */
export async function verifyCredentials(
  users: readonly AuthUser[],
  username: string,
  password: string,
): Promise<string | null> {
  const wanted = digest(username);
  let match: AuthUser | undefined;
  for (const user of users) {
    if (timingSafeEqual(digest(user.username), wanted) && !match) match = user;
  }
  const ok = await bcrypt.compare(password, match?.passwordHash ?? DUMMY_HASH);
  return ok && match ? match.username : null;
}
