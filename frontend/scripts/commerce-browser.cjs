const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { mkdir } = require('node:fs/promises');
const { resolve } = require('node:path');

const url = process.env.FULVORYN_URL || 'http://127.0.0.1:8080';
const password = process.env.FULVORYN_DEMO_PASSWORD;
const screenshots = process.env.FULVORYN_SCREENSHOT_DIR;

async function signIn(page, role) {
  await page.getByLabel('Email', { exact: true }).fill(role + '@fulvoryn.example');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

async function main() {
  assert.ok(password, 'Set FULVORYN_DEMO_PASSWORD to the seeded demo password.');
  const browser = await chromium.launch({ executablePath: process.env.FULVORYN_CHROMIUM });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url + '/store');
    await signIn(page, 'shopper');
    await page.getByLabel('Search products').fill('Field backpack');
    await page.getByRole('button', { name: 'Save to wishlist · Field backpack' }).click();
    await page.getByRole('button', { name: 'Remove Field backpack', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Remove Field backpack', exact: true }).click();
    await page.getByRole('heading', { name: 'Field backpack', exact: true }).getByRole('link').click();
    await page.getByRole('combobox', { name: 'Variant' }).selectOption('FIELD-02');
    await page.getByText(/units across the network/).waitFor();
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      await page.screenshot({ path: resolve(screenshots, 'product-detail.png'), fullPage: true });
    }
    await page.getByRole('button', { name: 'Back to catalog' }).click();
    await page.getByLabel('Search products').fill('Field backpack');
    await page.getByRole('button', { name: 'Add Field backpack to cart' }).click();
    await page.getByRole('button', { name: 'Profile and saved addresses' }).click();
    await page.getByLabel('Display name').fill('Demo Shopper');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await page.getByText('Profile saved.').waitFor();
    await page.getByLabel('Address label').fill('Playwright address');
    await page.getByLabel('Saved destination').selectOption('Mumbai');
    await page.getByLabel('Street address').fill('Fictional Playwright address');
    await page.getByRole('button', { name: 'Save address' }).click();
    await page.getByLabel('Use saved address').selectOption({label:'Playwright address'});
    await page.getByRole('button', { name: 'Preview delivery' }).click();
    await page.getByText(/Estimated total/).waitFor();
    const responsePromise = page.waitForResponse(response =>
      response.url().endsWith('/api/shop/checkout') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Submit sandbox checkout' }).click();
    const response = await responsePromise;
    assert.equal(response.status(), 200);
    const order = await response.json();
    assert.equal(order.status, 'CONFIRMED');
    const trackingResponse = await page.request.post(url + '/api/auth/login', {
      data: { email: 'shopper@fulvoryn.example', password },
    });
    const { token } = await trackingResponse.json();
    const tracking = await page.request.get(url + '/api/shop/orders/' + order.id, {
      headers: { Authorization: 'Bearer ' + token },
    });
    const shipment = (await tracking.json()).shipments[0];
    assert.equal(shipment.city, 'Mumbai');
    await page.getByRole('heading', { name: 'Tracking' }).waitFor();
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      await page.screenshot({ path: resolve(screenshots, 'storefront.png'), fullPage: true });
    }
    for (const width of [320, 375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `overflow at ${width}`);
    }
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, 'warehouse');
    const task = page.locator('article.task').filter({ hasText: shipment.id });
    for (const action of ['Start picking', 'Confirm packing', 'Dispatch shipment', 'Mark delivered']) {
      await task.getByRole('button', { name: action }).click();
    }
    await task.getByText(/DELIVERED/).waitFor();
    await page.getByRole('combobox', { name: 'Transfer stock' }).selectOption({label:'Mumbai · Field journal'});
    await page.getByRole('combobox', { name: 'Transfer destination' }).selectOption({label:'Delhi'});
    await page.getByRole('button', { name: 'Dispatch transfer' }).click();
    const transfer = page.locator('article.task').filter({hasText:'JOURNAL-01 × 1 · In transit'}).first();
    await transfer.waitFor();
    if (screenshots) await page.screenshot({ path: resolve(screenshots, 'warehouse.png'), fullPage: true });
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, 'delhi-warehouse');
    const inbound = page.locator('article.task').filter({hasText:'JOURNAL-01 × 1 · In transit'}).first();
    await inbound.getByRole('button', { name: 'Receive transfer' }).click();
    await page.getByText('JOURNAL-01 × 1 · Received').first().waitFor();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, 'shopper');
    await page.getByRole('button', { name: /Mumbai · DELIVERED/ }).first().click();
    await page.getByText('Status DELIVERED', { exact: true }).waitFor();
    await page.getByLabel('Return reason').fill('Browser return for ' + order.id);
    await page.getByRole('button', { name: 'Request return', exact: true }).click();
    await page.getByText('FIELD-01 × 1 · REQUESTED').waitFor();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, 'operations');
    await page.getByRole('heading', { name: 'Orders by status' }).waitFor();
    await page.getByText('DELIVERED', { exact: true }).waitFor();
    await page.getByLabel('Order UUID').fill(order.id);
    await page.getByRole('button', { name: 'Inspect allocation' }).click();
    await page.getByRole('region', { name: 'Stored allocation candidates' }).waitFor();
    await page.getByText(/Selected hubs: Mumbai/).waitFor();
    if (screenshots) await page.screenshot({ path: resolve(screenshots, 'operations.png'), fullPage: true });
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, 'admin');
    await page.getByRole('heading', { name: 'Inventory control' }).waitFor();
    await page.getByRole('heading', { name: 'Policy history' }).waitFor();
    await page.getByLabel('Policy change reason').fill('Browser verified policy ' + order.id);
    await page.getByRole('button', { name: 'Publish policy version' }).click();
    await page.getByText(new RegExp('Browser verified policy ' + order.id)).waitFor();
    await page.getByRole('button', { name: 'Adjust Field journal in Chennai' }).click();
    const count = page.getByLabel('New stock count');
    await count.fill(String(Number(await count.inputValue()) + 1));
    await page.getByLabel('Adjustment reason').fill('Verified physical count');
    await page.getByRole('button', { name: 'Save adjustment' }).click();
    await page.getByText(/Verified physical count/).first().waitFor();
    if (screenshots) await page.screenshot({ path: resolve(screenshots, 'administration.png'), fullPage: true });
    const returnCard = page.locator('article.task').filter({ hasText: 'Browser return for ' + order.id });
    await returnCard.getByRole('button', { name: 'Receive and refund' }).click();
    await returnCard.getByText('FIELD-01 × 1 · REFUNDED').waitFor();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, 'shopper');
    await page.getByLabel('Search products').fill('Field journal');
    await page.getByRole('button', { name: 'Add Field journal to cart' }).click();
    await page.getByLabel('Use saved address').selectOption({label:'Playwright address'});
    await page.getByRole('button', { name: 'Submit sandbox checkout' }).click();
    await page.getByRole('button', { name: 'Cancel order', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm cancellation and refund' }).click();
    await page.getByText('Status CANCELLED', { exact: true }).waitFor();
    await page.getByText(/REFUND · SUCCEEDED/).waitFor();
    if (screenshots) await page.screenshot({ path: resolve(screenshots, 'order-refund.png'), fullPage: true });
    assert.deepEqual(errors, []);
    console.log('Commerce browser flow passed: customer checkout, warehouse dispatch and delivery, customer tracking, operations metrics, admin inventory adjustment, five widths.');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
