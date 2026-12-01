# Data sources

## Visa snapshot

`apps/web/assets/matrix.csv` comes from [Ilya Ilyankou's passport-index-dataset](https://github.com/ilyankou/passport-index-dataset). The snapshot is dated January 12, 2025 and covers 199 passports. Its MIT notice is kept with the data.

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
