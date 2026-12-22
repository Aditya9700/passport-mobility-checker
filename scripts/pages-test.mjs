import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const base = process.argv[2] || 'http://127.0.0.1:8797';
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
    assert.match(res.headers()['x-robots-tag'] || '', /noindex/);
    assert.match(await p.innerText('body'), /12 January 2025/);
    if (path === '/passports/canada/') assert.equal((await p.reload()).status(), 200);
  }
  await p.waitForSelector('#passport-book[data-code="IN"] img');
  await p.click('#passport-open');
  await p.click('#modal [data-country="Canada"]');
  await p.waitForSelector('#passport-name:text-is("Canada")');
  await p.click('#atlas-view');
  await p.click('#list-view');
  await p.waitForSelector('#inline-results button');
  await p.click('#globe-view');
  await p.goto(base + '/?passport=JP');
  await p.waitForSelector('#passport-name:text-is("Japan")');
  assert.deepEqual(issues, []);
  console.log('Pages checks passed', base);
} finally {
  await browser.close();
}
