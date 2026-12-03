# Architecture

This file is filled in phase by phase. The final version describes the request flow,
the runner state machine, job source adapters, LLM usage and cost tracking, and the
v2 extension points (an `Application` table and an `EmailProvider` interface).

## Layers

- `src/app`: routes (pages, Server Actions, Route Handlers). Thin; delegates to `src/lib`.
- `src/lib`: domain and infrastructure (auth, db, r2, llm, cv, jobs, matching, runner, letters, package).
- `src/i18n`: every UI string (German).
- `config/`: tunables that are not secrets (scoring weights).
- `prisma/`: schema and migrations.
