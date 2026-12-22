import { cp, mkdir, rm, writeFile, readFile, readdir, stat } from 'node:fs/promises';
import { render, staticPaths, profiles } from '../apps/api/public.ts';
import assert from 'node:assert/strict';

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
import { snapshot } from './snapshot.mjs';
const origin = 'https://passport-clarity-preview.pages.dev';
process.env.PUBLIC_INDEXING = 'true';
process.env.PUBLIC_ORIGIN = origin;
await cp(new URL('visa-rules.js', web), new URL('visa-rules.js', out));
await cp(new URL('pages-client.js', import.meta.url), new URL('policy-client.js', out));
await mkdir(new URL('assets/release/passports/', out), { recursive: true });
const json = (name, data) => write('assets/release/' + name + '.json', JSON.stringify(data));
const rows = new Map();
const items = [];
const release = '2025-01-12';
for (const [url, { code }] of profiles) {
  const entries = snapshot(url);
  if (code === 'IN')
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
      stayDays: r.stay_days,
      conditions: r.conditions ?? null,
      checkedAt: null,
      sourceUrl: null,
      version: null,
      verification: r.verification || 'dataset',
    };
  }
  assert.equal(Object.keys(destinations).length, 198);
  const score = counts.free + counts.arrival + counts.eta;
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
await json('rankings', { release, available: true, items });
await json('manifest', {
  release,
  asOf: release,
  mode: 'archive',
  countryCodes: items.map((i) => i.code),
});
await json('visa-routes', [{ visa: 'us', dest: 'UZ', rule: null }]);
const note =
  'Snapshot · 12 January 2025. Check current entry rules with the destination authority before travel.';
for (const path of [...staticPaths, '/404.html']) {
  const result = render(path, [], true, rows.get(path) || []);
  let body = result.body;
  if (path === '/')
    body = body
      .replace(/Choose a passport and destination[\s\S]*?outdated\./, note)
      .replace('GLOBAL MOBILITY', '12 JANUARY 2025 · 199 PASSPORTS')
      .replace(
        /The private archive is dated[\s\S]*?approval\./,
        'The original snapshot is dated 12 January 2025. Review dates are separate.',
      )
      .replace(
        'Ilya Ilyankou’s archive (MIT)</a>',
        'Ilya Ilyankou’s archive (MIT)</a> · <a href="/assets/LICENSE-dataset">License notice</a>',
      );
  else if (path.endsWith('/') || path.endsWith('.html'))
    body = body.replace('<main>', '<main><small>' + note + '</small>');
  if (path.endsWith('/')) await mkdir(new URL('.' + path, out), { recursive: true });
  await write(path.slice(1) + (path.endsWith('/') ? 'index.html' : ''), body);
}
await write(
  '_headers',
  '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n',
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
  assert.doesNotMatch(html, /noindex/);
  assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'));
  assert.match(html, /12 January 2025/);
  assert.equal(html.match(/<li>/g).length, path === '/passports/india/' ? 197 : 198);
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
