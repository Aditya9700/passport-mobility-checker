import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { profiles } from '../apps/api/public.ts';
import { siteOrigin } from './domain.mjs';
const origin = siteOrigin(process.env);
const root = 'dist-pages/';
const read = (p) => readFileSync(root + p, 'utf8');
const xml = read('sitemap.xml');
const robots = read('robots.txt');
const titles = new Set(),
  descriptions = new Set(),
  heads = new Set();
for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  assert.doesNotMatch(file.name, /\.env|\.csv|\.dump|admin|\.sql|\.pem|\.ps1/);
  if (/\.(js|html|json|txt|xml)$/.test(file.name)) {
    const text = readFileSync(file.parentPath + '/' + file.name, 'utf8');
    assert.doesNotMatch(
      text,
      /postgres(?:ql)?:\/\/|-----BEGIN [A-Z ]*PRIVATE KEY|ATLAS_ADMIN_HASH|visa_candidate|pc_editor|NEON_API_KEY/,
      'Restricted content detected in ' + file.name,
    );
  }
}
for (const [path, { code }] of profiles) {
  const html = read(path.slice(1) + 'index.html');
  const data = JSON.parse(read('assets/release/passports/' + code + '.json'));
  assert.equal(Object.keys(data.destinations).length, 198);
  assert.ok(!data.destinations[code]);
  assert.equal(
    Object.values(data.counts).reduce((a, b) => a + b),
    198,
  );
  titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
  heads.add(html.match(/<h1>(.*?)<\/h1>/)[1]);
  descriptions.add(html.match(/name="description" content="(.*?)"/)[1]);
  assert.match(html, /BreadcrumbList/);
  assert.ok(html.includes('href="/?passport=' + code + '"'));
  if (origin) {
    for (const tag of ['rel="canonical" href', 'property="og:url" content'])
      assert.ok(html.includes(tag + '="' + origin + path + '"'));
    assert.ok(xml.includes('<loc>' + origin + path + '</loc>'));
  } else assert.match(html, /noindex/);
}
for (const set of [titles, heads, descriptions]) assert.equal(set.size, 199);
if (origin) {
  assert.ok(robots.includes(origin + '/sitemap.xml'));
  for (const [, url] of xml.matchAll(/<loc>(.*?)<\/loc>/g)) {
    assert.equal(new URL(url).origin, origin);
    assert.ok(read(new URL(url).pathname.slice(1) + 'index.html').includes('href="' + url + '"'));
  }
} else {
  assert.doesNotMatch(robots, /Sitemap:/);
  assert.doesNotMatch(xml, /<loc>/);
}
console.log('Verified host, metadata, inventory, release fields and 39402 pairs');
