# Passport Clarity — passport mobility explorer

An interactive passport mobility explorer with Globe, Atlas and List views, passport selection, visa filters and destination details.

**Start with [START_HERE.md](START_HERE.md)** for Windows installation, local running and debugging instructions.

See the [Docker release and indexing checklist](docs/deployment.md#public-guides) for the live policy workflow. Static previews have indexing disabled.

Read the [visa data release decision](docs/data-sources.md) before deployment. The default static preview excludes visa records. Use `npm run build:pages` for a 199-passport preview. Only a configured production export enables indexing. See [serverless operations](docs/serverless.md) and the [custom domain checklist](docs/domain-launch.md). Use private Docker mode for archive access and editing.

## Quick start

Install Node.js LTS (version 22.18 or newer), extract this ZIP, and open a terminal in the folder containing this README:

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
| `apps/api/`                         | Private Fastify API, migrations and archive importer                 |
| `infra/`, `compose.yaml`            | Private PostgreSQL, Fastify and Nginx stack                          |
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

The default frontend runs independently with the January 12, 2025 archive. For the private database-backed version, see [Docker setup](docs/deployment.md) or [native setup](apps/api/README.md). Both modes use [historical data](docs/data-sources.md).

Map libraries and datasets are bundled locally. Internet access is needed for the initial npm install and for the optional Google Fonts styling; system fonts are used if those fonts cannot load.
