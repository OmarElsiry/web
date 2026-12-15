// Run from the project root after the local fixture and standalone builds are ready.
// The runtime accepts only the isolated fixture DB on loopback.
const assert = require('node:assert/strict');
const { randomUUID, randomInt } = require('node:crypto');
const { chromium, expect } = require('@playwright/test');
const { start, path, origins } = require('./runtime.cjs');

const suffix = randomUUID().slice(0, 8);
const product = 'Checkout ' + suffix;
const sku = 'SKU-501-' + suffix;
const buyer = 'عميل Checkout ' + suffix;
const phone = '010' + randomInt(10000000, 100000000);
const query = ('+20 ' + phone.slice(1, 4) + '-' + phone.slice(4)).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

async function seed(db) {
  await db.query('INSERT INTO "Category"(id,name) VALUES ($1,$1)', [product]);
  await db.query(`INSERT INTO "Location"(id,name,type) SELECT $1,$1,'WAREHOUSE'
    WHERE NOT EXISTS (SELECT FROM "Location" WHERE type='WAREHOUSE')`, [product]);
  await db.query(`INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
    VALUES ($1,$1,$2,$1,42,80.25)`, [product, sku]);
  await db.query(`INSERT INTO "Inventory"(id,"productId","locationId",quantity)
    SELECT $1,$1,id,10 FROM "Location" WHERE type='WAREHOUSE' ORDER BY name,id LIMIT 1`, [product]);
  await db.query(`INSERT INTO "Customer"(id,name,phone,"updatedAt") VALUES ($1,$1,$2,now())`, [buyer, phone]);
}

async function guard(page) {
  // Add a local same-document history entry before adding any draft lines.
  await page.evaluate(() => {
    const current = location.href;
    history.replaceState(history.state, '', current + '?fixture=before');
    history.pushState(history.state, '', current);
  });
}

async function declineBack(page) {
  const current = page.url();
  const dialog = page.waitForEvent('dialog').then(async d => {
    const message = d.message();
    await d.dismiss();
    return message;
  });
  await page.evaluate(() => history.back());
  assert.match(await dialog, /unsaved changes/i);
  await expect(page).toHaveURL(current);
}

