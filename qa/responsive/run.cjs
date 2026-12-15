const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const { appendFileSync, existsSync } = require('node:fs');
const { mkdir, writeFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { parse } = require('papaparse');
const { start, path, origins, users, password } = require('./runtime.cjs');

const output = resolve(process.argv[2] || '/tmp/zone-responsive-' + process.pid);
const sample = process.env.ZONE_QA_VIEW;
const contrast = process.env.ZONE_QA_CONTRAST === '1';
const sizes = [
  [280, 653], [320, 480], [320, 568], [344, 882], [360, 640],
  [360, 800], [375, 667], [375, 812], [384, 854], [390, 844],
  [393, 852], [400, 850], [412, 732], [412, 915], [414, 896],
  [428, 926], [430, 932], [480, 800], [540, 720], [740, 360],
  [1440, 1000],
].map(([width, height], index) => ({ id: index + 1, width, height, mobile: index !== 20 }));
const customer = 'عميل QA "تجريبي"';
const supplier = 'مورد QA للتجربة';
const product = 'QA بن "محمّص", ١';
const creditProduct = 'QA فاتورتين';
const money = value => Math.round(100 * Number(value));
const amounts = value => [...value.replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit)).matchAll(/-?[0-9][0-9,٬]*(?:[.٫][0-9]+)?/g)]
  .map(([number]) => money(number.replace(/[,٬]/g, '').replace('٫', '.')));
const cases = [];
let current;
let runtime;
let browser;
const out = (name, data) => appendFileSync(resolve(output, name), JSON.stringify(data) + '\n');
async function test(id, app, label, fn, page) {
  const tick = Date.now();
  const result = { viewport: current.id, size: [current.width, current.height], id, app, step: label };
  try {
    result.actual = await fn();
    result.status = 'pass';
  } catch (error) {
    result.status = 'fail';
    result.error = error.message;
    if (page && !page.isClosed()) {
      result.url = page.url();
      result.screen = (await page.locator('body').innerText({ timeout: 1000 }).catch(() => '')).slice(-1800);
      await page.screenshot({ path: resolve(output, 'fail-' + current.id + '-' + app + '-' + id + '.png'), timeout: 2000 }).catch(() => {});
    }
  }
  result.ms = Date.now() - tick;
  cases.push(result);
  out('cases.jsonl', result);
  if (result.status === 'fail') console.log(current.id, app, id, result.error.split('\n')[0]);
  return result;
}
function blocked(id, app, label, reason) {
  const result = { viewport: current.id, size: [current.width, current.height], id, app, step: label, status: 'blocked', reason };
  cases.push(result);
  out('cases.jsonl', result);
}
async function value(sql, params) {
  return (await runtime.db.query(sql, params)).rows[0];
}
async function seed() {
  // Recreate only business fixtures, preserving the synthetic user profiles.
  await runtime.db.query(`
    TRUNCATE "Invoice","Transaction","AuditLog","Customer","Supplier","Inventory","Product","Category","Location","Expense" CASCADE;
    INSERT INTO "Category"(id,name) VALUES ('qa-cat','Fixture category');
    INSERT INTO "Location"(id,name,type) VALUES ('qa-warehouse','Warehouse One','WAREHOUSE');
    INSERT INTO "Supplier"(id,name,phone,"updatedAt") VALUES ('qa-vendor',$1,'01000005555',now());
    INSERT INTO "Customer"(id,name,phone,"updatedAt") VALUES ('qa-buyer',$2,'01000001235',now()),('qa-control','Control account','01000001236',now());
    INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice") VALUES
      ('qa-item',$3,'QA-ITEM','qa-cat',60,100),('qa-credit',$4,'QA-CREDIT','qa-cat',400,1000),
      ('qa-control-product','Control item','QA-CONTROL','qa-cat',1,2);
    INSERT INTO "Inventory"(id,"productId","locationId",quantity) VALUES
      ('qa-stock','qa-item','qa-warehouse',0),('qa-credit-stock','qa-credit','qa-warehouse',10),
      ('qa-control-stock','qa-control-product','qa-warehouse',1);
  `.replace(/\$[1-4]/g, key => "'" + [supplier, customer, product, creditProduct][Number(key[1]) - 1].replaceAll("'", "''") + "'"));
}

async function makePage(app, role, screen, locale, dark = false) {
  const ctx = await browser.newContext({
    viewport: { width: current.width, height: current.height },
    isMobile: current.mobile, hasTouch: current.mobile,
    timezoneId: 'Africa/Cairo', acceptDownloads: true, serviceWorkers: 'block',
    // Distinct synthetic clients let each isolated viewport exercise a fresh login.
    extraHTTPHeaders: { 'x-forwarded-for': '192.0.2.' + current.id },
  });
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    return Object.values(origins).includes(url.origin) ? route.continue() : route.abort();
  });
  if (role) await ctx.addCookies([runtime.cookie(app, role)]);
  await ctx.addInitScript(({ origin, dark }) => {
    if (dark && location.origin === origin) localStorage.setItem('zone_android_theme', 'dark');
    window.print = () => { document.documentElement.dataset.qaPrint = 'requested'; };
  }, { origin: origins[app], dark });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => out('browser-errors.jsonl', { viewport: current.id, app, url: page.url(), message: error.message }));
  if (screen) await go(page, app, screen, locale);
  return page;
}
async function go(page, app, screen, locale) {
  const response = await page.goto(path(app, screen, locale), { waitUntil: 'load', timeout: 16000 });
  assert.equal(response?.status(), 200, page.url());
}
async function layout(page, target) {
  const width = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  const bounds = target && await target.boundingBox();
  assert.ok(width.scroll <= width.viewport + 1, JSON.stringify(width));
  if (target) {
    assert.ok(bounds, 'Control has no bounding rectangle');
    assert.ok(bounds.x >= -1 && bounds.x + bounds.width <= current.width + 1, JSON.stringify(bounds));
  }
  return { width, bounds };
}

async function fillLogin(page, app, secret) {
  await page.locator('input[type=email]').fill(users[0].email);
  await page.locator('input[type=password]').fill(secret);
  const button = page.getByRole('button', { name: 'Sign In', exact: true });
  const result = page.waitForResponse(response => response.url() === origins[app] + '/api/auth/login', { timeout: 5000 });
  await button.click();
  return (await result).status();
}

