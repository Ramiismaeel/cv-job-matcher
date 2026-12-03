# Adzuna fixtures

`search-docs-sample.json` combines the two sample responses on the official search
documentation (https://developer.adzuna.com/docs/search, checked 2026-12-03; the docs crop
long values with "..."). `count` and `mean` come from the documented
`Adzuna::API::Response::JobSearchResults` model (https://api.adzuna.com/v1/api-docs/adzuna).
No live response could be captured without API keys.

With `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` set, capture a real German response with
`pnpm smoke:sources --source adzuna --save-fixtures` (writes `live-search.json`).
