# Atlas private archive

Use Node.js 22.18+ and PostgreSQL 16. From apps/api, set
`ATLAS_PRIVATE_DATABASE_URL` in your shell to a dedicated private database.
The role needs permission to create tables and views, and tests require
CREATE SCHEMA. Keep credentials outside Git.

```sh
npm ci
npm run check
npm run migrate
npm run seed-archive
npm test
npm run activate-archive
npm start
```

The seed reads the January 12, 2025 snapshot in ../web/assets and checks
its SHA-256 after normalizing Windows line endings. Keep the existing
LICENSE-dataset notice with the fixture. The command prints the existing
dataset ID on repeat runs. It leaves publication empty on a fresh database.
Query archive_rankings by dataset_id for historical scores and dense ranks.

Migrations run in filename order. Add new numbered SQL files for changes.
Tests create and drop a uniquely named schema and use the bundled frontend
code as the reference. If app.js changes its function layout, update
frontendReference in archive.test.ts alongside it.

## Private REST API

Activation selects the seeded archive for local reads. The server listens on
http://127.0.0.1:3001. GET /api/v1/manifest returns the active release UUID,
archive date, source and country codes. Use that UUID for subsequent GETs.

- `/api/v1/passports/IN?release=<uuid>`
- `/api/v1/passports/IN/destinations/TH?release=<uuid>`
- `/api/v1/rankings?release=<uuid>`

Codes are uppercase. A retired release returns 410. Reload the manifest and
refresh all results together. Responses support If-None-Match with the
returned ETag. Historical details have null fees and verification dates.
Unknown routes suppress scores and rankings. GET /health/live checks the
process. GET /health/ready checks database access and archive activation.

## Local frontend integration

With the API running, use a second terminal at the repository root.
Run `npm ci` and `npm run dev:api`, then visit http://127.0.0.1:3000.
This loopback server proxies /api/v1 to port 3001. API mode loads geography
locally and requires the API for policy results. The default `npm run dev`
and static build use the bundled CSV independently.

Run `npm run test:browser` from the root with the seeded API running and
Chrome installed. The test starts its own frontend on port 3913. Set
ATLAS_BROWSER to msedge to use Edge. The tests assume the January 2025 archive.
