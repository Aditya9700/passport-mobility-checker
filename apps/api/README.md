# Passport Clarity private archive

## India policy desk

Set `PRIVATE_ARCHIVE=true` only on the private loopback stack. Leave the public origin unset and indexing disabled. See [data sources](../../docs/data-sources.md).

From the repository root, create the local database .env as described in
[Docker setup](../../docs/deployment.md). On first setup only, run
`npm ci --prefix apps/api` and `node apps/api/setup-local.mjs`. This appends
editor and monitor credentials to .env and writes the random sign-in password
to .env.admin. Keep both files private. Run `docker compose up --build -d --wait`.
Open [Passport Clarity](http://127.0.0.1:8080/) and [the editor](http://127.0.0.1:8080/admin).
The static site and development file server have no admin endpoints.

Search Visa policies, choose Edit and save the new category. Stay and
conditions are optional except for conditional entry, which needs a qualification.
Changing the category clears the old stay. Manual changes take priority over
dataset estimates. Monitoring lists source checks and alerts. Use Edit or
Dismiss directly from an alert. Checking a source never publishes data.

The API resolves the current applicable Indian version over the archive.
Expired overrides fall back to dated estimates. Missing data is unknown.
Visa-free, arrival and eTA count towards mobility. Conditional routes do
not count. Incomplete coverage disables scores and rankings. Reload or
refocus Passport Clarity after publication. Responses revalidate using content ETags.

### Monitoring

Enable sources individually in Monitoring. The first observation creates
research leads. Review the evidence before publishing or reject with a reason.
The TravelNow code changes are internal research leads from
[TravelNow and Wikipedia contributors](https://travelnow.info/open-data/)
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The two UK monitors hash guidance from the [GOV.UK Content API](https://content-api.publishing.service.gov.uk/)
under the [Open Government Licence](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
Document changes require human interpretation. Other evidence URLs are manual only.

Use one always-on monitor container (Compose profile `editor`). It polls for
manual requests every 15 seconds and checks daily at 02:00 UTC (07:30 IST).
Set ATLAS_UPDATE_HOUR to an integer UTC hour. After downtime it catches up
once the daily hour has passed. Use Check now to retry failures or run
`docker compose exec monitor npm run visa:update -- --passport=IN`.
Both entry points use a PostgreSQL session lock. Check Monitoring daily
for failed or missing checks. Review reminders start at 30 days since
verification or 14 days before expiry. A download never extends verification.

### Hosting and recovery

Use persistent PostgreSQL 16, HTTPS and a private admin ingress. Provision
ATLAS_DB_PASSWORD, ATLAS_READER_PASSWORD, ATLAS_WRITER_PASSWORD,
ATLAS_EDITOR_PASSWORD, ATLAS_MONITOR_PASSWORD and ATLAS_ADMIN_HASH in the
host secret store. The login hash is base64 of a bcrypt hash (cost 12).
Set ATLAS_LOCAL_HTTP=false for secure cookies. Restarting the API invalidates
sessions. Use one API replica with this local session key. Keep the
monitor running on the host independently of visitor traffic. The local
Compose rehearsal requires the PC to be on. The private seed activates the
2025 archive. Review source rights before public deployment.

Before upgrading, run `docker compose exec -T db pg_dump -U postgres -Fc -f /tmp/atlas.dump atlas`
and `docker compose cp db:/tmp/atlas.dump ./atlas.dump`. Store backups encrypted
off-host. Schedule daily managed backups. For a restore rehearsal create an
empty database with the same roles, copy the dump into the database container
and use `pg_restore -U postgres -e -d atlas_restore /tmp/atlas.dump` there.
Compare publication, version history, review queue and policy counts before
switching connections. Avoid volume removal when restarting the stack.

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
