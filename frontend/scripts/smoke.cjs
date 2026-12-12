const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { mkdir } = require('node:fs/promises');
const { resolve } = require('node:path');

const baseUrl = process.env.FULVORYN_URL || 'http://127.0.0.1:3000';
const screenshotDir = process.env.FULVORYN_SCREENSHOT_DIR;

(async () => {
  const browser = await chromium.launch({executablePath: process.env.FULVORYN_CHROMIUM});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(baseUrl);
    const scenario = page.getByRole('combobox', {name: 'Scenario', exact: true});
    const run = page.getByRole('button', {name: 'Run simulation'});
    await scenario.selectOption('3');
    await run.click();
    await page.getByRole('heading', {name: 'Compare strategies'}).waitFor();
    assert.equal(await page.locator('.routes article').count() >= 2, true);
    await page.getByRole('combobox', {name: 'Inspect strategy'}).selectOption('MIN_SPLITS');
    assert.equal(await page.locator('.routes article').count(), 2);
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({path: resolve(screenshotDir, 'lab-desktop.png'), fullPage: true});
    }
    for (const width of [320,375,768,1024,1440]) {
      await page.setViewportSize({width, height: 900});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `overflow at ${width}`);
    }
    await page.setViewportSize({width:375,height:900});
    if (screenshotDir) await page.screenshot({path: resolve(screenshotDir, 'lab-mobile.png'), fullPage: true});
    await scenario.selectOption('5');
    await run.click();
    await page.getByText(/Unfulfilled · Field backpack/).waitFor();
    await page.getByRole('button', {name: 'Reset scenario'}).click();
    await page.getByText('Run a simulation to compare the six strategies.').waitFor();
    await scenario.selectOption('4');
    await run.click();
    await page.getByText('Warehouse offline', {exact:true}).waitFor();
    await page.getByRole('heading', {name:'Weighted score comparison'}).waitFor();
    assert.equal(await page.locator('.score-chart meter').count(), 6);
    await page.getByLabel('Maximum delivery days').fill('1');
    await run.click();
    await page.getByText('Exceeds delivery limit', {exact:true}).first().waitFor();
    assert.deepEqual(errors, []);
    console.log('Browser smoke passed: split strategy, shortage, reset, outage, 5 viewports');
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
