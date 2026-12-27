import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const base = process.argv[2] || 'http://127.0.0.1:8797';
const origin =
  process.env.PUBLIC_ORIGIN ||
  (base.startsWith('https:') && !base.includes('neon-stage.') ? base : '');
const browser = await chromium.launch({ channel: process.env.ATLAS_BROWSER || 'chrome' });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(10000);
  const issues = [];
  p.on('request', (r) => {
    if (r.url().includes('/api/')) issues.push(r.url());
  });
  p.on('pageerror', (e) => issues.push(e.message));
  p.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('not-a-passport')) issues.push(r.url());
  });
  await p.route('https://fonts.**', (r) => r.abort());
  for (const path of [
    '/passports/',
    '/passports/india/',
    '/passports/canada/',
    '/about/',
    '/methodology/',
    '/passports/not-a-passport/',
    '/',
  ]) {
    const res = await p.goto(base + path, { waitUntil: 'domcontentloaded' });
    assert.equal(res.status(), path.includes('not-a-passport') ? 404 : 200, path);
    if (origin) {
      assert.doesNotMatch(res.headers()['x-robots-tag'] || '', /noindex/);
      if (res.status() === 200)
        assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'), origin + path);
    } else assert.match(res.headers()['x-robots-tag'] || '', /noindex/);
    assert.match(await p.content(), /24 December 2026/);
    if (path === '/passports/canada/') {
      await p.waitForSelector('#passport-name:text-is("Canada")');
      await p.click('#route-list');
      await p.waitForSelector('#profile-info:visible');
    }
    if (path === '/passports/canada/') assert.equal((await p.reload()).status(), 200);
  }
  await p.waitForSelector('#passport-book[data-code="IN"] img');
  await p.waitForSelector('#score-number:text-is("58")');
  await p.keyboard.press('/');
  await p.fill('#destination-query', 'Hong Kong');
  await p.keyboard.press('Enter');
  await p.waitForSelector('#destination-stay:text-is("14 days")');
  assert.match(await p.innerText('#destination-copy'), /PAR/);
  await p.click('#passport-open');
  await p.click('#modal [data-country="Canada"]');
  await p.waitForSelector('#passport-name:text-is("Canada")');
  await p.click('#atlas-view');
  await p.click('#list-view');
  await p.waitForSelector('#inline-results button');
  await p.click('#globe-view');
  await p.goto(base + '/?passport=JP');
  await p.waitForSelector('#passport-name:text-is("Japan")');
  await p.click('#rankings-nav');
  await p.waitForSelector('#rank-list .rank-open');
  const xml = await (await p.request.get(base + '/sitemap.xml')).text();
  assert.equal(
    (xml.match(/<loc>[^<]+\/passports\/[^/]+\/<\/loc>/g) || []).length,
    origin ? 199 : 0,
  );
  assert.deepEqual(issues, []);
  console.log('Pages checks passed', base);
} finally {
  await browser.close();
}
