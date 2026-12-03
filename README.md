# CV → German Job Matcher & Anschreiben Generator

A private web app for operators: upload a candidate's CV (PDF), get a prefilled and
editable profile, find matching jobs in Germany (city + radius), score them against the CV
with Claude, generate a German Anschreiben for each selected job, review it, and download
a ZIP with an overview and one Anschreiben PDF per job.

Stack: Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4 + shadcn/ui,
Prisma 7 + Neon Postgres, Cloudflare R2, Anthropic Claude API, `@react-pdf/renderer`,
`fflate`, Zod, TanStack Query, Vitest. Hosted on Vercel.

> Status: under construction. This README is extended at the end of every phase and
> finished (including the full deployment guide) in phase 7.

## Prerequisites

- Node.js ≥ 22 (24 LTS recommended) and pnpm 10 (`corepack enable`)
- A Neon Postgres project, a Cloudflare R2 bucket, an Anthropic API key

## Local setup

```bash
pnpm install
cp .env.example .env      # fill in every value, see comments in the file
pnpm db:deploy            # applies prisma/migrations to your Neon database (uses DIRECT_URL)
pnpm dev                  # http://localhost:3000
```

### Local Postgres instead of Neon (optional)

A `DATABASE_URL` pointing to `localhost` uses a plain Postgres connection, which is handy for
development and for trying the pipeline:

```bash
createdb cvjm   # any local Postgres 15+
# .env: DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/cvjm (DIRECT_URL the same)
pnpm db:deploy
pnpm simulate:run   # full pipeline with real job data and a fake Claude (no API key, no cost)
```

## Cloudflare R2: CORS (needed for the CV upload)

Browsers upload CVs directly to R2 using a presigned URL, so the bucket needs a CORS rule
(R2 → bucket → Settings → CORS policy). Add your production domain next to localhost:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "https://your-app.vercel.app"],
    "AllowedMethods": ["PUT", "GET"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

## Operators (login)

There is no signup. Operators are defined in `AUTH_USERS` (a JSON array of
`{ "username", "passwordHash" }`). Create a hash with:

```bash
pnpm hash-password
```

After 5 failed logins from one IP within 15 minutes, further attempts are refused until the
window has passed.

## Scripts

| Script                                     | What it does                                                                                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                 | Start the dev server                                                                                                                                    |
| `pnpm build` / `pnpm start`                | Production build / serve                                                                                                                                |
| `pnpm check`                               | Typecheck + lint + tests (run before every commit)                                                                                                      |
| `pnpm typecheck`, `pnpm lint`, `pnpm test` | Individually                                                                                                                                            |
| `pnpm format`                              | Prettier                                                                                                                                                |
| `pnpm db:migrate`                          | Create/apply a migration in development                                                                                                                 |
| `pnpm db:deploy`                           | Apply migrations in production                                                                                                                          |
| `pnpm db:studio`                           | Prisma Studio                                                                                                                                           |
| `pnpm probe:r2`                            | End-to-end check of the R2 credentials (presigned PUT/GET, delete)                                                                                      |
| `pnpm probe:anthropic`                     | Real CV extraction call with a synthetic CV; saves the response as a fixture                                                                            |
| `pnpm simulate:run`                        | Full search pipeline on the CLI (real job sources + DB; fake Claude unless `-- --real-claude`; `-- --package` also builds the ZIP into the temp folder) |
| `pnpm smoke:ba`                            | Live Bundesagentur search + details (`-- --query "Koch" --city Kassel --radius 50`, `--save-fixtures`)                                                  |

## Documentation

- [`docs/DECISIONS.md`](docs/DECISIONS.md): defaults chosen and why
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): how the pieces fit together
