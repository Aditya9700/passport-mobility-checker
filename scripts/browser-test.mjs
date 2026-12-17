import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const browser = await chromium.launch({ channel: process.env.ATLAS_BROWSER || 'chrome' });
const external = process.env.ATLAS_TEST_PORT;
const web =
  !external &&
  spawn(process.execPath, ['scripts/serve.mjs', '--api'], {
    env: { ...process.env, PORT: '3913' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
try {
  if (web) await once(web.stdout, 'data');
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(6000);
  const errors = [],
    urls = [];
  page.on('pageerror', (error) => {
    console.error(error);
    errors.push(error.message);
  });
  page.on('request', (request) => urls.push(request.url()));
  await page.route(/^https:/, (route) => route.abort());
  page.setDefaultNavigationTimeout(20000);
  await page.goto('http://127.0.0.1:' + Number(external || 3913), {
    waitUntil: 'domcontentloaded',
  });
  if (external) {
    assert.equal(
      (await page.request.get(new URL('/assets/matrix.csv', page.url()).href)).status(),
      404,
    );
  }
  const visible = (selector) => page.locator(selector).first().waitFor();
  const click = (selector) => page.locator(selector).first().click();
  const choose = async (name) => {
    await click('#passport-open');
    await click('#modal [data-country="' + name + '"]');
  };
  await visible('#score-number:text-is("58")');
  await visible('#destination-copy a');
  await visible('#passport-open small:has-text("2025-01-12")');
  assert.equal(await page.textContent('#coverage-value'), '29%');
  assert.ok(!urls.some((url) => url.includes('/rankings')));
  const count = () => urls.filter((url) => url.includes('/api/')).length;
  const before = count();
  await click('#atlas-view');
  const box = await page.locator('canvas').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await click('#globe-view');
  await click('#list-view');
  await click('[data-stat="free"]');
  assert.equal(await page.locator('#inline-results button').count(), 27);
  await page.fill('#inline-search', 'Thailand');
  assert.equal(count(), before);
  await click('[data-filter="all"]');
  await page.fill('#inline-search', 'Japan');
  await click('#inline-results [data-country="Japan"]');
  await visible('#destination-copy a');
  await click('#use-passport');
  await visible('#passport-name:text-is("Japan")');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await visible('#passport-name:text-is("Japan")');
  await visible('#destination-copy a');
  await click('#rankings-nav');
  await visible('#modal .row-rank');
  assert.equal(await page.locator('#modal .row-rank').count(), 199);
  await click('#modal [data-country="India"]');
  await visible('#score-number:text-is("58")');
  console.log('Passed views, filters, details, saved passport and rankings');
  let releaseSlow;
  const slow = new Promise((resolve) => {
    releaseSlow = resolve;
  });
  await page.route(
    '**/passports/JP?*',
    async (route) => {
      await slow;
      await route.continue();
    },
    { times: 1 },
  );
  await choose('Japan');
  await choose('Canada');
  await visible('#passport-name:text-is("Canada")');
  releaseSlow();
  await visible('#destination-copy a');
  assert.equal(await page.textContent('#passport-name'), 'Canada');
  await page.route('**/passports/JP?*', (route) => route.fulfill({ status: 503 }), { times: 2 });
  await choose('Japan');
  await visible('#policy-status button');
  assert.equal(await page.textContent('#passport-name'), 'Canada');
  assert.equal(await page.evaluate(() => localStorage.getItem('atlas-passport')), 'Canada');
  await page.route('**/passports/IN?*', (route) => route.fulfill({ status: 410 }), { times: 1 });
  await choose('India');
  await visible('#score-number:text-is("58")');
  await page.route('**/api/v1/manifest', (route) => route.fulfill({ status: 503 }), { times: 2 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await visible('#policy-status button');
  assert.equal(await page.textContent('#score-number'), '—');
  await click('#atlas-view');
  await click('#policy-status button');
  await visible('#score-number:text-is("58")');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await click('#list-view');
    await visible('#inline-results button');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await click('#globe-view');
  }
  assert.deepEqual(errors, []);
  assert.ok(!urls.some((url) => url.includes('matrix.csv')));
  console.log('Passed rapid switching, retired release, outage recovery and mobile layout');
} finally {
  if (web) web.kill();
  await browser.close();
}
