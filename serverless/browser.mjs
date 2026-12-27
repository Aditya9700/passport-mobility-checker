import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { profiles } from '../apps/api/public.ts';
const site = process.argv[2] || 'https://neon-stage.passport-clarity-preview.pages.dev';
const browser = await chromium.launch({ channel: process.env.ATLAS_BROWSER || 'chrome' });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(15000);
  let calls = 0;
  p.on('request', (r) => {
    if (r.url().includes('/api/')) calls++;
  });
  await p.route('https://fonts.**', (r) => r.abort());
  await p.goto(site + '/?passport=IN');
  await p.waitForSelector('#score-number:text-is("58")');
  assert.equal(calls, 0);
  await p.keyboard.press('/');
  await p.fill('#destination-query', 'Hong Kong');
  await p.keyboard.press('Enter');
  await p.click('#live-area button');
  await p.waitForSelector('#live-area p:has-text("Manual update")');
  await p.route('**/api/visa/**', (r) => r.abort());
  await p.click('#live-area button');
  await p.waitForSelector('#live-area p:has-text("unavailable")');
  await p.unroute('**/api/visa/**');
  await p.route('**/api/visa/**', (r) =>
    r.fulfill({ json: { origin: 'IN', destination: 'HK', status: 'unknown', expired: true } }),
  );
  await p.click('#live-area button');
  await p.waitForSelector('#destination-status:text-is("Unconfirmed")');
  assert.ok(!(await p.innerText('#destination-stay')).includes('14'));
  await p.route('**/assets/world*.json', (r) => r.abort());
  await p.reload();
  await p.waitForSelector('#inline-results button');
  await p.goto(site + '/passports/india/');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log('Mobile, explicit live check, outage, expired result and missing map passed');
  if (process.argv.includes('--all')) {
    const titles = new Set(),
      heads = new Set(),
      descriptions = new Set();
    const paths = [...profiles.keys()];
    for (let i = 0; i < paths.length; i += 6)
      await Promise.all(
        paths.slice(i, i + 6).map(async (path) => {
          const response = await p.request.get(site + path);
          assert.equal(response.status(), 200, path);
          const html = await response.text();
          assert.match(html, /BreadcrumbList/);
          assert.match(html, /24 December 2026/);
          assert.match(html, /noindex/);
          titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
          heads.add(html.match(/<h1>(.*?)<\/h1>/)[1]);
          descriptions.add(html.match(/name="description" content="(.*?)"/)[1]);
        }),
      );
    for (const set of [titles, heads, descriptions]) assert.equal(set.size, 199);
    console.log('All 199 profiles passed');
  }
} finally {
  await browser.close();
}
