# Passport Clarity operations

## Release boundary

The public Pages project is Direct Upload. Its production branch label is
`codex/cloudflare-pages`. A Git push does not publish Pages. Keep the previous
deployment until cutover approval. The protected workflow only runs on main.
Do not configure a second automatic builder. Review any Vercel integration on
main before merging. The feature branch skips Vercel builds.

## Local and staging

Use PowerShell 7 from the repository root with Node 22.19+, Chrome, Docker Desktop
and the existing ignored Docker credentials. No cloud credentials are needed
for these commands.

```powershell
npm.cmd ci
npm.cmd ci --prefix apps/api
npm.cmd ci --prefix serverless
npm.cmd run check
npm.cmd run check --prefix apps/api
node --test serverless/test.mjs
npm.cmd run build:pages
npx.cmd -y wrangler@4.177.0 pages dev dist-pages --port 8797
# Second terminal
node scripts/pages-test.mjs
node serverless/ui.mjs
npx.cmd -y wrangler@4.177.0 deploy --dry-run --config serverless/wrangler.jsonc --env editor
```

The offline fixture uses the owner-authorized source matrix, the original HK
override and the US/Uzbekistan suppression. It cannot be indexed as a production
release. Supplemental visa defaults, artwork, map data and licenses are files.
The cloud export reads the active database, including both saved corrections.
It does not import the matrix over editorial history.

For private Docker editing on loopback, set PRIVATE_ARCHIVE=true in the ignored
.env with PUBLIC_ORIGIN unset and PUBLIC_INDEXING disabled. Never enable this
stack as another writer after cutover.

## Backup and rehearsal

