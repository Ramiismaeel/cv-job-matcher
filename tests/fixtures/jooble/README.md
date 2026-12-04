# Jooble fixtures

`search-docs-sample.json` is the sample response from the official REST API documentation
(https://help.jooble.org/en/support/solutions/articles/60001448238-rest-api-documentation,
checked 2026-12-04). No live response could be captured without an API key.

With `JOOBLE_API_KEY` set (a key registered for Germany), capture a real German response with
`pnpm smoke:sources --source jooble --save-fixtures` (writes `live-search.json`).
