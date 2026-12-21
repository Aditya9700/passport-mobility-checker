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
  await visible('#passport-book[data-code="IN"] img');
  await click('#passport-book');
  await visible('.cover-preview img');
  await click('#modal-close');
  await click('#about-nav');
  await visible('#example-country:text-is("India")');
  await visible('#example-total:text-is("58")');
  await visible('#about-land path[d]');
  await click('#cover-credits summary');
  await visible('#cover-credits li');
  assert.equal(await page.locator('#cover-credits li').count(), 199);
  await click('#explore-nav');
  await visible('#destination-copy a');
  assert.doesNotMatch(await page.innerText('.passport-panel'), /Dataset|\d+\/\d+ known/i);
  assert.equal(await page.textContent('#coverage-value'), '29%');
  assert.ok(!urls.some((url) => url.includes('/rankings')));
  await click('[data-visa="us"]');
  await click('#about-nav');
  await visible('#example-total:text-is("58")');
  await click('#about-explore');
  await click('#visa-results');
  const routeStatus = (name) =>
    page.textContent('#inline-results [data-country="' + name + '"] .status-badge');
  assert.equal(await routeStatus('United States'), 'Visa held');
  assert.equal(await routeStatus('United Arab Emirates'), 'Visa on arrival');
  await click('#inline-results [data-country="United Arab Emirates"]');
  await visible('#destination-copy:has-text("14 days")');
  assert.equal(await page.locator('#destination-copy a[href*="cntraveller.in"]').count(), 0);
  await click('[data-visa="schengen"]');
  await click('[data-visa="uk"]');
  assert.equal(await routeStatus('France'), 'Visa held');
  assert.equal(await routeStatus('United Kingdom'), 'Visa held');
  assert.equal(await routeStatus('Turkey'), 'e-Visa');
  assert.equal(await routeStatus('Singapore'), 'Transit only');
  await click('#inline-results [data-country="Philippines"]');
  assert.equal(await page.locator('.route-line').count(), 3);
  await visible('.route-line:has-text("Schengen"):has-text("30 days")');
  await visible('.route-line:has-text("UK Visitor"):has-text("14 days")');
  assert.equal(await page.locator('#inline-results [data-country="Peru"]').count(), 1);
  await choose('Canada');
  await visible('#passport-name:text-is("Canada")');
  assert.equal(await page.isVisible('#visa-panel'), false);
  await choose('India');
  await click('#visa-clear');
  await visible('#score-number:text-is("58")');
  await visible('#destination-copy a');
  await click('#globe-view');
  console.log('Passed combined visa routes and passport isolation');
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
  await visible('#ranking-results .row-rank');
  assert.equal(await page.locator('#ranking-results .row-rank').count(), 199);
  await visible('.compare-card:nth-child(2) .compare-bar');
  await visible('.compare-identity strong:text-is("Japan")');
  await click('.compare-identity');
  await page.fill('.compare-menu:visible input', 'Spain');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await visible('.compare-identity strong:text-is("Spain")');
  await click('.compare-card:last-child .compare-identity');
  assert.equal(await page.locator('.compare-menu:visible [data-choice="ES"]').count(), 0);
  await page.fill('.compare-menu:visible input', 'Canada');
  await click('[data-choice="CA"]');
  await visible('.compare-identity strong:text-is("Canada")');
  await page.fill('#rank-search', 'korea');
  await click('[data-compare="KR"]');
  await visible('#compare-summary:has-text("share rank")');
  await page.selectOption('#rank-region', 'Europe');
  await visible('#rank-empty');
  await click('#rank-empty button');
  await click('[data-order="name"]');
  assert.equal(await page.locator('.rank-identity').first().innerText(), 'Afghanistan');
  await click('[data-order="rank"]');
  await click('#rank-help');
  await visible('#modal-title:text-is("How rankings work")');
  await click('#modal-close');
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await click('#about-nav');
  await visible('#about h1');
  assert.equal(await page.isVisible('#world'), false);
  await page.goBack();
  await click('#ranking-results [data-country="India"]');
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
    await page.keyboard.press('/');
    await visible('#destination-query');
    await page.keyboard.type('Japan');
    await page.keyboard.press('Enter');
    await visible('#destination-name:text-is("Japan")');
    await page.waitForFunction(() => {
      const rect = document.querySelector('#destination-status').getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= innerHeight;
    });
  }
  assert.deepEqual(errors, []);
  assert.ok(!urls.some((url) => url.includes('matrix.csv')));
  console.log('Passed rapid switching, retired release, outage recovery and mobile layout');
} finally {
  if (web) web.kill();
  await browser.close();
}
