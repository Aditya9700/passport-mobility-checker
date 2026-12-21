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
  assert.equal(urls.length, 5);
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
  assert.match(render(hub, [], true).body, /noindex/);
  assert.doesNotMatch(render('/sitemap.xml', [], true).body, /india/);
  assert.equal(render(path, [{ ...fixture, evidence: 'javascript:void(0)' }], true).status, 404);
  delete process.env.PUBLIC_ORIGIN;
  assert.doesNotMatch(page(path).body, /canonical/);
});
