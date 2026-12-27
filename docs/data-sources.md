# Visa data release decision

## Snapshot identity

The raw bytes of `apps/web/assets/matrix.csv` match the
[full-name matrix](https://github.com/ilyankou/passport-index-dataset/blob/v2025.01.12/passport-index-matrix.csv)
in [v2025.01.12](https://github.com/ilyankou/passport-index-dataset/releases/tag/v2025.01.12),
commit `a46dbc872002e01f6465a69071a7ed5b6dc8fc7b`. SHA-256 is
`a2ce4d6e38687b1f6e938168878bb0a4ec2b5d6bd4217abde45ae4a239673b6e`.
The 199 passports cover 39,402 directed pairs excluding self. **12 January 2025**
is the archive date (`asOf`), never a review date.

The bundled `LICENSE-dataset` matches the [release license](https://github.com/ilyankou/passport-index-dataset/blob/v2025.01.12/LICENSE)
byte for byte (SHA-256 `83bb4dada956884c976fc42a1564951458a8dcd14ca185d967515f75ed0b2ede`).
Keep the whole MIT notice, including copyright © 2019 Ilya Ilyankou, with copies
and substantial portions. The [release README](https://github.com/ilyankou/passport-index-dataset/blob/v2025.01.12/README.md#source--license)
offers the dataset under MIT and credits Passport Index. The [current README](https://github.com/ilyankou/passport-index-dataset#readme)
identifies this as the archived January dataset.

## Pages release authorization

The owner confirmed independent sourcing and manual verification of all 39,402 entries and authorized browser redistribution. The Pages release uses the existing matrix as the matching representation, applies the India to Hong Kong correction and suppresses the removed US visa route to Uzbekistan. This records the owner’s representation, not a separate license from Passport Index. Individual check dates and evidence links remain blank where absent. Per-passport JSON is public. The original CSV stays outside the web build.

## Original third-party rights assessment

MIT supports publication and redistribution of material the contributor can
license. The [Passport Index data-use FAQ](https://www.passportindex.org/faq/)
limits its stated permission to academic research with prior approval and
requests attribution with an access date. The [mobile terms](https://www.passportindex.org/mobile/termsofservice/)
cover the app and the [Passe/Port terms](https://discover.passportindex.org/terms-of-service/)
cover the news publication. Neither establishes a license for this matrix.
Current statements do not establish what separate permissions existed in 2025.

We could not establish downstream rights for either public display or raw
redistribution. Keep the original for private preservation. Obtain written
clearance from Passport Index / Arton Capital covering the historical extract,
public website, API and derived rankings, and separately raw CSV redistribution
(including Git hosting), or obtain evidence of equivalent downstream rights.
Attribution alone does not resolve this. Private storage is not a grant of use.

The CSV already exists in Git history. Excluding it from web artifacts does
not retract repository copies. Restrict repository and importer access pending
clearance and review previous hosting artifacts and caches before release.

## Editorial records

Review dates and evidence come from the saved version, separately from the
snapshot, publication time, monitoring and effective dates. Missing fields
remain null. Pending suggestions, illustrative examples and a personal check
of a copied row do not establish independent provenance. Preserve corrections
in the editor. Only add independently sourced, rights-cleared versions to
`PUBLIC_VERSIONS` after review. The same eligibility check controls public
API results, destination guides and sitemap details. Gaps show no data.
These approval rules govern the live API and destination guides.

Public Docker mode is the default. For the existing private loopback stack
set `PRIVATE_ARCHIVE=true` with no public origin and indexing disabled, then
recreate the API. Never expose that service or importer publicly. The default static build is a preview without live records. The dedicated Pages release above is separate. Deploy the API for editorial updates.

## Private scoring

This is not a current visa-policy service. Fees, processing times and conditional eligibility are not included. The access score adds visa-free, visa-on-arrival and eTA destinations, excluding e-visas and the home country. The percentage uses the other 198 destinations. Rankings are calculated from the snapshot, not official Henley or Arton Capital rankings.

## Geography

World geometry comes from World Atlas / Natural Earth. Country metadata was derived from mledoze/countries. `india-boundary.json` contains static overrides from Natural Earth 5.1.1 India POV geometry, used for rendering and hit testing at both detail levels.

To rebuild the overrides, install the build-time Python dependencies in a virtual environment:

```sh
python -m venv .venv
# Activate the environment using the command for your operating system.
python -m pip install -r scripts/requirements-geo.txt
python scripts/update-india-boundary.py /path/to/ne_10m_admin_0_countries_ind.zip
```

The [source archive](https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_0_countries_ind.zip) is public domain. Boundary generation is an offline maintenance command, not part of browser startup.

## Live data later

Do not schedule the archived CSV as if it were an updating source. Choose a provider with permission to redistribute the displayed fields. Record attribution requirements and source verification dates during integration.
