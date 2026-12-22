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

Deploy the contents of `dist/` to a static host, preserving asset paths. No provider credentials or environment variables are required. Google Fonts are loaded externally; map libraries are served locally. The preview excludes the visa matrix.

## Private Docker rehearsal

For private rehearsal only, set `PRIVATE_ARCHIVE=true` in your ignored .env and leave PUBLIC_ORIGIN empty and PUBLIC_INDEXING disabled. This enables both the archive and the editor. Use a Linux container engine with Compose v2. From the repository root,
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

## Public guides

Use Node 22.18+ and the Docker stack for live routes. The API renders the explorer,
`/passports/india/`, `/about/`, `/methodology/`, eligible destination guides,
robots and the sitemap on request. The existing rankings remain at `/#rankings`
until comparable current data exists. Static dev, build and preview use the same
templates with an empty approved set and indexing disabled. Keep the archive
preview local. Use `npm run dev:api` with a local API for live development.

### Publish a correction

1. Review official or authorized evidence for an ordinary Indian passport and a
   short tourist visit. Check source rights, dates, conditions, stay and links.
   Never include personal information or private links. Publish through the
   existing editor. Alerts and pending proposals do not change current data.
2. Use **Verify this version** when saving and copy the UUID shown after saving. After editorial
   approval, include it in the comma-separated `PUBLIC_VERSIONS` environment
   setting, replacing any superseded ID. Only approve genuine, verified versions.
   Apply the updated environment with `docker compose up -d --no-deps api`.
3. The app reads the current version on refresh or refocus. The old guide drops
   from HTML and sitemap on the next request after a replacement. The new guide
   appears on the next request after approval configuration takes effect.
   The database checks UTC dates on every request, including the 30-day
   verification and 14-day expiry review windows. Keep proxy caches revalidating.
   Check the hub, detail, API and sitemap together. No browser visit triggers publication.

### Launch checklist

- Confirm control of the HTTPS domain and TLS before setting
  `PUBLIC_ORIGIN=https://passportclarity.com` and `PUBLIC_INDEXING=true` on
  the production API only. Recreate the API as above. Leave both unset locally.
- Keep the editor, private archive API and staging behind access controls.
  Review archive redistribution rights and public exposure before opening the
  explorer to traffic. The loopback Compose stack is a rehearsal environment.
- Verify the domain property in Search Console, submit `/sitemap.xml` and
  inspect the homepage, India hub and a sample of eligible destination URLs.
  Check canonical selection, indexing and search queries after launch.

### Passport directory

The alphabetical directory at `/passports/` links to 199 profiles. Each profile
uses the existing country code and a shared country slug. For example,
`/passports/canada/` opens the Canadian profile and `/?passport=CA` selects it
in the explorer. Public Docker serves only approved independent records. Static
previews contain no visa entries. All 199 canonical profiles stay in the
production sitemap. See [release restrictions](data-sources.md).

## Cloudflare Pages preview

The [live preview](https://passport-clarity-preview.pages.dev/) uses Direct Upload.
With Node 22.19.0, run `npm ci`, `npm run build:pages`, then
`npx wrangler@4.177.0 pages dev dist-pages --port 8797`. In another terminal run
`node scripts/pages-test.mjs` with Chrome installed. The preview uses the empty
approved release described in [data sources](data-sources.md). It shows unknown
coverage, no rankings and no archive records. The explorer runs entirely in the
browser. The build excludes the API, admin, matrix and supplemental rules.

To update the existing project after testing, use
`npx wrangler@4.177.0 pages deploy dist-pages --project-name passport-clarity-preview --branch codex/cloudflare-pages`.
Check it with `node scripts/pages-test.mjs https://passport-clarity-preview.pages.dev`.
Do not upload the repository or the normal dist folder.

### Automatic Git builds

[Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/)
requires a separate project from [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/).
After the reviewed branch is pushed, open Workers & Pages → Create application →
Pages (or Continue to Pages) → Import an existing Git repository. Connect GitHub
and select Aditya9700/passport-mobility-checker. Use the following settings and
select Save and Deploy. Limit automatic builds to the reviewed branch.

| Setting                                                                              | Value                                            |
| ------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Project                                                                              | passport-clarity if available                    |
| Production branch                                                                    | codex/cloudflare-pages                           |
| Framework preset                                                                     | None                                             |
| Root                                                                                 | Leave blank for repository root                  |
| Build command                                                                        | npm run build:pages                              |
| Build output directory                                                               | dist-pages                                       |
| [Build variable](https://developers.cloudflare.com/pages/configuration/build-image/) | NODE_VERSION=22.19.0 for production and previews |

No secrets are needed. Keep the [noindex header](https://developers.cloudflare.com/pages/configuration/headers/)
and [top-level 404](https://developers.cloudflare.com/pages/configuration/serving-pages/).
The build checks the [Free plan limits](https://developers.cloudflare.com/pages/platform/limits/).