// Use the checkout fixture so both languages exercise real prices and stock.
async function checkCatalog(runtime, browser, locale) {
  const ctx = await browser.newContext({ viewport: { width: 768, height: 1024 }, serviceWorkers: 'block' });
  try {
    await ctx.addCookies([runtime.cookie('website', 'ROOT')]);
    await ctx.route('**/*', route => new URL(route.request().url()).origin === origins.website
      ? route.continue() : route.abort());
    const page = await ctx.newPage();
    await page.goto(path('website', '/products', locale));
    const ar = locale === 'ar';
    const row = page.locator('tbody tr').filter({ hasText: product });
    await expect(row).toBeVisible();
    const sort = page.getByRole('combobox', { name: ar ? 'ترتيب حسب' : 'Sort by' });
    await sort.selectOption('margin');
    await expect(sort).toHaveValue('margin');
    for (const [width, height] of [[768, 1024], [390, 844], [360, 800]]) {
      await page.setViewportSize({ width, height });
      await expect(row.locator('td[data-label]')).toHaveCount(8);
      const clipped = await row.evaluate(element => {
        const container = element.closest('table').parentElement;
        return container.scrollWidth > container.clientWidth + 1 ||
          Array.from(element.cells).some(cell => cell.scrollWidth > cell.clientWidth + 1);
      });
      assert.equal(clipped, false, locale + ' product values clipped at width ' + width);
      const locations = row.locator('button[aria-expanded]');
      await locations.click();
      await expect(locations).toHaveAttribute('aria-expanded', 'true');
      await locations.click();
      await row.getByRole('button', { name: ar ? 'تعديل الصنف' : 'Edit product' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    }
    console.log(locale, 'responsive catalog passed');
  } finally {
    await ctx.close();
  }
}

async function checkout(runtime, browser, mode, count) {
  const app = mode === 'mobile' ? 'mobile' : 'website';
  const desktop = mode === 'desktop';
  const wizard = mode === 'wizard';
  const ctx = await browser.newContext({
    viewport: desktop ? { width: 1440, height: 1000 } : { width: 390, height: 844 },
    timezoneId: 'Africa/Cairo', serviceWorkers: 'block',
  });
  await ctx.addCookies([runtime.cookie(app, 'ROOT')]);
  await ctx.addInitScript(() => { window.print = () => {}; });
  await ctx.route('**/*', route => new URL(route.request().url()).origin === origins[app] ? route.continue() : route.abort());
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  const button = name => page.getByRole('button', { name, exact: true });
  const next = button('Next');
  const findCustomer = async () => {
    const search = app === 'mobile'
      ? page.getByRole('textbox', {name: 'Search customer', exact:true})
      : page.getByPlaceholder(desktop ? 'Search customers by name' : 'Search customer name or phone...');
    await search.fill(query);
    await page.getByRole('button', { name: new RegExp(phone) }).click();
  };
  try {
    await page.goto(path(app, '/sales'));
    await guard(page);
    if (wizard) {
      await findCustomer();
      await next.click();
    }
    const productSearch = desktop ? page.getByPlaceholder('Search products to add')
      : page.getByPlaceholder(wizard ? 'Search by product name or SKU...' : 'Search product by name or SKU...');
    if (desktop) {
      await button('Add a product to start the invoice').click();
      await expect(productSearch).toBeFocused();
    }
    await productSearch.fill(sku.replace('501', '٥٠١').toLowerCase());
    // Desktop also shows previously saved favorites outside the search results.
    const results = desktop ? page.getByRole('cell').filter({ has: productSearch }) : page;
    const favorite = results.getByRole('button', { name: 'Mark as favorite ' + product, exact: true });
    await expect(favorite).toHaveCount(1);
    if (desktop) {
      await expect(favorite).toHaveAttribute('aria-pressed', 'false');
      await favorite.click();
    }
    await expect(favorite.last()).toHaveAttribute('aria-pressed', 'true');
    if (!desktop) await button('Favorites').click();
    if (desktop) await productSearch.press('Tab');
    await page.getByRole('button', { name: new RegExp(product) }).and(page.locator(':not([aria-pressed])')).last().click();
    if (wizard) await next.click();
    if (app === 'mobile') await page.getByRole('button', { name: /Review & Checkout/ }).waitFor();
    await declineBack(page);
    if (app === 'mobile') await page.getByRole('button', { name: /Review & Checkout/ }).click();
    if (app === 'mobile') {
      const price = page.getByLabel('Price (EGP)', { exact: true });
      await price.fill('1234.75');
      await price.press('Tab');
      await expect(page.locator('#m-pos-paid')).toHaveValue('1,234.75');
      await expect(price.locator('..').locator('span')).toHaveText('1,234.75');
      await price.focus();
      await expect(price).toHaveValue('1234.75');
      await price.fill('80.25');
      await price.press('Tab');
      await expect(page.locator('#m-pos-paid')).toHaveValue('80.25');
    }
    if (!wizard) await findCustomer();

    const paid = page.getByRole('spinbutton', { name: /Cash received/ });
    const proceed = wizard ? next : button(desktop ? 'Issue and print invoice' : 'Confirm Order & Issue Invoice');
    await paid.fill('79');
    await expect(proceed).toBeDisabled();
    await paid.fill('100');
    await expect(page.getByRole('status').filter({ hasText: 'Change due' })).toContainText('19.75');
    await page.getByRole('spinbutton', { name: /الرصيد السابق|Previous balance/i }).fill(String(count));
    const reason = page.getByRole('combobox', { name: 'Reason for balance adjustment' });
    await expect(reason).toHaveValue('correction');
    await reason.selectOption('other');
    await expect(proceed).toBeDisabled();
    const note = 'Opening receipt ' + mode;
    await page.getByLabel('Enter a reason (required)').fill(note);
    await expect(proceed).toBeEnabled();
    if (wizard) await next.click();

    // Drop the first response only AFTER the server has processed the sale.
    let lost = false;
    await page.route('**/*', async route => {
      const request = route.request();
      if (lost || request.method() !== 'POST' || !request.postData()?.includes('requestId')) return route.fallback();
      lost = true;
      await route.fetch();
      return route.abort('failed');
    });
    await (wizard ? button('Confirm and print') : proceed).click();
    await button('Retry same order').click();
    await page.getByText(app === 'mobile' ? 'Order Created Successfully' : 'Invoice issued successfully', { exact: true }).waitFor();
    assert.ok(lost);
    const { rows } = await runtime.db.query(`SELECT i."totalAmount"::float AS total, i."amountPaid"::float AS paid,
        i."currentBalance"::float AS balance, j.note, j.origin
      FROM "Invoice" i JOIN zone_internal.changes j ON j.entity='Invoice' AND j.ref=i.id AND j.kind='INSERT'
      WHERE i."customerId"=$1 ORDER BY j.seq`, [buyer]);
    assert.equal(rows.length, count);
    assert.deepEqual(rows.at(-1), { total: 80.25, paid: 80.25, balance: count, note, origin: app === 'website' ? 'web' : 'mobile' });
    const stock = await runtime.db.query('SELECT quantity FROM "Inventory" WHERE id=$1', [product]);
    assert.equal(stock.rows[0].quantity, 10 - count);
    console.log(mode, 'passed', rows.at(-1));
  } catch (error) {
    console.error(mode, await page.locator('body').innerText().catch(() => ''));
    throw error;
  } finally {
    await ctx.close();
  }
}

(async () => {
  const runtime = await start();
  let browser;
  try {
    await seed(runtime.db);
    browser = await chromium.launch({ executablePath: process.env.ZONE_QA_CHROME || '/opt/google/chrome/chrome' });
    for (const locale of ['en', 'ar']) await checkCatalog(runtime, browser, locale);
    for (const [i, mode] of ['desktop', 'wizard', 'mobile'].entries()) {
      await checkout(runtime, browser, mode, i + 1);
    }
  } finally {
    await browser?.close();
    await runtime.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
