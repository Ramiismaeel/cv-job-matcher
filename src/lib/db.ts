import "server-only";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/env";

/** Local Postgres (development, CI) is reached over TCP; everything else via Neon. */
export function isLocalDatabase(url: string): boolean {
  try {
    return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

function createClient(): PrismaClient {
  const adapter = isLocalDatabase(env.DATABASE_URL)
    ? new PrismaPg({ connectionString: env.DATABASE_URL })
    : // Node 22+ ships a global WebSocket, which the Neon serverless driver uses.
      new PrismaNeon({ connectionString: env.DATABASE_URL });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function getClient(): PrismaClient {
  // One instance per process; cached on globalThis so dev hot reloads reuse it.
  globalForPrisma.prisma ??= createClient();
  return globalForPrisma.prisma;
}

/**
 * Lazily-created Prisma client. Importing this module never touches the
 * environment or the network (important for `next build`); the client is
 * created on first use.
 */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, key) {
    const client = getClient();
    const value: unknown = Reflect.get(client, key);
    return typeof value === "function"
      ? (value as (...args: unknown[]) => unknown).bind(client)
      : value;
  },
});
