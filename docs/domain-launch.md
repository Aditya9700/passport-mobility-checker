# Search and custom-domain handover

Keep https://passport-clarity-preview.pages.dev as the public origin until
the new domain is owned, verified and serving the same content over HTTPS.
passportclarity.com is only a candidate. The Pages hostname contains the
word preview but is the live Direct Upload production hostname.

## Domain switch

1. Confirm ownership and back up existing DNS, mail and validation records.
   In Workers & Pages → passport-clarity-preview → Custom domains add the
   primary and alternate host using the [Pages custom-domain process](https://developers.cloudflare.com/pages/configuration/custom-domains/).
   For the apex, onboard the zone to Cloudflare with separate approval. For
   a subdomain follow the provided DNS target. Do not simply point DNS at Pages.
   Wait for Active and check certificate coverage on both hosts. Test a deep
   route on each over HTTPS. Keep the old canonical until all tests pass.
2. Add the new Domain property in Google Search Console and publish its exact
   verification TXT record after DNS approval. Verify the existing pages.dev
   URL-prefix property separately. Record baseline queries and top URLs before
   switching. Retain both properties. Follow Google's [site move guidance](https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes).
3. Test a production-shaped build privately using the public export reader.
   The example below simulates the candidate locally. It changes no DNS.

```powershell
$env:RELEASE_CHANNEL = 'production'
$env:PUBLIC_INDEXING = 'true'
$env:PUBLIC_ORIGIN = 'https://passportclarity.com'
$env:PREVIOUS_ORIGIN = 'https://passport-clarity-preview.pages.dev'
$env:EXPORT_URL = $keys.EXPORT_URL
$env:REQUIRE_NEON = 'true'
node serverless/domain.mjs --redirect-plan
npm.cmd run build:pages
```

4. Set the protected production environment PUBLIC_ORIGIN to the tested origin
   and update the public Worker's SITE. Prefer routing only /api/* on the new
   zone to the public Worker and use the same HTTPS origin as LIVE_ORIGIN.
   Keep the editor separate. Rebuild once. The single origin controls canonical
   links, Open Graph URLs, structured data, sitemap and robots. Internal paths
   stay relative. No fabricated lastmod dates are added. Only supported guides
   join the home, directory, 199 profiles, About and Methodology. Hash rankings,
   filters, query states, errors and private pages stay out.
5. Use the printed [Cloudflare Bulk Redirect](https://developers.cloudflare.com/pages/how-to/redirect-to-custom-domain/)
   plan after verifying the new deployment. Create exact entries for the old
   production hostname and alternate www/apex with 301, subpath matching,
   preserve path suffix and query enabled. Keep include subdomains off. Enable
   the list in a Bulk Redirect Rule. Do not add a matching rule on the target.
   Do not apply a catch-all redirect to Pages previews. Check these requests
   before announcing the move.

```powershell
curl.exe -IL "$env:PREVIOUS_ORIGIN/passports/india/?ref=move"
curl.exe -IL "$env:PUBLIC_ORIGIN/passports/india/?ref=move"
curl.exe -s "$env:PUBLIC_ORIGIN/robots.txt"
node scripts/pages-test.mjs $env:PUBLIC_ORIGIN
```

6. In Search Console submit the new /sitemap.xml. Inspect home, India, Canada
   and a verified guide with the live test. Compare declared and selected
   canonicals after crawling. Monitor 404s, redirect chains, coverage and
   queries on both properties. Keep working redirects for at least a year.
   If the new site fails, disable the redirect rule before restoring old
   origin settings. Never redirect in both directions.
7. For Web Analytics add the production hostname once. Choose either Pages
   automatic injection or ANALYTICS_TOKEN in the protected build environment,
   never both. Inspect page source and network for a single beacon. No personal
   travel details or passport numbers belong in events.

## Thirty days

- Days 1–7 — baseline Search Console web impressions, clicks, CTR and average
  position by page and query. Track India separately. Record date range,
  device, country and indexed URLs. Empty reports are pending, not zero demand.
- Days 8–14 — compare seven-day windows. Investigate high impressions and low
  CTR. Improve titles and first answers on two pages. Check mobile loading
  and measure the impact. Prioritize official evidence for Hong Kong, Japan
  and the UK. Singapore and Australia are demand hypotheses until queries
  support them. Keep unreviewed drafts out of public builds and Git.
- Days 15–21 — repeat metrics, review destination searches and link approved
  guides from the India hub and explorer. Draft a 20-second demo choosing
  India, rotating the globe, selecting Hong Kong and checking the source/date.
  Draft community post: “Planning a stopover? Check whether you need to clear
  immigration to collect luggage. Here is how to compare a historical entry
  rule with the destination authority’s instructions.” Publish nothing
  automatically. Follow each community's posting and disclosure rules.
- Days 22–30 — compare weekly cohorts and the full period. Record the ten
  leading landing pages and queries, clicks divided by impressions, changes
  in indexed pages, unresolved exclusions and top three content priorities.
  Recheck expired evidence. Search engines determine actual indexing and rank.