First confirm organization, branch ID, direct endpoint and database in the Neon
console. Use a new, empty branch with a read/write compute in Singapore. Do not
reuse a populated target. The script creates an ACL-restricted backup directory
in LocalAppData, checks source parity against a temporary restore in Docker,
then optionally restores with TLS certificate verification, no ACL or owner
replay, no clean, and one transaction. See the [Neon migration reference](https://neon.com/docs/import/migrate-from-postgres).

```powershell
docker compose config --quiet
docker compose ps
./serverless/migrate.ps1
npx.cmd -y neonctl@9.25.0 auth
$branch = Read-Host 'Empty staging branch ID'
./serverless/migrate.ps1 -Branch $branch -Restore
# Stop here on any error. Use the directory from the successful restore.
$folder = Read-Host 'ACL-restricted backup directory'
$env:PRIVATE_FILE = Join-Path $folder 'stage.json'
$env:STAGE_HOST = Read-Host 'Verified direct endpoint hostname only'
$env:STAGE_URL = npx.cmd -y neonctl@9.25.0 connection-string $branch --project-id rough-star-12092922 --database-name neondb --role-name neondb_owner
node serverless/provision.mjs
# Only on isolated staging
node serverless/parity.mjs
node serverless/rehearse.mjs
Remove-Item Env:STAGE_URL
```

Provision once. If interrupted, stop and inspect roles and schema. Never print
the private JSON. Store it encrypted at rest and retain its restrictive ACL.
Role credentials are separate per branch. The migration login stays local.
Use the Neon driver over HTTP for automatic pooled public queries and direct
WebSocket sessions for transactional editing and advisory locks. See
[Cloudflare and Neon](https://developers.cloudflare.com/workers/databases/third-party-integrations/neon/).

```powershell
$keys = Get-Content -Raw $env:PRIVATE_FILE | ConvertFrom-Json
$env:EXPORT_URL = $keys.EXPORT_URL
$env:REQUIRE_NEON = 'true'
$env:LIVE_ORIGIN = 'https://clarity-api-stage.2006adityarana.workers.dev'
npm.cmd run build:pages
# Only upload after the build and verification succeed
npx.cmd -y wrangler@4.177.0 pages deploy dist-pages --project-name passport-clarity-preview --branch neon-stage
node scripts/pages-test.mjs https://neon-stage.passport-clarity-preview.pages.dev
node serverless/browser.mjs https://neon-stage.passport-clarity-preview.pages.dev --all
Remove-Item Env:EXPORT_URL
```

The staging Worker allows the exact staging alias as a browser origin.
The API is public and returns public fields only. CORS is not authentication.
Try GET /health, /api/passports/india, /api/visa/india/hong-kong and
/api/guides/india/japan. A missing approved guide returns 404. Missing service
returns 503 with Retry-After. A summary contains 198 destinations. Browsing
uses static release files, including rankings. The explicit check reads the
revision first, then a revision and UTC day keyed edge cache, then the policy
on a miss. A database failure leaves the dated static view with a warning.
Explicit withdrawal uses an unknown version, never deletion of a current pointer.
The HTTP cache for clients is disabled. Editorial reads and mutations bypass cache.

## Production checklist — approval required

1. Confirm the source has not changed unexpectedly. Freeze editor writes and
   the old monitor with `docker compose stop monitor api`. Leave db running.
   Check that the Neon production public schema is still empty. Re-run the restore
   above with `-Branch br-little-firefly-bspdpi8n -Restore -Cutover` and provision
   with the verified production host and a new production.json in its new backup
   directory. Never run fixture tests there. Compare the new inventory before
   changing secrets. Keep Docker frozen. If validation fails before any new writes,
   leave Pages unchanged and resume Docker with `docker compose start api monitor`.
2. In GitHub Settings → Environments, create production, restrict to protected main,
   require review and protect workflow edits. Set environment variables PUBLIC_ORIGIN
   to https://passport-clarity-preview.pages.dev initially, LIVE_ORIGIN to the
   deployed production Worker HTTPS origin, and CLOUDFLARE_ACCOUNT_ID. Set secrets
   EXPORT_URL and PUBLISHER_URL from the production role file, and CLOUDFLARE_API_TOKEN
   with Pages Edit restricted to this account. No PR receives these credentials.
   The export login only reads public views. Publisher can confirm the release,
   not change policies. Use a separate reviewed release branch if main is not trusted.
3. Authenticate Wrangler locally. Use Workers Scripts Edit on the target account
   and Pages Edit only for publishing. Set SITE to the exact frontend origin for
   production. Keep each Worker secret separate. Never upload the whole role file.

```powershell
$keys = Get-Content -Raw $env:PRIVATE_FILE | ConvertFrom-Json
$site = 'https://passport-clarity-preview.pages.dev'
npx.cmd -y wrangler@4.177.0 deploy -c serverless/wrangler.jsonc --env production --var "SITE:$site"
$keys.READER_URL | npx.cmd -y wrangler@4.177.0 secret put READER_URL -c serverless/wrangler.jsonc --env production
```

4. Run Publish approved Pages release from main and check the manifest revision
   on the live hostname. Production uses GitHub Actions dispatch because this
   is a Direct Upload project. Do not install an additional [Pages hook](https://developers.cloudflare.com/pages/configuration/deploy-hooks/).
   Check previous deploy availability and the editor gate before switching authority.
5. In Cloudflare Zero Trust enable Access only on a free configuration. Add
   a self-hosted application covering the entire separate editor hostname.
   Allow named editors only with MFA. Copy the application AUD and team issuer.
   Configure EDITOR_HOST (hostname only), EDITORS (comma-separated emails),
   ACCESS_ISSUER (HTTPS team origin), ACCESS_AUD and EDITOR_URL (pc_editor)
   as editor Worker secrets. Build the private UI first. Keep workers.dev
   and preview URLs disabled. Add only the Access-protected custom hostname after
   separate DNS approval. Test unauthenticated, wrong audience and valid login.
   [Access verification](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
   is required on every request. Old Docker cookies grant no cloud permissions.
6. Configure jobs with MONITOR_URL and DISPATCH_TOKEN (fine-grained GitHub token,
   Actions write on this repository only). Deploy only after the production
   workflow exists. Review access terms before enabling each official source.
   Use `npx.cmd -y wrangler@4.177.0 deploy -c serverless/wrangler.jsonc --env jobs`
   and the equivalent editor command with --env editor after configuring its route.
   [Cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
   runs at 03:30 UTC (09:00 IST). The dispatcher checks expiration, queued checks
   and publication at minutes 7, 22, 37 and 52. The shared lock coalesces
   overlapping jobs. Only explicit editorial saves change current policies.
   The desk shows alerts, review candidates and release failures. Four dispatch
   attempts are spaced at least 30 minutes apart. After fixing the cause, use the
   protected workflow manually. Do not put dispatch credentials in Pages.

## Rollback and emergency correction

For an urgent withdrawal publish Unknown with an explanation and no prior stay.
Trigger the protected release immediately, verify its ID, the API, profile,
guide 404 and sitemap, then purge affected edge paths. A static copy can remain
visible until republished. If publishing fails and the old guidance is unsafe,
temporarily block the affected paths including release JSON with Cloudflare
rules until corrected. Never roll back to a deployment containing withdrawn advice.
Use History → Review copy to create a new version after checking evidence again.
Keep any existing verified dates only when actually documented.

For a code regression pause publishing and use Pages deployment history and
Worker versions to select a known safe build. After any Neon writes, disable
the editor and jobs first. Back up Neon using a direct TLS connection and the
same custom dump options. Restore into a new disposable Postgres 18 database,
compare inventories and reconcile new versions, current pointers, reviews,
audit and routes before returning authority. Do not restore PG18 over PG16 or
start the old writer from an obsolete dump. Forward recovery on Neon is preferred.

## Usage

[Workers limits](https://developers.cloudflare.com/workers/platform/limits/) include
100,000 free requests/day, 10 ms CPU per request and five cron triggers. Two
are configured. [Neon Free](https://neon.com/pricing) lists 100 CU-hours per
project monthly, 1 GB storage and 5 GB transfer. Check the actual dashboards
weekly. At 0.25 CU and five minutes awake per quarter-hour poll the wake time
alone can use about 60 CU-hours in 30 days. Reduce polling or use manual releases
if nearing quota. Check Pages build count and avoid unnecessary deployments.
No paid upgrades are required by this setup.
