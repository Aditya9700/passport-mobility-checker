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

## Private Docker rehearsal

Use a Linux container engine with Compose v2. From the repository root,
generate a local .env once. The command refuses to overwrite an existing file.
For an existing .env, add the missing settings shown in .env.example with
separate random passwords.

```sh
node -e "const fs=require('node:fs'),crypto=require('node:crypto'); fs.writeFileSync('.env',fs.readFileSync('.env.example','utf8').replace(/PASSWORD=$/gm,()=> 'PASSWORD='+crypto.randomBytes(32).toString('hex')),{flag:'wx',mode:0o600})"
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps -a
```

Open http://127.0.0.1:8080. Only Nginx publishes a port, bound to loopback.
The database creates reader and writer logins on first initialization.
Migrations and archive preparation should exit with code 0. The API starts
with the reader role after activation. Nginx waits for API readiness.
The importer image holds the CSV. Keep this stack private.

Check the proxy, browser and persistence from PowerShell with Chrome installed.
Use the configured ATLAS_PORT if you changed 8080. The browser test also checks
that the web server returns 404 for the CSV.

```powershell
npm ci
$env:ATLAS_TEST_PORT = '8080'
$url = "http://127.0.0.1:$env:ATLAS_TEST_PORT"
Invoke-RestMethod "$url/healthz"
$release = (Invoke-RestMethod "$url/api/v1/manifest").release
npm run test:browser
docker compose restart db
docker compose up -d --wait
if ((Invoke-RestMethod "$url/api/v1/manifest").release -ne $release) { throw 'Release changed' }
Remove-Item Env:ATLAS_TEST_PORT
docker compose down
```

The named volume survives shutdown. Preserve its credentials. Changing .env
alone cannot rotate existing PostgreSQL passwords. Inspect failures with
`docker compose logs db migrate seed api web`. Before a public release, pin
reviewed image digests, rehearse backup restoration and use an approved data
release process. This private startup automatically activates the historical
fixture. The static build still packages the CSV independently.

## Verification

`npm run check` validates JavaScript syntax, local HTML asset references, the passport matrix and representative boundary locations. The frontend has also been checked in a browser across Globe, Atlas and List views and at 320, 390 and 768 px widths. Physical-device performance has not been benchmarked. A Docker runtime is required to validate the container itself.
