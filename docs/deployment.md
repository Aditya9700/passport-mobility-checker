# Deployment

## Local development

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. The Node server is for local development and preview.

## Static hosting

```sh
npm run check
npm run build
npm run preview
```

Deploy the contents of `dist/` to a static host, preserving asset paths. No provider credentials or environment variables are required. Google Fonts are loaded externally; map libraries and datasets are served locally.

## Docker

With Docker and the Compose plugin installed:

```sh
docker compose up --build -d
```

Open http://127.0.0.1:8080. The container serves the frontend with an unprivileged Nginx process. `/healthz` is its health endpoint.

The port binds to loopback by default. For a VPS, place a TLS reverse proxy in front of this port and point the domain at the server. Set `ATLAS_BIND_ADDRESS=0.0.0.0` only when direct access to port 8080 is intended. `.env.example` documents the optional bind address and port.

```sh
docker compose logs -f web
docker compose down
```

The backend, database and importer are not deployed yet. The image uses a stable Alpine tag initially; pin a reviewed image digest for a production release.

## Verification

`npm run check` validates JavaScript syntax, local HTML asset references, the passport matrix and representative boundary locations. The frontend has also been checked in a browser across Globe, Atlas and List views and at 320, 390 and 768 px widths. Physical-device performance has not been benchmarked. A Docker runtime is required to validate the container itself.
