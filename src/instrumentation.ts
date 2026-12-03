/**
 * Runs once when a Next.js server instance boots. Validating the environment here
 * makes a misconfigured deployment fail fast with a readable error instead of
 * failing on the first request that touches a missing variable.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getEnv } = await import("@/env");
    getEnv();
  }
}
