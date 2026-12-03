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

## Search run (spec §6)

```
QUEUED → EXPANDING → FETCHING → PREFILTERING → ENRICHING → SCORING → SELECTING → WRITING → REVIEW → PACKAGING → DONE
                                         (any step) → FAILED      (operator) → CANCELLED
```

- **Driver.** The run page (`run-monitor.tsx`) polls `GET /api/runs/[id]` every 2 s and calls
  `POST /api/runs/[id]/tick` back to back while the run is active. Closing the page pauses the
  run; reopening resumes it. REVIEW waits for the operator.
- **Engine** (`src/lib/runs/engine.ts`): takes the per-run lock, runs step handlers until the
  40 s budget is used, saves `status`, `progress`, `stepDetail` and the resumable `state`
  (`SearchRun.state`, schema in `state.ts`), applies retries, fatal errors and the cost guard,
  and releases the lock. It knows nothing about Prisma or Claude: `RunStore` (`store.ts`) and
  the step handlers (`steps/`) are injected by `runner.ts`.
- **Steps** (`src/lib/runs/steps/`): each handler does bounded units of work and returns
  `{ next }` when its step is complete, or `{}` to continue next tick.

| Step         | Work                                                                      | Data                                                              |
| ------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| EXPANDING    | Claude (fast): 3–5 German queries                                         | `state.queries`                                                   |
| FETCHING     | queries × enabled sources, paged, until 150 unique jobs                   | `Job` (cache), `Match` rows, `state.fetch` cursor, `state.origin` |
| PREFILTERING | keyword score, top min(4 × wanted, 60)                                    | `Match.prefilterScore`, `shortlisted`                             |
| ENRICHING    | details for the shortlist (24 h cache)                                    | `Job` description, apply route, contact, reference                |
| SCORING      | Claude (fast), 4 jobs per call, 3 calls per round; score computed in code | `Match.score`, `subScores`, `reasons`, …                          |
| SELECTING    | best ≥ threshold up to wanted                                             | `Match.selected`, `position`                                      |
| WRITING      | Claude (writer): paragraphs per selected job; frame set in code           | `Letter.content`                                                  |
| PACKAGING    | after "ZIP erstellen": PDFs + CSV → ZIP → R2; on failure back to REVIEW   | `SearchRun.zipFileKey`                                            |

## Letters

`src/lib/letters/`: `content.ts` (stored shape, salutation/subject rules, plain text for a
future email body), `generate.ts` (prompt, content checks, `generateLetter`), `service.ts`
(write/regenerate for a match, operator edit). The review endpoints are
`PUT|POST /api/runs/[id]/matches/[matchId]/letter`.

## Package (spec §10)

`src/lib/package/`: `service.ts` loads the selected matches with letters (`loadPackageInput`)
and handles REVIEW → PACKAGING and DONE → REVIEW; `build.ts` renders `00_Uebersicht.pdf`
(`overview-pdf.tsx`), `Uebersicht.csv` (`csv.ts`) and `Anschreiben/NN_Firma_Stelle.pdf`
(`letter-pdf.tsx`) and zips them with `fflate`; `names.ts` builds file names and the German
place/date line. The step `steps/packaging.ts` uploads the ZIP to `runs/{runId}/` and
records its key; `GET /api/runs/[id]/download` redirects to a presigned GET (1 h).

## Job sources

Adapters in `src/lib/jobs/sources/` implement `JobSource` (`types.ts`): `search` returns a page
(`jobs`, `total`, `origin`, `hasMore`), `getDetails` the full ad with the apply route. All
mapping of a source's raw shapes stays in its adapter and is covered by fixture tests.
`cache.ts` stores jobs by `(source, sourceId)` and reuses rows younger than 24 h.

## Claude usage and cost

`src/lib/llm/structured.ts` makes every call: structured JSON output from a Zod schema, Zod
validation, one retry with the validation errors, usage → cost (`pricing.ts`) → `LlmUsage` row
and atomic `SearchRun.costUsd` increment. Per-purpose model settings are in `models.ts`.
