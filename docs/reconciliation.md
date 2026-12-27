# Staging reconciliation

The source was the atlas-private Compose db service, atlas database, public
schema on PostgreSQL 16.16. Size including indexes was 14,089,239 bytes.
Only plpgsql was installed. The isolated staging branch on Neon PostgreSQL
18 in Singapore started empty. Production was inspected read-only and had
no public objects. No production credentials were used by staging.

A restricted custom-format backup outside Git and the web root restored with
pg_restore 16 into an empty disposable Docker database and then via direct
TLS into the staging database. SHA-256 of the private backup was
`d8f06a829af4388de294f9e78a3a83a2991465325683be24001d526613a9bfd0`.
All 12 tables matched before provisioning. The script compares counts and
ordered row digests using UTC JSONB and C collation. The complete inventory
is beside the restricted backup. No source sequences or invalid constraints
were found. Restoring with constraints passed. Infrastructure roles, grants,
Docker passwords, bcrypt configuration and session keys were excluded.
There were no application session tables. New cloud roles and Access
authentication replace local role membership and cookies.

| Source table        |   Rows | Target |
| ------------------- | -----: | ------ |
| archive_history     |      1 | match  |
| country             |    199 | match  |
| dataset             |      1 | match  |
| policy              | 39,402 | match  |
| publication         |      1 | match  |
| schema_migration    |      7 | match  |
| visa_candidate      |      8 | match  |
| visa_current        |      1 | match  |
| visa_route_override |      1 | match  |
| visa_run            |      9 | match  |
| visa_source         |      3 | match  |
| visa_version        |      1 | match  |

All 39,402 pairs were unique with zero self pairs. Archive totals were
12,871 visa-free, 6,053 arrival, 819 eTA, 6,704 e-Visa, 12,921 required
and 34 restricted. The matrix date is 12 January 2025. Owner-reported
manual verification is distinct from the stored editorial evidence. There
were zero dated verified guides. The IN → HK active version overrides the
archive with conditional access, 14 days and PAR required. No verification
date or source was supplied. The US visa supplement excludes Uzbekistan.
The previous Pages build hardcoded both changes. The Neon build reads
current policies and route overrides from a repeatable-read export. The
offline test fixture retains both. Running the existing hash-keyed importer
twice returned the same ID with one dataset and unchanged correction.
After parity, cloud infrastructure added queue state, job tracking, audit,
monitor events and two disabled official source definitions.

## Verification scope

- Local Docker and CI tested atlas geometry, every archived pair, scores,
  dense ranking, rapid switching, outage recovery, editor operations and
  mobile behavior on disposable data. Staging role tests used rolled-back
  transactions. The reader could not inspect candidate rows.
- A synthetic approved Japan change rendered on the hub and guide inside a
  rollback-only staging transaction. Expiring it removed the guide and
  yielded unknown. Rollback left no fixture. Duplicate cron calls and a
  failed dispatch used mocked fetch. Access denial and wrong audience used
  signed local fixtures. No Access app or real notification was enabled.
- The staging Worker returned the HK correction and historical Japan entry.
  Missing guide and admin returned 404. All 199 staged URLs had distinct
  titles, descriptions and H1s, breadcrumbs and noindex. A mobile explicit
  check succeeded. Network failure, expired response and missing geography
  were simulated. Initial selection made zero Worker requests. One explicit
  check uses one request and one or two database reads.
- A missing export credential stopped the build. Local production-shaped
  validation covered all canonical URLs and release pairs. No production
  publish, DNS change, real outage, full post-cutover reverse migration,
  Analytics activation or Search Console submission was performed.
  Lighthouse was unavailable locally. Runtime performance scores are unknown.
