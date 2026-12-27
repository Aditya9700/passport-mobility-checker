import { siteOrigin, validateHost } from '../serverless/domain.mjs';
import { readRelease } from '../serverless/export.mjs';
import { cp, mkdir, rm, writeFile, readFile, readdir, stat } from 'node:fs/promises';
import { render, staticPaths, profiles } from '../apps/api/public.ts';
import assert from 'node:assert/strict';

const origin = siteOrigin(process.env);
process.env.PUBLIC_INDEXING = origin ? 'true' : 'false';
if (process.env.REQUIRE_NEON === 'true' && process.env.RELEASE_CHANNEL === 'production' && !origin)
  throw Error('Missing production origin');
const cloud = process.env.EXPORT_URL ? await readRelease(process.env.EXPORT_URL) : null;
if ((origin || process.env.REQUIRE_NEON === 'true') && !cloud)
  throw Error('Missing export credentials');
const out = new URL('../dist-pages/', import.meta.url);
const web = new URL('../apps/web/', import.meta.url);
await rm(out, { recursive: true, force: true });
await mkdir(out);
const write = (path, body) => writeFile(new URL(path, out), body);
for (const file of [
  'style.css',
  'app.js',

  'assets/d3.min.js',
  'assets/topojson.min.js',
  'assets/metadata.json',
  'assets/world.json',
  'assets/world-low.json',
  'assets/india-boundary.json',
  'assets/passport-credits.json',
  'assets/LICENSE-dataset',
]) {
  await cp(new URL(file, web), new URL(file, out));
}
for (const [folder, pattern] of [
  ['flags', /^(?:[a-z]{2}\.svg|LICENSE.*)$/i],
  ['passports', /^[A-Z]{2}\.(jpg|jpeg|png|webp|gif|svg)$/i],
]) {
  for (const name of await readdir(new URL('assets/' + folder + '/', web))) {
    if (!pattern.test(name)) continue;
    const path = 'assets/' + folder + '/' + name;
    await cp(new URL(path, web), new URL(path, out));
  }
}
for (const license of [
  'd3-LICENSE',
  'topojson-client-LICENSE',
  'world-atlas-LICENSE',
  'countries-LICENSE',
])
  await cp(
    new URL('../licenses/' + license, import.meta.url),
    new URL('licenses/' + license + '.txt', out),
  );

await cp(new URL('visa-rules.js', web), new URL('visa-rules.js', out));
await cp(new URL('pages-client.js', import.meta.url), new URL('policy-client.js', out));
await mkdir(new URL('assets/release/passports/', out), { recursive: true });
const json = (name, data) => write('assets/release/' + name + '.json', JSON.stringify(data));
const live = process.env.LIVE_ORIGIN || '';
if (live) validateHost(live);
await cp(new URL('live.js', import.meta.url), new URL('live.js', out));
const snapshot = cloud ? null : (await import('./snapshot.mjs')).snapshot;
const rows = new Map();
const slugs = new Map([...profiles].map(([url, p]) => [p.code, url.split('/')[2]]));
const items = [];
const release = cloud?.revision || '2025-01-12';
for (const [url, { code }] of profiles) {
  const entries = cloud ? cloud.groups.get(code) : snapshot(url);
  assert.equal(entries.length, 198);
  assert.ok(entries.every((e) => e.dest !== code));
  if (!cloud && code === 'IN')
    Object.assign(
      entries.find((r) => r.dest === 'HK'),
      {
        status: 'conditional',
        stay_days: 14,
        conditions: 'Pre-Arrival Registration (PAR) Required',
        verification: 'manual',
      },
    );
  rows.set(url, entries);
  const counts = {
    free: 0,
    arrival: 0,
    eta: 0,
    evisa: 0,
    required: 0,
    restricted: 0,
    conditional: 0,
    unknown: 0,
  };
  const destinations = {};
  for (const r of entries) {
    counts[r.status]++;
    destinations[r.dest] = {
      status: r.status,
      livePath: slugs.get(code) + '/' + slugs.get(r.dest),
      guide:
        code === 'IN' && cloud?.guides.some((g) => g.dest === r.dest)
          ? [...profiles]
              .find(([, p]) => p.code === r.dest)[0]
              .replace('/passports/', '/visa-requirements/india/')
          : null,
      stayDays: r.stay_days,
      conditions: r.conditions ?? null,
      checkedAt: r.verified ?? null,
      validFrom: r.starts ?? null,
      validTo: r.ends ?? null,
      authorization: r.auth_type ?? null,
      sourceUrl: r.evidence ?? null,
      version: null,
      verification: r.verification || 'dataset',
    };
  }
  assert.equal(Object.keys(destinations).length, 198);
  const score = counts.unknown ? null : counts.free + counts.arrival + counts.eta;
  items.push({ code, score });
  await json('passports/' + code, {
    origin: code,
    release,
    total: 198,
    known: 198 - counts.unknown,
    counts,
    score,
    destinations,
  });
}
items.sort((a, b) => b.score - a.score);
const scores = [...new Set(items.map((i) => i.score))];
for (const item of items) item.rank = scores.indexOf(item.score) + 1;
const complete = ![...rows.values()].some((group) => group.some((r) => r.status === 'unknown'));
await json('rankings', { release, available: complete, items: complete ? items : [] });
await json('manifest', {
  release,
  asOf: cloud?.snapshot || '2025-01-12',
  releasedAt: cloud?.changed_at ?? null,
  mode: 'archive',
  countryCodes: items.map((i) => i.code),
});
await json('visa-routes', cloud?.routes ?? [{ visa: 'us', dest: 'UZ', rule: null }]);

