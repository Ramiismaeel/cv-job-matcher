import "server-only";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/env";

function createClient(): PrismaClient {
  // Node 22+ ships a global WebSocket, which the Neon serverless driver uses.
  const adapter = new PrismaNeon({ connectionString: env.DATABASE_URL });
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
