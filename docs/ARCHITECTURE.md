# Architecture

Request flow, the run state machine, job source adapters, Claude usage and cost tracking,
data retention, and the v2 extension points (an `Application` table and an `EmailProvider`
interface). Decisions and their reasons are in [`DECISIONS.md`](DECISIONS.md).

## Request flow

```
Browser ──login──▶ proxy.ts (session cookie) ──▶ pages / Route Handlers ──▶ src/lib/*
   │                                                   │
   ├─ CV PDF ──presigned PUT──▶ R2 (cvs/{candidateId}/)│
   ├─ POST /api/candidates/[id]/extract ──────────────▶ Claude (CV → profile) ──▶ Postgres
   ├─ form → Server Action ──▶ SearchRun (QUEUED)
   ├─ run page: poll GET /api/runs/[id], loop POST /api/runs/[id]/tick ──▶ engine ──▶ BA / Arbeitnow / Adzuna / Jooble, Claude
   ├─ review: PATCH matches, PUT/POST letter, POST package
   └─ "Herunterladen" ──▶ 303 presigned GET ──▶ R2 (runs/{runId}/…zip)
Vercel Cron (daily) ──Bearer CRON_SECRET──▶ GET /api/cron/cleanup
```

## Layers

- `src/app`: routes (pages, Server Actions, Route Handlers). Thin; delegates to `src/lib`.
- `src/lib`: domain and infrastructure (auth, db, r2, llm, cv, jobs, matching, runs, letters, package, retention).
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

| Source    | Enabled                            | Search                                                             | Details                        | Apply route                    |
| --------- | ---------------------------------- | ------------------------------------------------------------------ | ------------------------------ | ------------------------------ |
| BA        | always                             | `was`, `wo`, `umkreis` (v6)                                        | `jobdetails` (v4)              | e-mail, employer URL or portal |
| Arbeitnow | `SOURCE_ARBEITNOW_ENABLED=true`    | feed pages filtered by keyword and city                            | in the feed (`hasFullDetails`) | Arbeitnow job page             |
| Adzuna    | `ADZUNA_APP_ID` + `ADZUNA_APP_KEY` | `what`, `where`, `distance` (km)                                   | none (snippet only)            | Adzuna `redirect_url`          |
| Jooble    | `JOOBLE_API_KEY`                   | POST `keywords`, `location`, `radius` (4–80 km steps), max 2 pages | none (snippet only)            | Jooble `link`                  |

Credit lines for sources that ask for one are in `attribution.ts`.

## Claude usage and cost

`src/lib/llm/structured.ts` makes every call: structured JSON output from a Zod schema, Zod
validation, one retry with the validation errors, usage → cost (`pricing.ts`) → `LlmUsage` row
and atomic `SearchRun.costUsd` increment.

The app talks to the model only through the provider-neutral `LlmClient` interface
(`src/lib/llm/types.ts`): neutral system blocks (`cacheable` marks the stable prefix),
messages with text and PDF parts, and `generateJson` / `classifyError`. The Anthropic SDK is
used only in `src/lib/llm/providers/` (`anthropic.ts` maps requests and responses,
`anthropic-tuning.ts` holds the per-purpose thinking/effort rules), and `src/lib/llm/client.ts`
is the one place that picks the provider.

To switch providers: write an `LlmClient` in `providers/`, return it from `client.ts`, add the
models to `pricing.ts` (unknown models are priced at the most expensive card), and update the
`ANTHROPIC_API_KEY` / `CLAUDE_MODEL_*` env variables and the `claude*` error texts in `de.ts`.
CV extraction sends the PDF itself: a provider that cannot read PDFs needs text extraction
first.

## Data retention (spec §11)

`src/lib/retention/cleanup.ts` holds the rules with injected storage and database access
(`prisma-store.ts` wires Prisma and R2):

- `deleteCandidateData`: "Kandidat löschen". Deletes `cvs/{id}/` and every `runs/{runId}/`
  prefix in R2, then the candidate row; runs, matches, letters and usage rows cascade.
- `runCleanup`: the daily sweep behind `GET /api/cron/cleanup`. Purges candidates idle for
  `RETENTION_DAYS` (no change to the candidate or any of its runs) and unfinished uploads
  older than 24 h, at most 25 per call; then deletes unreferenced cached jobs older than
  `RETENTION_DAYS` and login attempts older than 7 days.
- An R2 lifecycle rule (2 × `RETENTION_DAYS` on `cvs/` and `runs/`) is the backstop for
  files whose rows are gone. Logs carry ids and counts only.

## v2: sending applications by e-mail (designed, not implemented)

Spec §13. v1 keeps what v2 needs: `Job.applyType`/`applyEmail` are reliable (e-mail
addresses found in URL fields are recognised, `contact.ts`), letters are stored structured
(`Letter.content`) with `letterToPlainText` for an e-mail body, and `renderLetterPdf` renders a
single letter for an attachment.

### `Application` table

```prisma
enum ApplicationStatus {
  DRAFT     // created from a selected match with applyType EMAIL
  APPROVED  // the operator checked recipient, text and attachments
  SENT
  FAILED
}

model Application {
  id          String            @id @default(cuid())
  matchId     String            @unique
  match       Match             @relation(fields: [matchId], references: [id], onDelete: Cascade)
  status      ApplicationStatus @default(DRAFT)
  toEmail     String            // copied from Job.applyEmail, editable before approval
  subject     String
  bodyText    String            @db.Text // short cover e-mail; the letter goes as PDF
  attachments Json              // [{ key, fileName, contentType }] in R2: letter PDF, CV
  approvedBy  String?           // operator username
  approvedAt  DateTime?
  sentAt      DateTime?
  provider    String?           // EmailProvider.id, e.g. "postmark"
  messageId   String?           // provider's id, for bounces and support
  error       String?           // last failure, shown in the UI (no personal data in logs)
  attempts    Int               @default(0)
  createdAt   DateTime          @default(now())
  updatedAt   DateTime          @updatedAt

  @@index([status])
}
```

Transitions: DRAFT → APPROVED only by an operator action; APPROVED → SENT | FAILED by the
sender; FAILED → APPROVED for a retry. Nothing is ever sent without approval.

### `EmailProvider` interface

```ts
export interface OutgoingEmail {
  from: { name: string; email: string }; // a verified sender domain of the operator
  replyTo: { name: string; email: string }; // the candidate, so answers reach them
  to: string;
  subject: string;
  text: string;
  attachments: { fileName: string; contentType: string; content: Uint8Array }[];
  /** Application id: the provider must not send twice for the same key. */
  idempotencyKey: string;
}

export interface EmailProvider {
  readonly id: string; // "postmark" | "resend" | "smtp" …
  send(email: OutgoingEmail): Promise<{ messageId: string }>;
}
```

Sending would reuse the tick pattern: a `SENDING` step (or a small cron) takes APPROVED rows
with a lock, sends one at a time with a per-day limit, and records `sentAt`/`messageId` or
`error`. Prerequisites outside the code: the candidate's documented consent, a sender domain
with SPF/DKIM/DMARC, and a provider data processing agreement (DSGVO).
