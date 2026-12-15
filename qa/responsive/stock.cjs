// Runs against runtime.cjs's disposable, loopback-only database and built apps.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { chromium, expect } = require('@playwright/test');
const { start, path, origins } = require('./runtime.cjs');

async function check(runtime, browser, app) {
  const mobile = app === 'mobile';
  const { db } = runtime;
  const key = randomUUID();
  const name = 'Stock ' + key.slice(0, 8);
  const oldName = 'Archived ' + key.slice(0, 8);
  const customer = 'Client ' + key.slice(0, 8);
  const phone = mobile ? '01012345679' : '01012345678';
  await db.query('INSERT INTO "Category"(id,name) VALUES ($1,$2)', [key, name + ' category']);
  await db.query(`INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice","retailPrice","archivedAt")
    VALUES ($1,$2,$1,$1,10,100,120,null),($3,$4,$3,$1,10,150,150,now())`, [key, name, 'old-' + key, oldName]);
  await db.query(`INSERT INTO "Customer"(id,name,phone,"updatedAt") VALUES ($1,$2,$3,now())`, [key, customer, phone]);
  const product = async () => (await db.query(`SELECT "lowStockThreshold" AS threshold, "baseSellingPrice"::float AS price,
    "retailPrice"::float AS retail FROM "Product" WHERE id=$1`, [key])).rows[0];
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
  });
  await context.route('**/*', route => Object.values(origins).includes(new URL(route.request().url()).origin)
    ? route.continue() : route.abort());
  await context.addCookies([runtime.cookie(app, 'ROOT')]);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const go = async (screen, locale = 'en') => {
    if (page.url() !== 'about:blank') await page.waitForLoadState('networkidle');
    const response = await page.goto(path(app, screen, locale));
    assert.equal(response.status(), 200);
  };
  const button = name => page.getByRole('button', { name, exact: true });
  try {
    const incoming = mobile ? '/inventory?tab=movements&sub=incoming' : '/incoming';
    await go(incoming, 'ar');
    const guide = page.getByRole('link', { name: mobile ? 'فتح توريدات الموردين' : 'استلام من مورد', exact: true });
    await page.waitForLoadState('networkidle');
    await guide.click();
    await expect(page).toHaveURL(path(app, '/suppliers/incoming', 'ar'));

    await go(incoming);
    await button('Direct stock in').click();
    const form = mobile ? page.getByRole('dialog') : page.locator('form').filter({ has: button('Confirm Receipt') });
    await expect(form).toContainText('Supplier balances stay unchanged');
    await form.locator('select').selectOption(key);
    await form.locator('input[type=number]').fill('6');
    let prompt;
    page.once('dialog', d => {prompt=d.message(); return d.dismiss()});
    await form.getByRole('button',{name:mobile?'Close':'Discard',exact:true}).click();
    assert.match(prompt,/unsaved changes/i);
    await expect(form.locator('input[type=number]')).toHaveValue('6');
    await button(mobile ? 'Add to Inventory' : 'Confirm Receipt').click();
    await expect(form).toBeHidden();
    const movement = await db.query(`SELECT t."supplierId", i.quantity FROM "Transaction" t
      JOIN "TransactionItem" i ON i."transactionId"=t.id WHERE i."productId"=$1`, [key]);
    assert.deepEqual(movement.rows, [{ supplierId: null, quantity: 6 }]);

    await go(mobile ? '/inventory' : '/products');
    await page.getByPlaceholder(mobile ? 'Name, SKU or category' : 'Search products...').filter({ visible: true }).fill(name);
    const item = page.getByText(name, { exact: true });
    await expect(item).toBeVisible();
    const low = page.getByRole('button', { name: /^Low stock \(/ });
    await low.click();
    await expect(item).toBeVisible();
    await (mobile ? button('Edit ' + name) : button('Edit product')).click();
    const threshold = page.getByLabel('Low stock threshold (at or below)');
    await expect(threshold).toHaveValue('10');
    await threshold.fill('5');
    await button(mobile ? 'Save changes' : 'Update').click();
    await expect(threshold).toBeHidden();
    await expect(item).toBeHidden();
    assert.deepEqual(await product(), { threshold: 5, price: 100, retail: 120 });
    await low.click();
    await expect(item).toBeVisible();

    await go(mobile ? '/inventory?tab=pricing' : '/pricing');
    await button(mobile ? 'Bulk % Adjust' : 'Bulk Update').click();
    await page.locator('#bulk-pct').fill('10');
    await button('Preview changes').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Products affected');
    await expect(dialog).toContainText('+10%');
    await expect(dialog).not.toContainText(oldName);
    const preview = dialog.locator('tbody').filter({ hasText: name });
    for (const amount of ['100.00', '110.00', '120.00', '132.00']) await expect(preview).toContainText(amount);
    assert.equal((await product()).price, 100);
    await button('Confirm price changes').click();
    await expect(dialog).toBeHidden();
    assert.deepEqual(await product(), { threshold: 5, price: 110, retail: 132 });
    assert.equal((await db.query('SELECT "baseSellingPrice"::float AS price FROM "Product" WHERE id=$1', ['old-' + key])).rows[0].price, 150);

    await go('/customers', 'ar');
    const search = page.getByPlaceholder(mobile ? 'بحث بالاسم أو الهاتف أو المحافظة...' : 'البحث بالاسم أو الهاتف...');
    const match = page.getByText(customer, { exact: true });
    for (const query of [mobile ? '+٢٠ ١٠ ١٢٣٤ ٥٦٧٩' : '+٢٠ ١٠ ١٢٣٤ ٥٦٧٨', phone, '0020 ' + phone.slice(1)]) {
      await search.fill('no matches here');
      await expect(match).toBeHidden();
      await search.fill(query);
      await expect(match).toBeVisible();
    }
    await page.waitForLoadState('networkidle');
    assert.deepEqual(errors, []);
    console.log(app, 'stock guidance, direct receipt, threshold, bulk price preview/save, phone search passed');
  } catch (error) {
    console.error(app, page.url(), (await page.locator('body').innerText()).slice(-1200));
    throw error;
  } finally {
    await context.close();
  }
}

(async () => {
  const runtime = await start();
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.ZONE_QA_CHROME || '/opt/google/chrome/chrome' });
    for (const app of ['website', 'mobile']) await check(runtime, browser, app);
    assert.equal(runtime.proxyErrors.size, 0);
  } finally {
    await browser?.close();
    await runtime.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
