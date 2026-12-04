# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Private operator web app: upload a candidate's CV (PDF) → Claude extracts an editable profile →
search German job sources (city + radius) → Claude scores jobs → Claude writes a German
Anschreiben per selected job → operator reviews → ZIP (overview PDF, CSV, letter PDFs) in R2.
Stack: Next.js 16 App Router, React 19, TS 6 strict, Tailwind 4 + shadcn/ui, Prisma 7 + Neon
Postgres, Cloudflare R2, Anthropic SDK, `@react-pdf/renderer`, `fflate`, Zod 4, TanStack Query,
Vitest. Hosted on Vercel (`fra1`).

**Read `AGENTS.md` first**: this Next.js version differs from training data — check
`node_modules/next/dist/docs/` before writing Next code. Notably `src/proxy.ts` replaces
`middleware.ts`, and Cache Components + Partial Prefetching are on (DB/session reads stream
behind `<Suspense>`).

`docs/ARCHITECTURE.md` describes the flow in depth; `docs/DECISIONS.md` records every default
and why (numbered by phase, e.g. "4.2") — consult and append to it when changing a default.

## Commands

pnpm 10, Node ≥ 22.

```bash
pnpm dev                    # http://localhost:3000
pnpm check                  # typecheck + lint + test — run before every commit
pnpm typecheck              # next typegen && tsc --noEmit
pnpm lint                   # eslint, --max-warnings=0
pnpm test                   # vitest run
pnpm vitest run tests/runs/engine.test.ts      # single file
pnpm vitest run -t "name of test"              # single test by name
pnpm format                 # prettier (with tailwind plugin)
pnpm db:migrate             # create/apply a migration (dev)
pnpm db:deploy              # apply migrations (uses DIRECT_URL)
pnpm simulate:run           # full pipeline on the CLI: real job sources + DB, fake Claude
                            #   (--real-claude for real calls, --package to also build the ZIP)
pnpm smoke:ba / smoke:sources / probe:r2 / probe:anthropic   # live checks of external services
```

Prisma client is generated into `src/generated/prisma` (git-ignored) on `postinstall`/`build`;
run `pnpm db:generate` after schema changes. Runtime uses `DATABASE_URL` (Neon pooled; a
`localhost` URL switches to the plain `pg` adapter), the Prisma CLI uses `DIRECT_URL`
(`prisma.config.ts`).

CLI scripts in `scripts/` run with `tsx --require ./scripts/server-only-shim.cjs` so they can
import `server-only` modules.

## Testing conventions

- Tests live in `tests/**` (mirroring `src/lib` areas); `src/**/*.test.ts` is also picked up.
- `tests/setup/env.ts` injects a fake environment; **no test may reach the network**.
  `server-only` is aliased to a no-op stub.
- Job source adapters are tested against fixtures in `tests/fixtures/<source>/` (BA fixtures
  are real public responses; refresh with `pnpm smoke:ba --save-fixtures`). Claude is faked
  with `tests/helpers/fake-anthropic.ts`.
- Core logic is written with injected dependencies (store, clock, LLM client, R2) precisely
  so it can be unit-tested without Prisma/network — keep it that way.

## Architecture

- `src/app` is thin (pages, Server Actions, Route Handlers) and delegates to `src/lib`.
  Route Handlers wrap with `apiHandler()` from `src/lib/api.ts` (session check + uniform
  error mapping: `HttpError`, `ZodError` → 400, else 500). Pages/Server Actions call
  `requireSession()`. `proxy.ts` is a first gate only (pages → `/login`, `/api/*` → 401;
  `/api/cron/*` excluded and protected by `CRON_SECRET`).
- Auth: no signup; operators come from the `AUTH_USERS` env JSON (bcrypt hashes,
  `pnpm hash-password`). Session = HS256 JWT cookie (`jose`).
- Env: Zod schema in `src/lib/env-schema.ts`, lazy accessor `src/env.ts`, validated at boot in
  `src/instrumentation.ts`. Add new variables there and to `.env.example`. `db` and the R2
  client are created lazily.
