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
  'policy-client.js',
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
// The preview has no cleared supplemental visa records.
await write(
  'visa-rules.js',
  'const defaultRoutes=new Map(), territories={}, visaLabels={}, routeTypes={}, routeSources={};',
);
const note =
  'Static preview · 12 January 2025 snapshot withheld. No visa records cleared for publication.';
for (const path of [...staticPaths, '/404.html']) {
  const result = render(path);
  let body = result.body;
  if (path === '/')
    body = body
      .replace(/Choose a passport and destination[\s\S]*?outdated\./, note)
      .replace('CURIOSITY HAS NO BORDERS', 'STATIC PREVIEW');
  else if (path.endsWith('/') || path.endsWith('.html'))
    body = body.replace('<main>', '<main><small>' + note + '</small>');
  if (path.endsWith('/')) await mkdir(new URL('.' + path, out), { recursive: true });
  await write(path.slice(1) + (path.endsWith('/') ? 'index.html' : ''), body);
}
await write(
  '_headers',
  '/*\n  X-Robots-Tag: noindex\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n',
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
  assert.match(html, /noindex/);
  assert.match(html, /12 January 2025/);
  assert.doesNotMatch(html, /<li>|rel="canonical"/);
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
