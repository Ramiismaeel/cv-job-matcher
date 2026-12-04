# CV → German Job Matcher & Anschreiben Generator

A private web app for operators: upload a candidate's CV (PDF), get a prefilled and
editable profile, find matching jobs in Germany (city + radius), score them against the CV
with Claude, generate a German Anschreiben for each selected job, review it, and download
a ZIP with an overview and one Anschreiben PDF per job.

Stack: Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4 + shadcn/ui,
Prisma 7 + Neon Postgres, Cloudflare R2, Anthropic Claude API, `@react-pdf/renderer`,
`fflate`, Zod, TanStack Query, Vitest. Hosted on Vercel.

## How it works

1. **Upload**: the PDF goes straight from the browser to R2; Claude extracts the profile.
2. **Check**: the operator corrects the profile and sets job title, city, radius, number of
   applications and minimum match.
3. **Search run** (resumable steps, driven by the open run page): Claude suggests 3–5 German
   search terms → jobs from the Bundesagentur für Arbeit (plus Arbeitnow/Adzuna/Jooble if enabled)
   → keyword prefilter → full ads → Claude scores each job (0–100) → the best jobs above the
   minimum are selected → Claude writes an Anschreiben for each.
4. **Review**: add or remove jobs, edit or regenerate letters, preview each letter as PDF.
5. **ZIP**: `00_Uebersicht.pdf`, `Uebersicht.csv` and `Anschreiben/NN_Firma_Stelle.pdf`,
   downloaded through a presigned link valid for one hour.

Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Every default and its reason:
[`docs/DECISIONS.md`](docs/DECISIONS.md).

## Prerequisites

