# Arbeitnow fixtures

`feed-page1.json`: real response of `GET https://www.arbeitnow.com/api/job-board-api`
(captured 2026-12-03), trimmed to 8 of 300 entries (Berlin, Munich, Hamburg, remote,
Zürich, Düsseldorf). Search parameters (`search`, `location`, `tags`) were tested and are
ignored by the API. Contents are public job ads. Refresh with
`pnpm smoke:sources --source arbeitnow --save-fixtures`.
