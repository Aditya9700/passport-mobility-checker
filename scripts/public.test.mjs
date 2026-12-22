import test from 'node:test';
import assert from 'node:assert/strict';
import { render, staticPaths } from '../apps/api/public.ts';

const path = '/visa-requirements/india/japan/';
const hub = '/passports/india/';
const fixture = {
  dest: 'JP',
  conditions: 'Fixture <only>',
  status: 'required',
  evidence: 'https://example.org/fixture',
  verified: '2026-01-01',
  stay_days: 7,
};
test('static output cannot enable indexing', () => {
  process.env.PUBLIC_ORIGIN = 'https://passportclarity.com';
  process.env.PUBLIC_INDEXING = 'true';
  for (const p of staticPaths.filter((p) => p.endsWith('/'))) {
    const { body } = render(p);
    assert.match(body, /noindex/);
    assert.doesNotMatch(body, /canonical/);
    assert.doesNotMatch(body, /January 2025 archive<\/h2>|matrix\.csv/);
  }
  assert.doesNotMatch(render('/sitemap.xml').body, /<loc>/);
  assert.doesNotMatch(render('/robots.txt').body, /Sitemap:/);
});
test('one set of links, breadcrumbs, canonicals and sitemap entries', () => {
  process.env.PUBLIC_ORIGIN = 'https://passportclarity.com';
  process.env.PUBLIC_INDEXING = 'true';
  const page = (p) => render(p, [fixture], true);
  const urls = [
    ...page('/sitemap.xml').body.matchAll(/<loc>https:\/\/passportclarity.com([^<]+)<\/loc>/g),
  ];
  assert.equal(urls.length, 204);
  for (const [, p] of urls) {
    const { body, status } = page(p);
    assert.equal(status, 200);
    assert.equal(body.match(/rel="canonical"/g).length, 1);
    assert.ok(body.includes('href="https://passportclarity.com' + p + '"'));
    assert.match(body, /og:site_name" content="Passport Clarity/);
    if (p !== '/') {
      assert.match(body, /BreadcrumbList/);
      assert.doesNotMatch(body, /d3.min/);
    }
  }
  assert.ok(page(hub).body.includes(path));
  assert.match(page(path).body, /Fixture &lt;only&gt;/);
  assert.equal(page(path.slice(0, -1)).location, path);
  assert.equal(page(path + 'index.html').status, 308);
  assert.equal(page('/visa-requirements/india/unknown/').status, 404);
  assert.equal(render(path, [], true).status, 404);
  assert.doesNotMatch(render(hub, [], true).body, /noindex/);
  const xml = render('/sitemap.xml', [], true).body;
  assert.doesNotMatch(xml, /visa-requirements/);
  const listed = [
    ...xml.matchAll(/<loc>https:\/\/passportclarity.com(\/passports\/[^/]+\/)<\/loc>/g),
  ].map((m) => m[1]);
  assert.deepEqual(listed.sort(), [...profiles.keys()].sort());
  for (const url of listed) {
    const { status, body } = render(url, [], true);
    assert.equal(status, 200);
    assert.ok(body.includes('rel="canonical" href="https://passportclarity.com' + url + '"'));
    assert.doesNotMatch(body, /noindex/);
    assert.match(body, /12 January 2025/);
    assert.doesNotMatch(body, /<li>/);
  }
  assert.equal(render(path, [{ ...fixture, evidence: 'javascript:void(0)' }], true).status, 404);
  delete process.env.PUBLIC_ORIGIN;
  assert.doesNotMatch(page(path).body, /canonical/);
});

import { profiles } from '../apps/api/public.ts';
import { snapshot } from './snapshot.mjs';
test('directory links to 199 distinct profiles with complete historical coverage', () => {
  const directory = render('/passports/').body;
  const titles = new Set();
  assert.equal(profiles.size, 199);
  for (const [url, country] of profiles) {
    assert.ok(directory.includes('href="' + url + '"'));
    const entries = snapshot(url);
    assert.equal(entries.length, 198);
    assert.ok(!entries.some((e) => e.dest === country.code));
    const { body, status } = render(url, [], false, entries);
    assert.equal(status, 200);
    assert.equal(body.match(/<li>/g).length, 198);
    assert.match(body, /January 2025 archive/);
    assert.match(body, /BreadcrumbList/);
    assert.ok(body.includes('/?passport=' + country.code));
    assert.equal(render(url.slice(0, -1)).location, url);
    assert.equal(render(url + 'index.html').location, url);
    titles.add(body.match(/<title>(.*?)<\/title>/)[1]);
  }
  assert.equal(titles.size, 199);
  assert.equal(render('/passports/unknown/').status, 404);
});