- Node.js ≥ 22 (24 LTS recommended) and pnpm 10 (`corepack enable`)
- Accounts: [Neon](https://neon.tech) (Postgres), [Cloudflare](https://dash.cloudflare.com)
  (R2), [Anthropic](https://console.anthropic.com) (API key), [Vercel](https://vercel.com)
  (hosting) and GitHub (for the Vercel deployment)

## Local setup

```bash
pnpm install
cp .env.example .env      # fill in every value, see the comments and the table below
pnpm db:deploy            # applies prisma/migrations (uses DIRECT_URL)
pnpm dev                  # http://localhost:3000
```

Check the external services before the first run:

```bash
pnpm probe:r2           # presigned PUT/GET and delete against your bucket
pnpm probe:anthropic    # one real CV extraction with a synthetic CV (a few cents)
pnpm smoke:ba           # live Bundesagentur search, no keys needed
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

## Environment variables

All variables are validated at startup (`src/lib/env-schema.ts`); a missing or invalid one
stops the app with "Invalid environment configuration" and a list of the problems (values
are never printed).

| Variable                                                                 | Required       | Meaning                                                                            |
| ------------------------------------------------------------------------ | -------------- | ---------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                           | yes            | Neon **pooled** connection string (host contains `-pooler`)                        |
| `DIRECT_URL`                                                             | for migrations | Neon direct connection string, used by `prisma migrate`                            |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | yes            | R2 S3 API credentials and bucket name                                              |
| `ANTHROPIC_API_KEY`                                                      | yes            | Claude API key                                                                     |
| `CLAUDE_MODEL_FAST` / `CLAUDE_MODEL_WRITER`                              | no             | Models for extraction, queries, scoring / for letters (default `claude-haiku-5-5`) |
| `MAX_COST_PER_RUN_USD`                                                   | no             | A run stops once its Claude cost passes this (default 0.75)                        |
| `AUTH_SECRET`                                                            | yes            | ≥ 32 random characters (`openssl rand -base64 48`)                                 |
| `AUTH_USERS`                                                             | yes            | JSON array of operators, see below                                                 |
| `APP_TIMEZONE`                                                           | no             | Dates in letters and file names (default `Europe/Berlin`)                          |
| `RETENTION_DAYS`                                                         | no             | Delete candidates this many days after their last activity (default 30)            |
| `BA_SEARCH_API_VERSION` / `BA_DETAILS_API_VERSION`                       | no             | Bundesagentur API versions (default `v6` / `v4`)                                   |
| `SOURCE_ARBEITNOW_ENABLED`                                               | no             | `true` adds Arbeitnow (see [Job sources](#job-sources))                            |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`                                        | no             | Both set: adds Adzuna                                                              |
| `JOOBLE_API_KEY`                                                         | no             | Set: adds Jooble (key registered for Germany)                                      |
| `CRON_SECRET`                                                            | yes            | ≥ 16 random characters; protects the cleanup cron                                  |

## Operators (login)

There is no signup. Operators are defined in `AUTH_USERS` (a JSON array of
`{ "username", "passwordHash" }`). Create a hash with:

```bash
pnpm hash-password
```

Example value: `[{"username":"anna","passwordHash":"$2b$12$…"}]`. After 5 failed logins
from one IP within 15 minutes, further attempts are refused until the window has passed.

## Deployment (Vercel + Neon + R2)

### 1. Neon

1. Create a project in region **AWS Europe Central 1 (Frankfurt)**.
2. The default branch (`main`) is production. Create a second branch (e.g. `dev`) for local
   development and Vercel preview deployments, so tests never touch production data.
3. From _Connect_, copy both connection strings of each branch: the **pooled** one
   (`DATABASE_URL`) and the **direct** one (`DIRECT_URL`).
4. Apply the migrations to production from your machine (once, and after every schema change):

   ```bash
   DATABASE_URL="<prod pooled>" DIRECT_URL="<prod direct>" pnpm db:deploy
   ```

### 2. Cloudflare R2

1. Create a bucket (location hint Western Europe, or the EU jurisdiction).
2. _R2 → Manage API tokens → Create API token_: permission **Object Read & Write**, limited to
   this bucket. Note the Access Key ID, the Secret Access Key and your Account ID.
3. **CORS** (bucket → Settings → CORS policy). Browsers upload CVs directly to R2, so add every
   origin you use:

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

4. **Lifecycle rules** (bucket → Settings → Object lifecycle rules), a backstop next to the
   daily cleanup:
   - prefix `cvs/`: delete objects after 2 × `RETENTION_DAYS` days (60 with the default);
   - prefix `runs/`: the same;
   - whole bucket: abort incomplete multipart uploads after 1 day.

### 3. Anthropic

Create an API key for this app and set a monthly spend limit in the console.
`MAX_COST_PER_RUN_USD` caps each run; the run page shows the cost so far.

### 4. Vercel

1. Push this repository to GitHub, then _Add New → Project_ and import it. Framework: Next.js
   (detected); install and build commands stay the defaults (`pnpm install`, `pnpm build`).
2. _Settings → Environment Variables_: add every variable from the table. Use the Neon `main`
   branch for **Production** and the `dev` branch for **Preview**. Generate `AUTH_SECRET` and
   `CRON_SECRET` freshly for production.
3. Deploy. `vercel.json` pins the functions to `fra1` (Frankfurt, next to Neon) and registers
   the cron. Long steps finish within 60 s per call (`maxDuration`), which fits every plan.
4. Add the production URL (and a custom domain, if any) to the R2 CORS rule.

### 5. Cron

`vercel.json` schedules `GET /api/cron/cleanup` daily at 03:17 UTC. Vercel sends
`Authorization: Bearer $CRON_SECRET` automatically once `CRON_SECRET` is set. Check it under
_Settings → Cron Jobs_ (_Run_ triggers it by hand), or:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://your-app.vercel.app/api/cron/cleanup
```

The answer lists what was deleted, e.g. `{"candidates":0,"failed":0,"files":0,…}`.

### 6. First production check

Log in, upload a real CV, check the profile, start a search with 2–3 applications, review the
letters, create the ZIP and download it. Then delete the test candidate (_Kandidat löschen_).

## Job sources

| Source                                    | Setting                            | Notes                                                                                                                                                                                                                                                     |
| ----------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bundesagentur für Arbeit                  | always on                          | Public, unofficial API (`X-API-Key: jobboerse-jobsuche`): city + radius search, full ads with the apply route                                                                                                                                             |
| [Arbeitnow](https://www.arbeitnow.com)    | `SOURCE_ARBEITNOW_ENABLED=true`    | Feed filtered by keyword and city name (no radius). Free API, but its terms ask commercial users to agree a fee: check before enabling. Jobs show "via Arbeitnow"                                                                                         |
| [Adzuna](https://developer.adzuna.com)    | `ADZUNA_APP_ID` + `ADZUNA_APP_KEY` | Free keys after registration. Only description snippets, so scores are less precise. Jobs show "Jobs by Adzuna"                                                                                                                                           |
| [Jooble](https://de.jooble.org/api/about) | `JOOBLE_API_KEY`                   | Free key per country (register on de.jooble.org for German jobs). Only snippets, no coordinates (no distance shown); radius rounded up to 4/8/16/26/40/80 km. Free plan: 100 requests a day, a run uses at most 2 per search term. Jobs show "via Jooble" |

Indeed, StepStone and LinkedIn are not used (no scraping).

## Data protection

- Personal data lives only in Postgres (profile, letters) and R2 (CV, ZIP). Logs contain ids,
  statuses and counts, never names, CV text or letters.
- Candidates are deleted automatically `RETENTION_DAYS` after their last activity (daily cron
  plus R2 lifecycle rules), or at once with _Kandidat löschen_ on the candidate page.
- CV text and job ads are sent to the Anthropic API for extraction, scoring and letters.

## Scripts

| Script                                     | What it does                                                                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                 | Start the dev server                                                                                                                              |
| `pnpm build` / `pnpm start`                | Production build / serve                                                                                                                          |
| `pnpm check`                               | Typecheck + lint + tests (run before every commit)                                                                                                |
| `pnpm typecheck`, `pnpm lint`, `pnpm test` | Individually                                                                                                                                      |
| `pnpm format`                              | Prettier                                                                                                                                          |
| `pnpm db:migrate`                          | Create/apply a migration in development                                                                                                           |
| `pnpm db:deploy`                           | Apply migrations (production: see Deployment)                                                                                                     |
| `pnpm db:studio`                           | Prisma Studio                                                                                                                                     |
| `pnpm hash-password`                       | bcrypt hash for `AUTH_USERS`                                                                                                                      |
| `pnpm probe:r2`                            | End-to-end check of the R2 credentials (presigned PUT/GET, delete)                                                                                |
| `pnpm probe:anthropic`                     | Real CV extraction call with a synthetic CV; saves the response as a fixture                                                                      |
| `pnpm smoke:ba`                            | Live Bundesagentur search + details (`--query "Koch" --city Kassel --radius 50`, `--save-fixtures`)                                               |
| `pnpm smoke:sources`                       | Live Arbeitnow/Adzuna/Jooble search (`--source adzuna                                                                                             | jooble --query "Koch" --city Göttingen`, `--save-fixtures`) |
| `pnpm simulate:run`                        | Full search pipeline on the CLI (real job sources + DB; fake Claude unless `--real-claude`; `--package` also builds the ZIP into the temp folder) |

## Troubleshooting

- **The upload fails at once**: the R2 CORS rule is missing your origin.
- **The app does not start ("Invalid environment configuration")**: fix the variables listed.
- **A run stops with "Der Claude-API-Schlüssel ist ungültig …"**: check `ANTHROPIC_API_KEY`;
  "Guthaben … aufgebraucht" means the Anthropic account needs credit.
- **A run stops with "Das Kostenlimit … wurde erreicht"**: raise `MAX_COST_PER_RUN_USD` or ask
  for fewer applications.
- **"ZIP konnte nicht erstellt werden"**: R2 was not reachable; the letters are kept, try again.
- **"Die ZIP-Datei ist nicht mehr vorhanden"**: open the run, _Erneut bearbeiten_, then
  _ZIP erstellen_.