async function selectSale(page, app, { name = creditProduct, quantity = 1, paid = 0, unitPrice, walkIn = false } = {}) {
  await go(page, app, '/sales');
  if (app === 'website') {
    const next = page.getByRole('button', { name: 'Next', exact: true });
    if (current.width < 768) {
      await page.getByPlaceholder('Search customer name or phone...').fill('01000001235');
      await page.getByRole('button', { name: /01000001235/ }).click();
      await next.click();
      await page.getByPlaceholder('Search by product name or SKU...').fill(name);
      await page.getByRole('button', { name: new RegExp(name.split('"')[0]) }).click();
      await next.click();
      await page.getByRole('button', { name: /💳\s*Credit/ }).click();
      await page.getByPlaceholder('0', { exact: true }).fill(String(paid));
      await next.click();
      return page.getByRole('button', { name: 'Confirm and print', exact: true });
    }
    await page.getByPlaceholder('Search products to add').fill(name);
    await page.getByRole('button', { name: new RegExp(name.split('"')[0]) }).click();
    const row = page.getByRole('row').filter({ has: page.locator('input[value=' + JSON.stringify(name) + ']') });
    if (quantity > 1) await row.locator('input[type=number]').first().fill(String(quantity));
    await page.getByPlaceholder('Search customers by name').fill('01000001235');
    await page.getByRole('button', { name: /01000001235/ }).click();
    await page.locator('select').filter({ has: page.locator('option[value="CREDIT"]') }).selectOption('CREDIT');
    await page.getByRole('spinbutton', { name: 'Paid', exact: true }).fill(String(paid));
    return page.getByRole('button', { name: 'Issue and print invoice', exact: true });
  }
  await page.getByRole('button', { name: 'Add ' + name, exact: true }).click();
  await page.getByRole('button', { name: /Review & Checkout/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Order Checkout' });
  for (let i = 1; i < quantity; i++) await sheet.getByRole('button', { name: 'Increase quantity', exact: true }).click();
  if (unitPrice !== undefined) await sheet.getByLabel('Price (EGP)', { exact: true }).fill(String(unitPrice));
  if (!walkIn) {
    await sheet.getByRole('textbox', {name: 'Search customer', exact:true}).fill('01000001235');
    await sheet.getByRole('button', { name: /01000001235/ }).click();
    await sheet.getByRole('button', { name: 'Credit', exact: true }).click();
    await sheet.getByLabel('Paid Now', { exact: true }).fill(String(paid));
  }
  return sheet.getByRole('button', { name: 'Confirm Order & Issue Invoice', exact: true });
}

async function confirmSale(page, app, button, { walkIn = false } = {}) {
  await button.click();
  if (walkIn) await page.getByRole('dialog', { name: 'Confirm full payment received' }).getByRole('button', { name: /I received full payment/ }).click();
  if (app === 'website') {
    await page.getByText(/^(تم إصدار الفاتورة|Invoice issued successfully)$/).waitFor();
    return page.locator('body').innerText();
  }
  const dialog = page.getByRole('dialog', { name: 'Order Created Successfully' });
  await dialog.waitFor();
  return dialog.innerText();
}

async function snapshot() {
  return value(`SELECT
    (SELECT quantity FROM "Inventory" WHERE id='qa-stock') AS stock,
    (SELECT (balance*100)::int FROM "Customer" WHERE id='qa-buyer') AS customer,
    (SELECT (balance*100)::int FROM "Supplier" WHERE id='qa-vendor') AS supplier,
    (SELECT quantity FROM "Inventory" WHERE id='qa-control-stock') AS control_stock,
    (SELECT (balance*100)::int FROM "Customer" WHERE id='qa-control') AS control_customer,
    (SELECT count(*)::int FROM "Invoice") AS invoices,
    (SELECT coalesce(sum("totalAmount")*100,0)::int FROM "Invoice" ) AS sales,
    (SELECT count(*)::int FROM "Transaction") AS movements`);
}
function expectedState(state, [stock, customer, supplier], extra = {}) {
  assert.deepEqual({ stock: state.stock, customer: state.customer, supplier: state.supplier,
    control_stock: state.control_stock, control_customer: state.control_customer },
  { stock, customer, supplier, control_stock: 1, control_customer: 0 });
  for (const [key, expected] of Object.entries(extra)) assert.equal(state[key], expected, key);
  return state;
}

async function creditCycle(mobile, web) {
  const order = current.id % 2 ? [['website', web], ['mobile', mobile]] : [['mobile', mobile], ['website', web]];
  const sale = [];
  for (const [app, page] of order) {
    const result = await test('C01.Prepare', app, 'Prepare a credit invoice before either session saves', async () => {
      sale.push(await selectSale(page, app));
      await expect(sale.at(-1)).toBeEnabled();
      return layout(page, sale.at(-1));
    }, page);
    if (result.status !== 'pass') return blocked('C01.1', app, 'Issue credit invoices', 'Draft setup failed');
  }
  const issued = [];
  for (let i = 0; i < 2; i++) {
    const [app, page] = order[i];
    const result = await test('C01.' + (i + 1), app, 'Issue EGP 1,000 on credit and reconcile current account', async () => {
      const before = await value('SELECT (balance*100)::int AS balance FROM "Customer" WHERE id=\'qa-buyer\'');
      const success = await confirmSale(page, app, sale[i]);
      const entries = (await runtime.db.query(`SELECT id,("totalAmount"*100)::int AS total,("amountPaid"*100)::int AS paid,
        ("previousBalance"*100)::int AS previous,("currentBalance"*100)::int AS current FROM "Invoice" ORDER BY date,id`)).rows;
      assert.equal(entries.length, i + 1);
      const last = entries.at(-1);
      issued.push(last.id);
      assert.deepEqual({ ...last, id: undefined }, { id: undefined, total: 100000, paid: 0, previous: 100000 * i, current: 100000 * (i + 1) });
      assert.deepEqual(await value('SELECT quantity FROM "Inventory" WHERE id=\'qa-credit-stock\''), { quantity: 9 - i });
      if (app === 'mobile') {
        assert.ok(amounts(success.split('Remaining balance:')[1] || '').includes(100000 * (i + 1)), success);
      }
      return { before, entries, success: success.slice(-450) };
    }, page);
    if (result.status !== 'pass') return blocked('C01.3', 'mobile', 'Compare invoices and account balances', 'Credit sale did not verify');
  }
  await test('C01.3', 'mobile', 'Open cash ledger and invoice print preview from history', async () => {
    await go(mobile, 'mobile', '/invoices?open=' + issued[1]);
    const detail = mobile.getByRole('dialog', { name: /^Invoice #/ });
    await detail.waitFor();
    const print = detail.getByRole('link', { name: /Print/ }).first();
    await print.click();
    await mobile.getByText('Previous Balance', { exact: true }).waitFor();
    for (const [label, expected] of [['Previous Balance', 100000], ['Invoice Due at Issue', 100000], ['Customer Balance at Issue', 200000], ['Customer Balance Now', 200000]]) {
      const visible = await mobile.getByText(label, { exact: true }).locator('xpath=following-sibling::*[1]').innerText();
      assert.ok(amounts(visible).includes(expected), label + ' ' + visible);
    }
    await go(mobile, 'mobile', '/customers');
    await mobile.getByRole('button', { name: new RegExp(customer) }).first().click();
    const displayed = await mobile.getByText('Current Balance', { exact: true }).locator('..').innerText();
    assert.ok(amounts(displayed).includes(200000), displayed);
    return { invoices: issued, accountBalance: 200000 };
  }, mobile);
  await test('C01.4', 'mobile', 'Print invoices report and read total due', async () => {
    await go(mobile, 'mobile', '/invoices');
    await mobile.getByRole('button', { name: new RegExp(customer) }).first().waitFor();
    await mobile.getByRole('button', { name: 'Print invoices report' }).click();
    const preview = mobile.frameLocator('#zone-report-export-modal-root iframe');
    const total = await preview.getByText(/· Current due for listed customers:/).innerText();
    assert.deepEqual(amounts(total.split('Current due for listed customers:')[1]), [200000]);
    assert.deepEqual(amounts(total.split('Invoice due at issue:')[1].split('·')[0]), [200000]);
    return { total };
  }, mobile);
}

async function receive(page, app, quantity, total, paid, { cancel = false } = {}) {
  const web = app === 'website';
  await go(page, app, '/suppliers/incoming');
  await page.getByRole('button', { name: web ? 'Receive goods' : 'Record receipt', exact: true }).click();
  const sheet = page.getByRole('dialog');
  if (web) await sheet.getByTestId('supply-supplier-select').selectOption('qa-vendor');
  else await sheet.getByRole('button', { name: new RegExp(supplier) }).click();
  await sheet.getByText('Warehouse One', { exact: true }).waitFor();
  const line = sheet.getByRole('group', { name: 'Item 1', exact: true });
  await line.locator('select[name="stock.1.productId"]').selectOption('qa-item');
  await line.getByLabel(web ? 'Quantity (units)' : 'Received quantity').fill(String(quantity));
  await (web ? sheet.getByTestId('supply-total-amount-input') : sheet.locator('input[name=amount]')).fill(String(total));
  await sheet.locator('label').filter({ hasText: paid ? web ? 'Partial payment' : 'Part paid' : 'Unpaid' }).click();
  if (paid) await (web ? sheet.getByTestId('supply-partial-paid-input') : sheet.locator('input[name=partial]')).fill(String(paid));
  if (cancel) {
    const close = sheet.getByRole('button', { name: /^(Cancel|Close)$/ }).first();
    for (const discard of [false, true]) {
      let message = '';
      page.once('dialog', dialog => {
        message = dialog.message();
        return discard ? dialog.accept() : dialog.dismiss();
      });
      await close.click();
      assert.match(message, /unsaved changes/i);
      if (!discard) await expect(line.getByLabel(web ? 'Quantity (units)' : 'Received quantity')).toHaveValue(String(quantity));
    }
  } else {
    await (web ? sheet.getByTestId('supply-submit-btn') : sheet.getByRole('button', { name: 'Record receipt', exact: true })).click();
  }
  await sheet.waitFor({ state: 'hidden' });
}

async function e01(mobile, web) {
  await seed();
  const first = current.id % 2 ? 'website' : 'mobile';
  const firstPage = first === 'website' ? web : mobile;
  const steps = [
    ['E01.0', first, firstPage, 'Open receiving and abandon a populated draft', [0, 0, 0], { invoices: 0, movements: 0 },
      () => receive(firstPage, first, 10, 600, 200, { cancel: true })],
    ['E01.1', first, firstPage, 'Receive 10 at 60, paying 200', [10, 0, 40000], { invoices: 0 },
      () => receive(firstPage, first, 10, 600, 200)],
    ['E01.2', 'mobile', mobile, 'Sell 3 at 100 and collect 100', [7, 20000, 40000], { invoices: 1, sales: 30000 },
      async () => confirmSale(mobile, 'mobile', await selectSale(mobile, 'mobile', { name: product, quantity: 3, paid: 100 }))],
    ['B03.1.reject', 'mobile', mobile, 'Reject a supplier return above the original batch remainder', [7, 20000, 40000], { invoices: 1, sales: 30000 }, async () => {
      await go(mobile, 'mobile', '/suppliers/incoming');
      await mobile.getByRole('button', { name: 'Edit receipt', exact: true }).click();
      await mobile.getByRole('button', { name: /^Supplier return/ }).click();
      const form = mobile.getByRole('dialog', { name: 'Supplier return', exact: true });
      await form.getByLabel('Return quantity for ' + product, { exact: true }).fill('8');
      await form.getByLabel('Agreed return value', { exact: true }).fill('120');
      await expect(form.getByRole('button', { name: 'Confirm supplier return', exact: true })).toBeDisabled();
      await expect(form.getByRole('alert')).toContainText('available return limit');
      const back = form.getByRole('button', { name: 'Go back', exact: true });
      for (const discard of [false, true]) {
        let message = '';
        mobile.once('dialog', dialog => {
          message = dialog.message();
          return discard ? dialog.accept() : dialog.dismiss();
        });
        await back.click();
        assert.match(message, /unsaved changes/i);
        if (!discard) await expect(form.getByLabel('Agreed return value', { exact: true })).toHaveValue('120');
      }
      await mobile.keyboard.press('Escape');
      await form.waitFor({ state: 'hidden' });
      return { requested: 8, maximum: 7 };
    }],
    ['E01.3', 'mobile', mobile, 'Return 2 from the first receipt, crediting 120', [5, 20000, 28000], { invoices: 1, sales: 30000 }, async () => {
      await go(mobile, 'mobile', '/suppliers/incoming');
      await mobile.getByRole('button', { name: 'Edit receipt', exact: true }).click();
      await mobile.getByRole('button', { name: /^Supplier return/ }).click();
      const sheet = mobile.getByRole('dialog', { name: 'Supplier return', exact: true });
      await sheet.getByText('Available to return 7', { exact: true }).waitFor();
      await sheet.getByLabel('Return quantity for ' + product, { exact: true }).fill('2');
      await sheet.getByLabel('Agreed return value', { exact: true }).fill('120');
      await sheet.getByText(/Stock after return 7 → 5/).waitFor();
      const before = await snapshot();
      expectedState(before, [7, 20000, 40000], { invoices: 1 });
      await sheet.getByRole('button', { name: 'Confirm supplier return', exact: true }).click();
      await mobile.getByText('Supplier return recorded.', { exact: true }).waitFor();
      return { returnLimit: 7, before };
    }],
    ['E01.4', 'website', web, 'Collect 50 on the customer account', [5, 15000, 28000], { invoices: 1, sales: 30000 }, async () => {
      await go(web, 'website', '/customers/profile?id=qa-buyer');
      await web.getByRole('button', { name: 'Record Payment', exact: true }).click();
      const form = web.getByRole('dialog');
      await form.getByTestId('payment-amount-input').fill('50');
      if ([1, 10, 20, 21].includes(current.id)) {
        await web.screenshot({ animations: 'disabled', path: resolve(output, 'customer-payment-' + current.id + '.png') });
      }
      await form.getByTestId('payment-submit-btn').click();
      await expect.poll(async () => (await snapshot()).customer, { timeout: 5000 }).toBe(15000);
    }],
    ['E01.5', 'mobile', mobile, 'Pay supplier 80', [5, 15000, 20000], { invoices: 1, sales: 30000 }, async () => {
      await go(mobile, 'mobile', '/suppliers/qa-vendor');
      await mobile.getByRole('button', { name: 'Record payment', exact: true }).click();
      const form = mobile.getByRole('dialog');
      await form.getByLabel('Payment amount (EGP)', { exact: true }).fill('80');
      await form.getByRole('button', { name: 'Confirm payment', exact: true }).click();
      await expect.poll(async () => (await snapshot()).supplier, { timeout: 5000 }).toBe(20000);
    }],
    ['E01.6', first, firstPage, 'Receive a second batch of 4 for 280 unpaid', [9, 15000, 48000], { invoices: 1, sales: 30000 },
      () => receive(firstPage, first, 4, 280, 0)],
    ['Q01', 'mobile', mobile, 'Reopen the first receipt after replenishing the same product', [9, 15000, 48000], { invoices: 1, sales: 30000 }, async () => {
      await go(mobile, 'mobile', '/suppliers/incoming');
      const original = mobile.locator('article').filter({ hasText: /600/ });
      await original.getByRole('button', { name: 'Edit receipt', exact: true }).click();
      await mobile.getByRole('button', { name: /^Supplier return/ }).click();
      const sheet = mobile.getByRole('dialog', { name: 'Supplier return', exact: true });
      await expect(sheet.getByText('Available to return 5', { exact: true })).toBeVisible();
      await expect(sheet.getByText(/Stock after return 9 → 9/)).toBeVisible();
      await sheet.getByRole('button', { name: 'Go back', exact: true }).click();
      return { stock: 9, returnLimit: 5 };
    }],
    ['E01.7', 'mobile', mobile, 'Sell 2 to a walk-in at 110 fully paid', [7, 15000, 48000], { invoices: 2, sales: 52000 },
      async () => confirmSale(mobile, 'mobile', await selectSale(mobile, 'mobile', { name: product, quantity: 2, unitPrice: 110, walkIn: true }), { walkIn: true })],
    ['E01.8', 'mobile', mobile, 'Preview stocktake, dismiss, then reconcile from 7 to 8', [8, 15000, 48000], { invoices: 2, sales: 52000 }, async () => {
      await go(mobile, 'mobile', '/inventory?tab=stocktake');
      await mobile.getByLabel('Actual count for ' + product, { exact: true }).fill('8');
      await mobile.getByPlaceholder('Stocktake note (e.g. Weekly count)').fill('Fixture count +1');
      const review = mobile.getByRole('button', { name: /Review & Reconcile/ });
      await review.click();
      const dialog = mobile.getByRole('dialog', { name: 'Confirm Stocktake Variances' });
      await dialog.getByText('+1', { exact: true }).waitFor();
      await mobile.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.equal((await snapshot()).stock, 7);
      await review.click();
      await dialog.getByRole('button', { name: 'Confirm & Commit' }).click();
      await dialog.waitFor({ state: 'hidden' });
    }],
    ['D01.reject', 'mobile', mobile, 'Show why a zero expense cannot be saved', [8, 15000, 48000], { invoices: 2, sales: 52000 }, async () => {
      await go(mobile, 'mobile', '/expenses');
      await mobile.getByRole('button', { name: 'Add Expense', exact: true }).click();
      const sheet = mobile.getByRole('dialog', { name: 'Add New Expense' });
      await sheet.getByLabel('Description', { exact: true }).fill('Fixture expense');
      await sheet.getByLabel('Amount (EGP)', { exact: true }).fill('0');
      await sheet.getByRole('button', { name: 'Save Expense', exact: true }).click();
      await mobile.getByText('Enter valid description and amount.', { exact: true }).waitFor();
      assert.deepEqual(await value('SELECT count(*)::int AS n FROM "Expense"'), { n: 0 });
    }],
    ['D01.save', 'mobile', mobile, 'Save a positive expense and keep customer, supplier and stock balances intact', [8, 15000, 48000], { invoices: 2, sales: 52000 }, async () => {
      await go(mobile, 'mobile', '/expenses');
      await mobile.getByRole('button', { name: 'Add Expense', exact: true }).click();
      const sheet = mobile.getByRole('dialog', { name: 'Add New Expense' });
      await sheet.getByLabel('Description', { exact: true }).fill('Fixture expense');
      await sheet.getByLabel('Amount (EGP)', { exact: true }).fill('12.34');
      await sheet.getByRole('button', { name: 'Save Expense', exact: true }).click();
      await mobile.getByText('Expense added.', { exact: true }).waitFor();
      const actual = await value('SELECT count(*)::int AS n,(sum(amount)*100)::int AS cents FROM "Expense"');
      assert.deepEqual(actual, { n: 1, cents: 1234 });
      return actual;
    }],
    ['D01.reload', 'mobile', mobile, 'Reopen the expense and match the persisted 12.34 EGP', [8, 15000, 48000], { invoices: 2, sales: 52000 }, async () => {
      await go(mobile, 'mobile', '/expenses');
      const row = mobile.locator('div.cv-auto').filter({
        has: mobile.getByText('Fixture expense', { exact: true }),
      });
      const amount = row.getByText('EGP 12.34', { exact: true });
      await amount.scrollIntoViewIfNeeded();
      await expect(amount).toBeVisible();
      return { cents: 1234 };
    }],
    ['E01.9', 'mobile', mobile, 'Close day using invoices report and downloaded CSV', [8, 15000, 48000], { invoices: 2, sales: 52000 }, async () => {
      await go(mobile, 'mobile', '/invoices');
      await mobile.getByRole('button', { name: new RegExp(customer) }).first().waitFor();
      await mobile.getByRole('button', { name: 'Print invoices report' }).click();
      const preview = mobile.frameLocator('#zone-report-export-modal-root iframe');
      const total = await preview.getByText(/· Current due for listed customers:/).innerText();
      assert.ok(amounts(total).includes(52000), total);
      const overlay = mobile.locator('#zone-report-export-modal-root');
      const [download] = await Promise.all([
        mobile.waitForEvent('download', { timeout: 5000 }), overlay.getByRole('button', { name: /Download CSV/ }).click(),
      ]);
      const filename = resolve(output, 'invoices-' + current.id + '.csv');
      await download.saveAs(filename);
      const { readFile } = require('node:fs/promises');
      const csv = parse(await readFile(filename, 'utf8'), { skipEmptyLines: true });
      assert.deepEqual(csv.errors, []);
      assert.ok(csv.data.some(row => row.some(cell => cell.includes(customer))));
      assert.ok(csv.data.every(row => row.length === csv.data[0].length), JSON.stringify(csv.data));
      const amountsAtClose = await value(`SELECT
        (SELECT (sum("amountPaid")*100)::int FROM "Invoice") AS paid_at_sale,
        (SELECT ((reason::jsonb->>'amount')::numeric*100)::int FROM "AuditLog" WHERE action='CUSTOMER_PAYMENT' AND status) AS customer_payment,
        (SELECT (sum((reason::jsonb->>'amountPaid')::numeric)*100)::int FROM "AuditLog" WHERE action IN ('SUPPLIER_SUPPLY','SUPPLIER_PAYMENT') AND status) AS supplier_cash`);
      assert.deepEqual(amountsAtClose, { paid_at_sale: 32000, customer_payment: 5000, supplier_cash: 28000 });
      return { total, output: filename, rows: csv.data.length, amountsAtClose };
    }],
  ];
  let upstream;
  for (const [id, app, page, label, expected, extra, action] of steps) {
    if (upstream) {
      blocked(id, app, label, 'Requires ' + upstream);
      continue;
    }
    const result = await test(id, app, label, async () => {
      const before = await snapshot();
      const visible = await action();
      const after = expectedState(await snapshot(), expected, extra);
      return { before, after, expected, visible: typeof visible === 'string' ? visible.slice(-300) : visible };
    }, page);
    if (result.status !== 'pass' && id !== 'D01.reload') upstream = id;
  }
}

async function sessionAndRoles() {
  const app = current.mobile ? 'mobile' : 'website';
  const page = await makePage(app, 'READ_ONLY');
  try {
    await test('A02.1.a', app, 'Read-only invoice access and hidden mutation controls', async () => {
      const invoice = await value('SELECT id FROM "Invoice" ORDER BY date LIMIT 1');
      assert.ok(invoice, 'No invoice created for role check');
      if (app === 'mobile') {
        await go(page, app, '/invoices?open=' + invoice.id);
        const detail = page.getByRole('dialog', { name: /^Invoice #/ });
        await detail.waitFor();
        await expect(detail.getByRole('link', { name: 'Print', exact: true })).toBeVisible();
        await expect(detail.getByRole('button', { name: /Edit Invoice|Process Refund/ })).toHaveCount(0);
      } else {
        await go(page, app, '/invoices');
        await page.locator('div[data-id="' + invoice.id + '"]').getByText(customer, { exact: true }).click();
        await expect(page.getByRole('button', { name: /Edit Invoice|Edit Order|Process Item Refund/ })).toHaveCount(0);
      }
      const response = await page.request.get(origins[app] + '/api/reports/inventory/pdf');
      assert.equal(response.status(), 403);
      return { invoice: invoice.id, stockReport: response.status() };
    }, page);
  } finally {
    await page.context().close();
  }
}

async function seedReportExamples() {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const utc = new Date(date + 'T12:00:00Z');
  const offset = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', timeZoneName: 'longOffset' })
    .formatToParts(utc).find(p => p.type === 'timeZoneName').value.replace('GMT', '');
  const midnight = Date.parse(date + 'T00:00:00' + offset);
  const iso = ms => new Date(ms).toISOString();
  const actor = users[0].id;
  await runtime.db.query(`
    INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
    SELECT 'qa-line-'||i, 'QA Row '||lpad(i::text, 2, '0'), 'QA-LINE-'||i,'qa-cat',5,15 FROM generate_series(1,24) i;
  `);
  await runtime.db.query(`
    INSERT INTO "Invoice"(id,date,"totalAmount","paymentMethod","customerName","customerId","amountPaid","currentBalance","userId")
    VALUES ('f0000001-partial',$1,375,'CREDIT',$6,'qa-buyer',125,250,$5),
      ('f0000002-long',$2,360,'CASH','Fixture receipt',NULL,360,0,$5),
      ('f0000003-first',$3,17.43,'CASH','Early Cairo fixture',NULL,17.43,0,$5),
      ('f0000004-last',$4,42.71,'CASH','Latest Cairo fixture',NULL,42.71,0,$5)`,
    [iso(midnight - 36 * 3600000), iso(midnight - 60 * 3600000), iso(midnight - 6 * 86400000 + 60000), iso(midnight + 60000), actor, customer]);
  await runtime.db.query(`
    INSERT INTO "InvoiceItem"(id,"invoiceId","productId",quantity,"unitPrice",subtotal)
    SELECT 'qa-detail-'||i,'f0000002-long','qa-line-'||i,1,15,15 FROM generate_series(1,24) i;
    INSERT INTO "InvoiceItem"(id,"invoiceId","productId",quantity,"unitPrice",subtotal)
    VALUES ('qa-partial-detail','f0000001-partial','qa-item',3,125,375);
  `);
  await runtime.db.query(`INSERT INTO "Refund"(id,"invoiceId","userId","totalAmount","createdAt")
    VALUES ('qa-prior-refund','f0000002-long',$1,12.34,$2)`, [actor, iso(midnight - 60000)]);
  return { date, midnight: iso(midnight) };
}

async function reports(mobile, web) {
  const cairo = await seedReportExamples();
  const app = current.mobile ? 'mobile' : 'website';
  const page = app === 'mobile' ? mobile : web;
  for (const [id, filename, check] of [
    ['D02.2a', 'f0000001-partial', text => {
      for (const [label, amount] of [['Grand Total', '375.00'], ['Amount Paid', '125.00'], ['Invoice Due at Issue', '250.00'], ['Customer Balance at Issue', '250.00']]) {
        assert.match(text, new RegExp(label + '\\s+EGP ' + amount.replace('.', '\\.')));
      }
    }],
    ['D02.2b', 'f0000002-long', text => {
      for (let line = 1; line <= 24; line++) {
        assert.match(text, new RegExp('QA Row ' + String(line).padStart(2, '0') + '\\s+1\\s+15\\.00\\s+15\\.00'));
      }
      assert.ok(text.split('\f').filter(s => s.trim()).length <= 3);
    }],
  ]) {
    await test(id, app, 'Open invoice from history and inspect every PDF field/line', async () => {
      await go(page, app, app === 'mobile' ? '/invoices?open=' + filename : '/invoices');
      let link;
      if (app === 'mobile') {
        link = page.getByRole('dialog', { name: /^Invoice #/ }).getByRole('link', { name: 'PDF', exact: true });
      } else {
        await page.locator('div[data-id="' + filename + '"]').click();
        link = page.locator('a[href$="/' + filename + '/pdf"]').first();
      }
      await link.waitFor();
      const href = await link.getAttribute('href');
      assert.equal(href, '/api/invoices/' + filename + '/pdf');
      // Chromium's PDF viewer controls its own document. Read and check the bytes linked by the UI.
      const response = await page.request.get(new URL(href, origins[app]).href);
      assert.equal(response.status(), 200);
      const pdf = await response.body();
      assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
      const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdf, encoding: 'utf8' });
      check(text);
      if ([1, 10, 21].includes(current.id)) await writeFile(resolve(output, filename + '-' + current.id + '.pdf'), pdf);
      return { bytes: pdf.length, pages: text.split('\f').filter(s => s.trim()).length };
    }, page);
  }
  await test('F01.1', 'mobile', 'Match the first and last chart values and the negative Cairo day', async () => {
    await go(mobile, 'mobile', '/');
    const chart = mobile.locator('section').filter({ has: mobile.getByRole('heading', { name: 'Last 7 Days Net Sales' }) });
    const points = chart.locator('.grid.grid-cols-7 > div');
    await expect(points).toHaveCount(7);
    const displayed = await points.allInnerTexts();
    const lineAmount = line => amounts(line.split('\n')[0])[0];
    const actual = [lineAmount(displayed[0]), lineAmount(displayed[5]), lineAmount(displayed[6])];
    for (const index of [0, 5, 6]) {
      const point = points.nth(index).getByRole('button');
      await point.focus();
      await mobile.keyboard.press('Enter');
      const detail = await chart.getByRole('status').innerText();
      assert.ok(amounts(detail).includes(lineAmount(displayed[index])), detail);
    }
    const entry = await snapshot();
    const expected = [1743, -1234, 4271 + entry.sales - 37500 - 36000 - 1743 - 4271];
    assert.deepEqual(actual, expected, JSON.stringify({ cairo, displayed, actual, expected }));
    if ([1, 10, 20, 21].includes(current.id)) await chart.screenshot({ animations: 'disabled', path: resolve(output, 'chart-' + current.id + '.png') });
    return { cairo, displayed, actual, expected };
  }, mobile);
  await test('D02.3', 'mobile', 'Daily CSV includes last Cairo day invoice and excludes the prior day', async () => {
    await go(mobile, 'mobile', '/');
    const link = mobile.locator('a[href="/api/exports?type=daily"]');
    await link.waitFor();
    const response = await mobile.request.get(origins.mobile + '/api/exports?type=daily');
    assert.equal(response.status(), 200);
    const csv = await response.text();
    assert.ok(csv.includes('f0000004-last') && !csv.includes('f0000003-first'), csv.slice(-500));
    const records = parse(csv, { skipEmptyLines: true });
    assert.deepEqual(records.errors, []);
    return { date: cairo.date, rows: records.data.length };
  }, mobile);
}

async function analyticsCycle() {
  const page = await makePage('mobile', 'ROOT');
  try {
    await test('F02.1', 'mobile', 'Read both Arabic analytics reports, filter and restore the seeded results', async () => {
      const [reportResponse] = await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === '/api/reports/analytics', { timeout: 16_000 }),
        go(page, 'mobile', '/analytics', 'ar'),
      ]);
      assert.equal(reportResponse.status(), 200);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.getByText(product, { exact: true }).first()).toBeVisible();
      await page.getByRole('button', { name: 'أكبر المشترين' }).click();
      await expect(page.getByText(customer, { exact: true }).first()).toBeVisible();
      await page.getByLabel('من تاريخ').fill('2099-01-01');
      await page.getByLabel('إلى تاريخ').fill('2099-01-02');
      await expect(page.getByText('لا توجد بيانات عملاء في هذه الفترة.')).toBeVisible();
      await page.getByRole('button', { name: 'مسح فلتر التاريخ' }).click();
      await expect(page.getByText(customer, { exact: true }).first()).toBeVisible();
    }, page);
    await test('F02.2', 'mobile', 'Show Arabic analytics errors and recover on retry', async () => {
      await page.route('**/api/reports/analytics*', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
      await page.getByRole('button', { name: 'تحديث التحليلات' }).click();
      const alert = page.getByRole('alert').filter({ hasText: 'تعذر تحميل التحليلات.' });
      await expect(alert).toBeVisible();
      if (contrast) await checkContrast(page, 'F02.2', 'mobile', 'ar', '/analytics#error', false);
      await page.getByRole('button', { name: 'إعادة المحاولة' }).click();
      await expect(page.getByText(customer, { exact: true }).first()).toBeVisible();
      await expect(alert).toHaveCount(0);
    }, page);
  } finally {
    await page.context().close();
  }
}

const screens = {
  mobile: ['/', '/sales', '/invoices', '/inventory', '/customers', '/suppliers', '/suppliers/incoming',
    '/suppliers/qa-vendor', '/suppliers/debts', '/expenses', '/more', '/profits', '/analytics', '/staff-sales', '/logs', '/users', '/help'],
  website: ['/dashboard', '/sales', '/invoices', '/products', '/stocktake', '/movements', '/pricing', '/customers',
    '/customers/profile?id=qa-buyer', '/suppliers', '/suppliers/incoming', '/suppliers/qa-vendor', '/suppliers/payables',
    '/expenses', '/profits', '/analytics', '/staff-sales', '/logs', '/users', '/guide', '/refunds'],
};
async function checkContrast(page, caseId, app, locale, screen, dark) {
  if (!await page.evaluate(() => Boolean(window.axe))) {
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    await page.addStyleTag({ content: '.cv-auto, .cv-row { content-visibility: visible !important; }' });
  }
  const violations = await page.evaluate(async () => {
    const results = await window.axe.run({ runOnly: ['color-contrast'] });
    return results.violations.flatMap(rule => rule.nodes.map(node => ({
      selector: node.target,
      html: node.html,
      detail: node.failureSummary,
    })));
  });
  out('contrast.jsonl', { viewport: current.id, caseId, app, locale, screen, theme: dark ? 'dark' : 'light', violations });
  assert.equal(violations.length, 0, violations[0]?.detail);
  return violations.length;
}

async function checkAnalyticsTabContrast(page, id, app, locale, dark) {
  const isMobile = app === 'mobile';
  const isArabic = locale === 'ar';
  const button = isMobile ? (isArabic ? 'أكبر المشترين' : 'Top Buyers') : (isArabic ? 'أفضل المنتجات' : 'Top Products');
  const reportRow = isMobile ? customer : product;
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByText(reportRow, { exact: true }).first()).toBeVisible();
  await layout(page);
  return checkContrast(page, id, app, locale, isMobile ? '/analytics#buyers' : '/analytics#products', dark);
}

async function screenScan(dark = false) {
  const tasks = ['en', 'ar'].flatMap(locale => Object.keys(screens).map(async app => {
      const page = await makePage(app, 'ROOT', undefined, undefined, dark);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      try {
        for (const [index, screen] of screens[app].entries()) {
          const id = `VIS-${dark ? 'dark-' : ''}${locale}-${index + 1}`;
          await test(id, app, 'Access and viewport width for ' + screen, async () => {
            await go(page, app, screen, locale);
            await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
            if (dark) await expect(page.locator('html')).toHaveClass(/\bdark\b/);
            const expectedPath = new URL(path(app, screen, locale)).pathname.replace(/\/$/, '');
            assert.equal(new URL(page.url()).pathname.replace(/\/$/, ''), expectedPath);
            await page.locator('main').last().waitFor({ state: 'visible' });
            if (screen === '/analytics') {
              await expect(page.getByText(app === 'mobile' ? product : customer, { exact: true }).first()).toBeVisible();
              if (dark) {
                const dateInputs = page.locator('main input[type="date"]');
                await expect(dateInputs).toHaveCount(2);
                for (const input of await dateInputs.all()) await expect(input).toHaveCSS('color-scheme', 'dark');
              }
            }
            await expect(page.locator('main .animate-spin:visible')).toHaveCount(0, { timeout: 8000 });
            const screenLayout = await layout(page);
            if (process.env.ZONE_QA_SCREEN_EVIDENCE === '1' && [1, 10, 21].includes(current.id) &&
                locale === 'ar' && ((app === 'mobile' && screen === '/analytics') || (app === 'website' && screen === '/dashboard'))) {
              await page.screenshot({ path: resolve(output, `${current.id}-${app}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled' });
            }
            const contrastIssues = contrast ? await checkContrast(page, id, app, locale, screen, dark) : undefined;
            if (contrast && screen === '/analytics') await checkAnalyticsTabContrast(page, id, app, locale, dark);
            return { ...screenLayout, contrastIssues, title: await page.title(), elements: await page.locator('main button:visible, main a:visible, main input:visible, main select:visible').count() };
          }, process.env.ZONE_QA_SCAN_SHOTS === '1' ? page : undefined);
        }
      } finally { await page.context().close(); }
  }));
  await Promise.all(tasks);
}

// Run on both the compact wizard and full POS. The return is posted from
// the other application, so an in-process cache cannot satisfy the checks.
async function refundCycle() {
  const mobile = await makePage('mobile', 'ROOT');
  const web = await makePage('website', 'ROOT');
  async function debt(page, app) {
    const response = await page.request.get(origins[app] + '/api/reports/debts?customerId=qa-buyer');
    assert.equal(response.status(), 200);
    const report = await response.json();
    return Number(report.customers[0]?.balance ?? 0);
  }
  const latest = () => value(`SELECT id, "previousBalance"::float AS previous, "currentBalance"::float AS current
    FROM "Invoice" WHERE "customerId"='qa-buyer' ORDER BY date DESC LIMIT 1`);
  try {
    for (const [app, page, other, returns] of [['website', web, 'mobile', mobile], ['mobile', mobile, 'website', web]]) {
      await seed();
      const compact = app === 'website' && current.width < 768;
      let id;
      const sale = await test('R01', app, 'Change, undo and save the opening balance on credit', async () => {
        const submit = await selectSale(page, app);
        if (compact) await page.getByRole('button', { name: /Back/ }).last().click();
        const previous = page.getByRole('spinbutton', { name: /الرصيد السابق|Previous balance/i });
        const closing = page.getByRole('spinbutton', { name: /الرصيد الحالي|New Balance|Customer balance/i });
        await expect(previous).toHaveValue('0');
        await previous.fill('53.75');
        await expect(closing).toHaveValue('1053.75');
        await page.getByRole('button', { name: /تراجع|Undo/ }).click();
        await expect(previous).toHaveValue('0');
        await closing.fill('1025.25');
        await expect(previous).toHaveValue('25.25');
        if (compact) await page.getByRole('button', { name: 'Next', exact: true }).click();
        await confirmSale(page, app, submit);
        const saved = await latest();
        id = saved.id;
        assert.deepEqual(saved, { id, previous: 25.25, current: 1025.25 });
        assert.equal(await debt(page, app), 1025.25);
        return saved;
      }, page);
      if (sale.status !== 'pass') { blocked('R02', other, 'Post return', 'Missing sale'); continue; }
      const returned = await test('R02', other, 'Return the item and verify the stock, debt and refund record', async () => {
        if (other === 'mobile') {
          await go(returns, other, '/invoices?open=' + id);
          await returns.getByRole('button', { name: 'Process Refund' }).click();
          const submit = returns.getByRole('button', { name: 'Confirm Refund & Update Stock' });
          await expect(submit).toBeDisabled();
          await returns.getByRole('button', { name: /Increase refund/ }).click();
          await submit.click();
          await returns.getByText(/Refund recorded. Debt reduced by EGP 1000/).first().waitFor();
        } else {
          await go(returns, other, '/invoices');
          await returns.locator('div[data-id="' + id + '"]').getByText(customer, { exact: true }).click();
          await returns.getByRole('button', { name: 'Process Item Refund' }).click();
          const submit = returns.getByRole('button', { name: 'Process Refund', exact: true });
          await expect(submit).toBeDisabled();
          await returns.getByLabel(/Refund quantity for/).fill('1');
          await submit.click();
          await returns.getByText(/Refund recorded/).first().waitFor();
          await go(returns, other, '/refunds');
          await returns.getByText(/Debt reduction/).first().waitFor();
        }
        const result = await value(`SELECT
          (SELECT balance::float FROM "Customer" WHERE id='qa-buyer') AS balance,
          (SELECT quantity FROM "Inventory" WHERE id='qa-credit-stock') AS stock,
          (SELECT count(*)::int FROM "Refund") AS count,
          (SELECT sum("debtApplied")::float FROM "Refund" WHERE "invoiceId"=$1) AS applied`, [id]);
        assert.deepEqual(result, { balance: 25.25, stock: 10, count: 1, applied: 1000 });
        return result;
      }, returns);
      if (returned.status !== 'pass') { blocked('R03', app, 'Next sale', 'Missing return'); continue; }
      const second = await test('R03', app, 'Reopen checkout for the same buyer and verify the second invoice', async () => {
        assert.equal(await debt(page, app), 25.25, 'Debt report on the original device must include the return');
        const pdf = await page.request.get(origins[app] + '/api/invoices/' + id + '/pdf');
        assert.equal(pdf.status(), 200);
        const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input: await pdf.body(), encoding: 'utf8' });
        assert.match(text, /Returns\s+EGP 1,?000\.00/);
        assert.match(text, /Debt Reduction\s+EGP 1,?000\.00/);
        await page.goto(origins[app] + '/ar/invoices/' + id + '/print');
        const live = page.getByText('رصيد العميل الآن', { exact: true }).locator('xpath=following-sibling::*[1]');
        assert.ok(amounts(await live.innerText()).includes(2525));
        const qr = page.getByAltText('رمز الفاتورة');
        await expect(qr).toBeVisible();
        if (process.env.ZONE_QA_QR === '1') {
          const png = require('pngjs').PNG;
          const decode = require('jsqr');
          const pdfImage = execFileSync('pdftoppm',['-singlefile','-png','-r','180','-y','0','-H','450','-'],{input:await pdf.body(),maxBuffer:4000000});
          for (const bytes of [Buffer.from((await qr.getAttribute('src')).split(',')[1],'base64'),pdfImage]) {
            const {data,width,height}=png.sync.read(bytes);
            const decoded=decode(new Uint8ClampedArray(data),width,height);
            assert.ok(decoded,'Unreadable invoice code');
            const link=new URL(decoded.data);
            // Next normalizes loopback IPs in NextRequest URLs to localhost.
            if (link.hostname==='localhost') link.hostname='127.0.0.1';
            assert.equal(link.origin,origins[app]);
            assert.equal(link.pathname.split('/').slice(2).join('/'),'invoices/'+id+'/print');
          }
        }
        const submit = await selectSale(page, app);
        if (compact) await page.getByRole('button', { name: /Back/ }).last().click();
        await expect(page.getByRole('spinbutton', { name: /الرصيد السابق|Previous balance/i })).toHaveValue('25.25');
        if (compact) await page.getByRole('button', { name: 'Next', exact: true }).click();
        await confirmSale(page, app, submit);
        const saved = await latest();
        assert.notEqual(saved.id, id);
        assert.deepEqual(saved, { id: saved.id, previous: 25.25, current: 1025.25 });
        return saved;
      }, page);
      if (second.status !== 'pass') { blocked('R06',app,'Cancel second invoice','Missing second sale'); continue; }
      await test('R06',app,'Cancel the second invoice and preserve the independent adjustment',async()=>{
        const sale=second.actual;
        if(app==='mobile') await go(page,app,'/invoices?open='+sale.id);
        else {
          await go(page,app,'/invoices');
          await page.locator('div[data-id="'+sale.id+'"]').getByText(customer,{exact:true}).click();
        }
        await page.getByRole('button',{name:app==='mobile'?'Edit Invoice':'Edit Order',exact:true}).click();
        await page.getByRole('button',{name:/Cancel invoice/}).click();
        await expect(page.getByText(/Only the sale is reversed/)).toBeVisible();
        await expect(page.getByText(/Invoice debt to reverse/)).toContainText(/1,?000/);
        await page.getByRole('button',{name:'Confirm cancellation',exact:true}).click();
        const read=()=>value(`SELECT (SELECT balance::float FROM "Customer" WHERE id='qa-buyer') balance,
          (SELECT quantity FROM "Inventory" WHERE id='qa-credit-stock') stock,
          (SELECT count(*)::int FROM "Invoice" WHERE id=$1) active`,[sale.id]);
        await expect.poll(read).toEqual({balance:25.25,stock:10,active:0});
        return read();
      },page);
    }
    // Partially paid sale, two separate returns. Only the sellable unit goes back on the shelf.
    await seed();
    let partial;
    const first = await test('R04', 'mobile', 'Partially paid sale and partial return on the same device', async () => {
      const submit = await selectSale(mobile, 'mobile', { quantity: 2, paid: 600 });
      await confirmSale(mobile, 'mobile', submit);
      partial = await latest();
      assert.equal(partial.current, 1400);
      await go(mobile, 'mobile', '/invoices?open=' + partial.id);
      await mobile.getByRole('button', { name: 'Process Refund' }).click();
      const plus = mobile.getByRole('button', { name: /Increase refund/ });
      await plus.click();
      await mobile.getByRole('button', { name: /Decrease refund/ }).click();
      const confirm = mobile.getByRole('button', { name: 'Confirm Refund & Update Stock' });
      await expect(confirm).toBeDisabled();
      await plus.click();
      await mobile.getByRole('button', { name: 'Defective', exact: true }).click();
      await mobile.getByRole('button', { name: 'New (Restock)', exact: true }).click();
      await mobile.locator('#m-refund-reason').fill('Return first unit');
      await confirm.click();
      await mobile.getByText(/Return first unit/).first().waitFor();
      assert.equal(await debt(mobile, 'mobile'), 400);
      assert.equal((await value("SELECT quantity FROM \"Inventory\" WHERE id='qa-credit-stock'")).quantity, 9);
      return { balance: 400, stock: 9 };
    }, mobile);
    if (first.status !== 'pass') return blocked('R05', 'website', 'Return last unit', 'Missing partial return');
    await test('R05', 'website', 'Dismiss a refund, then return the last unit as defective and settle the debt', async () => {
      await go(web, 'website', '/invoices');
      await web.locator('div[data-id="' + partial.id + '"]').getByText(customer, { exact: true }).click();
      const open = web.getByRole('button', { name: 'Process Item Refund' });
      await open.click();
      const qty = web.getByLabel(/Refund quantity for/);
      await qty.fill('10');
      await expect(qty).toHaveValue('1');
      const cancel = web.getByRole('button', { name: 'Cancel', exact: true }).last();
      for (const discard of [false,true]) {
        let prompt;
        web.once('dialog',d=>{prompt=d.message();return discard?d.accept():d.dismiss()});
        await cancel.click();
        assert.match(prompt,/unsaved changes/i);
        if (!discard) await expect(qty).toHaveValue('1');
      }
      assert.equal(await debt(web, 'website'), 400);
      await open.click();
      await expect(qty).toHaveValue('0');
      await qty.fill('1');
      await web.getByRole('button', { name: 'DEFECTIVE', exact: true }).click();
      await web.locator('#refund-reason').fill('Defective last unit');
      await web.getByRole('button', { name: 'Process Refund', exact: true }).click();
      await web.getByText(/Debt reduced by EGP 400. Reimburse EGP 600/).waitFor();
      assert.equal(await debt(mobile, 'mobile'), 0);
      const saved = await value(`SELECT (SELECT balance::float FROM "Customer" WHERE id='qa-buyer') AS balance,
        (SELECT quantity FROM "Inventory" WHERE id='qa-credit-stock') AS stock,
        (SELECT "defectiveStock" FROM "Product" WHERE id='qa-credit') AS defective,
        (SELECT count(*)::int FROM "Refund" WHERE "invoiceId"=$1) AS count`, [partial.id]);
      assert.deepEqual(saved, { balance: 0, stock: 9, defective: 1, count: 2 });
      await go(mobile, 'mobile', '/invoices?open=' + partial.id);
      await expect(mobile.getByRole('button', { name: 'Process Refund' })).toBeDisabled();
      await selectSale(mobile, 'mobile');
      await expect(mobile.getByRole('spinbutton', { name: 'Previous Balance' })).toHaveValue('0');
      return saved;
    }, web);
  } finally {
    await web.context().close();
    await mobile.context().close();
  }
}

async function cycle() {
  if (process.env.ZONE_QA_REFUNDS === '1') return refundCycle();
  await seed();
  if (process.env.ZONE_QA_SCAN_ONLY !== '1') await journeys();
  else await seedReportExamples();
  if (process.env.ZONE_QA_SCAN === '1' || process.env.ZONE_QA_SCAN_ONLY === '1') await screenScan();
  if (process.env.ZONE_QA_DARK === '1' && [1, 10, 21].includes(current.id)) await screenScan(true);
}

async function journeys() {
  const app = current.mobile ? 'mobile' : 'website';
  const unauthenticated = await makePage(app);
  try {
    await test('A01.2', app, 'Reject a wrong password and keep login visible', async () => {
      await go(unauthenticated, app, '/login');
      await layout(unauthenticated, unauthenticated.getByRole('button', { name: 'Sign In', exact: true }));
      assert.equal(await fillLogin(unauthenticated, app, 'incorrect-for-fixture'), 401);
      assert.match(unauthenticated.url(), /login/);
      await unauthenticated.getByText(/Invalid test credentials/).waitFor();
    }, unauthenticated);
    await test('A01.1', app, 'Login with corrected credentials', async () => {
      assert.equal(await fillLogin(unauthenticated, app, password), 200);
      await expect(unauthenticated).not.toHaveURL(/login/, { timeout: 6000 });
      return { landing: unauthenticated.url(), ...(await layout(unauthenticated)) };
    }, unauthenticated);
    await test('A01.1.c', app, 'Sign out and reopen a bookmarked invoice list', async () => {
      if (app === 'mobile') {
        await go(unauthenticated, app, '/more');
        await unauthenticated.getByRole('button', { name: 'Sign Out', exact: true }).click();
      } else await unauthenticated.getByRole('button', { name: /Logout/ }).click();
      await expect(unauthenticated).toHaveURL(/login/);
      await go(unauthenticated, app, '/invoices');
      await expect(unauthenticated).toHaveURL(/login/);
    }, unauthenticated);
  } finally { await unauthenticated.context().close(); }
  const mobile = await makePage('mobile', 'ROOT');
  const web = await makePage('website', 'ROOT');
  try {
    await creditCycle(mobile, web);
    await e01(mobile, web);
    await sessionAndRoles();
    await reports(mobile, web);
    await analyticsCycle();
  } finally {
    await mobile.context().close();
    await web.context().close();
  }
}
(async () => {
  await mkdir(output, { recursive: true });
  assert.ok(!existsSync(resolve(output, 'cases.jsonl')), 'Use a separate evidence folder for each cycle.');
  runtime = await start();
  try {
    browser = await chromium.launch({
      executablePath: process.env.ZONE_QA_CHROME || '/opt/google/chrome/chrome',
      downloadsPath: resolve(output, '.downloads'),
    });
    const requested = sample ? sample.split(',').map(Number) : [20, 1, 10, 21, ...sizes.map(size => size.id)];
    for (const id of new Set(requested)) {
      const viewport = sizes.find(size => size.id === id);
      assert.ok(viewport, 'Unknown viewport ' + id);
      current = viewport;
      await cycle();
      console.log('Viewport', viewport.id, viewport.width, viewport.height, 'complete');
    }
  } finally {
    await writeFile(resolve(output, 'summary.json'), JSON.stringify({
      totals: Object.fromEntries(['pass', 'fail', 'blocked'].map(status => [status, cases.filter(c => c.status === status).length])),
      viewports: sizes.filter(size => cases.some(c => c.viewport === size.id)),
      postgrest: Object.fromEntries(runtime.transport), proxyErrors: Object.fromEntries(runtime.proxyErrors), cases: cases.length,
    }, null, 2));
    await browser?.close();
    await runtime.close();
    if (cases.some(result => result.status !== 'pass') || runtime.proxyErrors.size > 0 || existsSync(resolve(output, 'browser-errors.jsonl'))) {
      process.exitCode = 1;
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