- `config/` (`@config/*` alias): non-secret tunables — `pipeline.ts` (tick budget, limits,
  batch sizes) and `scoring.ts` (weights). Change limits there, not in step code.
- `src/i18n/de.ts`: every UI string is German and lives here (`t`, `format`). Don't hardcode
  UI text in components.

### Search run: resumable tick engine

The core of the app (`src/lib/runs/`). A `SearchRun` moves through
`QUEUED → EXPANDING → FETCHING → PREFILTERING → ENRICHING → SCORING → SELECTING → WRITING → REVIEW → PACKAGING → DONE`
(plus `FAILED`, `CANCELLED`). There is no background queue: the open run page
(`runs/[id]/run-monitor.tsx`) polls `GET /api/runs/[id]` and calls `POST /api/runs/[id]/tick`
back to back. Closing the page pauses the run.

- `engine.ts` is generic: takes a per-run DB lock (75 s, longer than the 60 s `maxDuration`),
  runs step handlers until the 40 s budget is used, persists `status`/`progress`/resumable
  `state` (`SearchRun.state`, Zod schema in `state.ts`), handles retries (5 s, 20 s, then
  FAILED), non-retryable errors, and the cost guard. It knows nothing about Prisma or Claude —
  `RunStore` (`store.ts`) and `steps/*` are injected by `runner.ts`.
- Each step handler does small bounded units, returns `{ next }` when done or `{}` to continue
  next tick, and must be idempotent. Status writes are conditional on the status the tick
  started from (so a concurrent cancel is never overwritten). LLM rounds start only if enough
  budget remains.
- PACKAGING renders PDFs (`src/lib/package/`, Noto Sans from `assets/fonts/`, shipped via
  `outputFileTracingIncludes`) and zips to R2 `runs/{runId}/`; failure returns to REVIEW.

### Claude calls

All go through `src/lib/llm/structured.ts`: structured JSON output from a Zod schema, Zod
validation, one retry with the validation errors, usage → cost (`pricing.ts`) → `LlmUsage` row
and atomic `SearchRun.costUsd` increment (checked against `MAX_COST_PER_RUN_USD`).
Code outside `src/lib/llm/providers/` uses only the provider-neutral `LlmClient` and types
from `llm/types.ts` — never import `@anthropic-ai/sdk` elsewhere. `llm/client.ts` picks the
provider; Claude's per-purpose model/thinking/effort rules are in
`providers/anthropic-tuning.ts`. An in-process limiter caps concurrency. Prompts treat CV/job text as data inside delimiter tags (delimiters stripped from
input), and contact data is never sent in scoring/letter prompts. Letters: Claude writes only
the paragraphs; subject, salutation, closing are built in code (`letters/content.ts`), and
content checks (`letters/generate.ts`) trigger the retry.

### Job sources

Adapters in `src/lib/jobs/sources/` implement `JobSource` (`jobs/types.ts`). BA
(Bundesagentur, always on), Arbeitnow and Adzuna (env-enabled). All mapping of a source's raw
shapes stays inside its adapter and is fixture-tested. Jobs are cached by `(source, sourceId)`
for 24 h (`cache.ts`); cross-source dedupe in `dedupe.ts`. HTTP via `fetchWithRetry` in
`src/lib/http.ts`. No scraping of other sites.

### Storage and retention

R2 keys: `cvs/{candidateId}/…` (browser uploads directly via presigned PUT signing type and
size) and `runs/{runId}/…` (ZIP, downloaded via 303 → presigned GET). Personal data lives only
in Postgres and R2; **logs (`src/lib/logger.ts`) carry ids/statuses/counts, never names, CV
text or letters**. `src/lib/retention/cleanup.ts` (injected store) implements candidate
deletion and the daily `GET /api/cron/cleanup` sweep (`vercel.json`).

## Code style

- TS `strict` + `noUncheckedIndexedAccess` + `noImplicitOverride`; `no-explicit-any` is an
  ESLint error; lint fails on any warning.
- Server modules import `"server-only"`.
- Path aliases: `@/*` → `src/*`, `@config/*` → `config/*`.
