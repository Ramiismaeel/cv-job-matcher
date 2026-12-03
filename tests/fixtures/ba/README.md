# Bundesagentur für Arbeit fixtures

Real responses from the public (unofficial) Jobsuche API, captured on 2026-12-03:

- `search-v6-*.json`: `GET /pc/v6/jobs?...` (the v4 search endpoint answers 403).
  The Berlin sample is trimmed to 8 entries and its `facetten` are removed.
- `details-v4-*.json`: `GET /pc/v4/jobdetails/{base64(referenznummer)}` (v5/v6 details answer 403).

Contents are public job ads. Refresh them with `pnpm smoke:ba --save-fixtures`.
