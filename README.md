# Atlas — frontend source

An interactive passport mobility explorer with Globe, Atlas and List views, passport selection, visa filters and destination details.

**Start with [START_HERE.md](START_HERE.md)** for Windows installation, local running and debugging instructions.

## Quick start

Install Node.js LTS (version 22 or newer), extract this ZIP, and open a terminal in the folder containing this README:

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. On Windows you can also double-click `start-local.bat` after installing Node.js.

## Included

| Path                                | Contents                                                             |
| ----------------------------------- | -------------------------------------------------------------------- |
| `apps/web/index.html`               | Page structure and interface                                         |
| `apps/web/style.css`                | Styling and responsive layouts                                       |
| `apps/web/app.js`                   | Map rendering, gestures, filtering and country selection             |
| `apps/web/assets/`                  | Bundled map libraries, geography, metadata and visa snapshot         |
| `scripts/`                          | Local server, build, checks and optional boundary-generation utility |
| `infra/`, `compose.yaml`            | Optional Docker/Nginx frontend hosting                               |
| `requirements.txt`                  | Optional Python dependencies for geographic maintenance              |
| `requirement.txt`                   | Alias for `requirements.txt`                                         |
| `package.json`, `package-lock.json` | JavaScript development dependencies and commands                     |
| `docs/`, `licenses/`                | Data sources, deployment notes and third-party notices               |

## Commands

```sh
npm run dev           # Start the development server
npm run check         # Check source, local assets, passport data and map boundaries
npm run build         # Copy the frontend into dist/
npm run preview       # Serve dist/ after building
npm run format        # Format maintained source and documentation
npm run format:check  # Check formatting
```

This is the complete frontend source. No database, API key, production backend or live visa feed is needed to run it. The included Node server only serves local files. Fees and automatic policy updates are not implemented. Visa information uses the archived January 12, 2025 dataset; see [data sources](docs/data-sources.md).

Map libraries and datasets are bundled locally. Internet access is needed for the initial npm install and for the optional Google Fonts styling; system fonts are used if those fonts cannot load.