const verification = 'googlef2c130f2cf350563.html';
if (origin === 'https://passport-clarity-preview.pages.dev')
  await cp(new URL(verification, web), new URL(verification, out));
await write(
  '_redirects',
  [...profiles]
    .flatMap(([path, { code }]) =>
      ['/' + slugs.get(code), '/passport/' + slugs.get(code)].flatMap((alias) =>
        [alias, alias + '/'].map((from) => from + ' ' + path + ' 301'),
      ),
    )
    .join('\n') + '\n',
);
let explorer;
const note =
  'Owner review · 24 December 2026. Check current entry rules with the destination authority before travel.';
const guidePaths = (cloud?.guides || []).map((g) =>
  [...profiles]
    .find(([, v]) => v.code === g.dest)[0]
    .replace('/passports/', '/visa-requirements/india/'),
);
for (const path of [...staticPaths, ...guidePaths, '/404.html']) {
  const result = render(path, cloud?.guides || [], true, rows.get(path) || []);
  let body = result.body;
  if (origin && path === '/' && process.env.ANALYTICS_TOKEN) {
    assert.match(process.env.ANALYTICS_TOKEN, /^[a-f0-9]{32}$/);
    body = body.replace(
      '</body>',
      `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${process.env.ANALYTICS_TOKEN}"}'></script></body>`,
    );
  }
  if (guidePaths.includes(path)) assert.equal(result.status, 200);
  if (path === '/')
    body = body
      .replace('data-api>', 'data-api data-live="' + live + '">')
      .replace(
        '<script defer src="app.js"',
        '<script defer src="live.js"></script><script defer src="app.js"',
      )
      .replace(
        '<small class="snapshot-note">',
        '<div id="live-area"></div><small class="snapshot-note">',
      )
      .replace(/Choose a passport and destination[\s\S]*?outdated\./, note)
      .replace('GLOBAL MOBILITY', 'GLOBAL MOBILITY · 199 PASSPORTS')
      .replace(
        /The private archive is dated[\s\S]*?approval\./,
        'The site owner reviewed all 39,402 routes on 24 December 2026. Individual evidence dates are separate.',
      )
      .replace(
        'Ilya Ilyankou’s archive (MIT)</a>',
        'Ilya Ilyankou’s archive (MIT)</a> · <a href="/assets/LICENSE-dataset">License notice</a>',
      );
  else if (path.endsWith('/') || path.endsWith('.html'))
    body = body.replace('<main>', '<main><small>' + note + '</small>');

  if (path === '/') explorer = body;
  if (profiles.has(path)) {
    const { code } = profiles.get(path);
    const heading = body.match(/<h1>.*?<\/h1>/)[0];
    const details = body.split('<main>')[1].split('</main>')[0].replace(heading, '');
    const head = body.split('</head>')[0].replace(/<style>[\s\S]*?<\/style>/g, '');
    body =
      head.replace(
        '<html lang="en">',
        '<html lang="en" data-api data-passport="' + code + '" data-live="' + live + '">',
      ) +
      explorer
        .slice(explorer.indexOf('<link rel="stylesheet"'))
        .replace(/(src|href)="(?![/#]|https?:|mailto:)/g, '$1="/')
        .replace(/<h1>.*?<\/h1>/, heading)
        .replace('id="passport-name">India', 'id="passport-name">' + profiles.get(path).name)
        .replace(
          '<div id="live-area">',
          '<button id="route-list" popovertarget="profile-info">All destinations</button><div id="live-area">',
        )
        .replace(
          '</body>',
          '<article popover id="profile-info"><button popovertarget="profile-info">Close</button>' +
            details +
            '</article></body>',
        );
    assert.ok(body.includes('data-passport="' + code + '"'));
  }
  body = body
    .replaceAll('12 January 2025 archive', 'Destination requirements')
    .replaceAll('These historical categories', 'These requirements')
    .replaceAll('12 January 2025 passport', 'original passport');
  if (path.endsWith('/')) await mkdir(new URL('.' + path, out), { recursive: true });
  await write(path.slice(1) + (path.endsWith('/') ? 'index.html' : ''), body);
}
await write(
  '_headers',
  '/*\n' +
    (origin ? '' : '  X-Robots-Tag: noindex\n') +
    '  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n',
);
const files = new Map();
for (const file of await readdir(out, { recursive: true })) {
  const p = file.replaceAll('\\', '/');
  const info = await stat(new URL(p, out));
  if (info.isFile()) files.set(p, info.size);
}
assert.equal(profiles.size, 199);
for (const path of profiles.keys()) {
  const html = await readFile(new URL('.' + path + 'index.html', out), 'utf8');
  if (origin) {
    assert.doesNotMatch(html, /noindex/);
    assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'));
  } else assert.match(html, /noindex/);
  assert.match(html, /24 December 2026/);
  assert.doesNotMatch(html, /12 January 2025/i);
  assert.ok(html.includes('<li>') || html.includes('Editorial updates'));
}
for (const [code, credit] of Object.entries(
  JSON.parse(await readFile(new URL('assets/passport-credits.json', out))),
)) {
  assert.ok(files.has('assets/passports/' + credit.file), credit.file);
  assert.ok(files.has('assets/flags/' + code.toLowerCase() + '.svg'), code);
}
assert.ok(![...files.keys()].some((p) => /\.csv$|\.env|admin\/|\.sql$|\.dump$/.test(p)));
const largest = [...files].sort((a, b) => b[1] - a[1])[0];
assert.ok(files.size <= 20000 && largest[1] < 25 * 1024 * 1024);
console.log(files.size, 'files. Largest:', largest);
