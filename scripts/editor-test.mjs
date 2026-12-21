import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const password = process.env.ATLAS_TEST_PASSWORD;
const port = Number(process.env.ATLAS_TEST_PORT);
if (!password || !port || process.env.ATLAS_DISPOSABLE !== 'yes')
  throw new Error('Requires a disposable test stack');
const base = 'http://127.0.0.1:' + port;
const browser = await chromium.launch({ channel: process.env.ATLAS_BROWSER || 'chrome' });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.route(/^https:/, (route) => route.abort());
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base + '/admin');
  await page.fill('#password', password);
  await page.click('#login button');
  await page.waitForSelector('article');
  assert.equal(await page.locator('article').count(), 198);
  async function selectThailand() {
    await page.fill('input[placeholder^="Search"]', 'Thailand');
    await page.click('article button');
    await page.waitForSelector('#editor');
  }
  async function save() {
    const saved = page.waitForResponse((r) => r.request().method() === 'PUT');
    await page.click('#publish');
    assert.equal((await saved).status(), 200);
    await page.waitForSelector('#list');
  }
  await selectThailand();
  await page.selectOption('#editor [name=status]', 'conditional');
  await page.fill('#editor [name=conditions]', 'Synthetic test condition');

  await save();
  const site = await browser.newPage();
  await site.route(/^https:/, (route) => route.abort());
  await site.goto(base);
  await site.waitForSelector('#destination-status:text-is("Conditional access")', {
    timeout: 8000,
  });
  assert.match(await site.innerText('#destination-copy'), /Synthetic test condition/);
  await site.click('#list-view');
  await site.click('[data-stat=conditional]');
  assert.equal(await site.locator('#inline-results [data-country=Thailand]').count(), 1);
  await selectThailand();
  assert.equal(await page.inputValue('#editor [name=status]'), 'conditional');
  await page.click('#verification summary');
  await page.fill('#editor [name=evidence]', 'https://example.org/fixture');
  await page.fill('#editor [name=verified]', new Date().toISOString().slice(0, 10));
  await page.check('#editor [name=confirmed]');
  await save();
  await page.waitForSelector('#message:text-matches("Version [a-f0-9-]{36}")');
  assert.equal((await page.request.get(base + '/visa-requirements/india/thailand/')).status(), 404);
  await page.click('#monitor');
  await page.waitForSelector('#check');
  assert.equal(await page.locator('article').count(), 3);
  await page.setViewportSize({ width: 360, height: 800 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click('#policies');
  await selectThailand();
  await page.selectOption('#editor [name=status]', 'required');
  await save();
  await site.reload();
  await site.waitForSelector('#destination-status:text-is("Visa required")');
  await page.click('#routes');
  await page.click('#add-route');
  await page.selectOption('#route-form [name=dest]', 'UZ');
  await page.fill('#route-form [name=stay]', '30 days');
  await page.fill('#route-form [name=conditions]', 'Synthetic route');
  await page.click('#route-save');
  await page.waitForSelector('#message:has-text("saved")');
  await page.fill('#search', 'Uzbekistan');
  await page.click('article button:text("Edit")');
  await page.fill('#route-form [name=stay]', '15 days');
  await page.click('#route-save');
  await page.waitForSelector('article:has-text("15 days")');
  await site.reload();
  await site.click('[data-visa=us]');
  await site.click('#visa-results');
  await site.click('#inline-results [data-country=Uzbekistan]');
  assert.equal(await site.textContent('#destination-stay'), '15 days');
  page.once('dialog', (dialog) => dialog.accept());
  await page.click('article button:text("Remove")');
  await page.waitForSelector('#message:has-text("removed")');
  await site.reload();
  await site.click('[data-visa=us]');
  await site.click('#visa-results');
  assert.equal(await site.locator('#inline-results [data-country=Uzbekistan]').count(), 0);
  await page.click('#logout');
  await page.waitForSelector('#login');
  assert.deepEqual(errors, []);
  console.log('Passed manual edits, monitoring, mobile and sign-out');
} finally {
  await browser.close();
}
