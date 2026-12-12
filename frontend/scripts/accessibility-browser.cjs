const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');

const url = process.env.FULVORYN_URL || 'http://127.0.0.1:8080';
const password = process.env.FULVORYN_DEMO_PASSWORD;

async function inspect(page, name) {
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => {
      const { scrollWidth } = document.documentElement;
      if (scrollWidth <= innerWidth) return { scrollWidth, viewport: innerWidth };
      const offenders = Array.from(document.querySelectorAll('body *'))
        .filter(element => element.getBoundingClientRect().right > innerWidth && !element.closest('.table-wrap'))
        .slice(0, 8)
        .map(element => ({
          tag: element.tagName.toLowerCase(),
          group: element.closest('[class]')?.getAttribute('class'),
        }));
      return { scrollWidth, viewport: innerWidth, offenders };
    });
    assert.ok(dimensions.scrollWidth <= dimensions.viewport, name + ' overflow at ' + width + ' ' + JSON.stringify(dimensions));
    const results = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
    assert.deepEqual(results.violations.map(v => ({ id:v.id, nodes:v.nodes.map(n => n.target) })), [],
      name + ' accessibility at ' + width);
  }
  await page.keyboard.press('Tab');
  await page.getByRole('link', {name:'Skip to content'}).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(':focus').getAttribute('id'), 'main-content', name + ' keyboard skip target');
  console.log(name + ': axe, viewport and keyboard checks passed');
}

async function main() {
  assert.ok(password, 'Set the isolated demo password');
  const browser = await chromium.launch({ executablePath: process.env.FULVORYN_CHROMIUM });
  try {
    const labContext = await browser.newContext();
    const lab = await labContext.newPage();
    await lab.goto(url);
    await lab.getByRole('button',{name:'Run simulation'}).click();
    await lab.getByRole('heading',{name:'Allocation results'}).waitFor();
    await lab.getByRole('heading',{name:'Weighted score comparison'}).waitFor();
    await inspect(lab,'Fulfilment Lab');
    await labContext.close();
    for (const [role,heading,name] of [
      ['shopper','Product catalog','Customer Storefront'],
      ['warehouse','Warehouse shipments','Warehouse Workspace'],
      ['operations','Orders by status','Operations Control Tower'],
      ['admin','Inventory control','Administration Console'],
    ]) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(url+'/store');
      await page.getByLabel('Email',{exact:true}).fill(role+'@fulvoryn.example');
      await page.getByLabel('Password',{exact:true}).fill(password);
      await page.getByRole('button',{name:'Sign in',exact:true}).click();
      await page.getByRole('heading',{name:heading,exact:true}).waitFor();
      if (role === 'warehouse') {
        await page.getByRole('region', { name: 'Warehouse stock counts' })
          .getByRole('rowheader', { name: 'Field journal', exact: true }).first().waitFor();
      }
      if (role === 'operations' || role === 'admin') {
        await page.getByText('Sandbox captured', { exact: true }).waitFor();
      }
      await inspect(page,name);
      await context.close();
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
