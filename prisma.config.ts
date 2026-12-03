// Prisma CLI configuration (Prisma 7). The CLI (migrate, studio) talks to the
// Neon *direct* (non-pooled) endpoint; the app runtime uses the pooled
// DATABASE_URL through the Neon driver adapter (src/lib/db.ts).
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // `prisma generate` does not need a database, so do not throw when unset
    // (e.g. CI or the Vercel install step). `migrate` fails loudly without it.
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
