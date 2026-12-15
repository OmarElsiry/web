// Run with the isolated responsive fixture. Optional PDF output stays under ZONE_QA_PDF_DIR.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdir } = require('node:fs/promises');
const { join } = require('node:path');
const { chromium, expect } = require('@playwright/test');
const { start, origins, users } = require('./runtime.cjs');

async function seed(db) {
  const id = 'QA-' + randomUUID().slice(0, 8).toUpperCase();
  await db.query('INSERT INTO "Customer"(id,name,phone,balance,"updatedAt") VALUES($1,$2,$3,1000,now())',
    [id, 'Print Test', '01000001235']);
  await db.query('INSERT INTO "Category"(id,name) VALUES($1,$1)', [id]);
  await db.query('INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice") VALUES($1,$2,$1,$1,400,1000)',
    [id, 'Print preview coffee']);
  await db.query('INSERT INTO "Invoice"(id,"totalAmount","paymentMethod","customerName","customerId","userId","currentBalance") VALUES ($1,1000,$2,$3,$1,$4,1000)',
    [id,'CREDIT','Print Test',users[0].id]);
  await db.query('INSERT INTO "InvoiceItem"(id,"invoiceId","productId",quantity,"unitPrice",subtotal) VALUES ($1,$1,$1,1,1000,1000)', [id]);
  return id;
}

async function verify(browser, runtime, app, locale, id) {
  const ar = locale === 'ar';
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await context.addCookies([runtime.cookie(app, 'ROOT')]);
  await context.route('**/*', r => new URL(r.request().url()).origin === origins[app] ? r.continue() : r.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('dialog', dialog => dialog.accept());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origins[app] + '/' + locale + '/invoices/' + id + '/print');
  const paper = page.locator('[data-print-paper]');
  await expect(paper).toContainText('Print preview coffee');
  const settings = page.getByRole('region', { name: ar ? 'إعدادات الطباعة' : 'Print settings', exact: true });
  await expect(settings).toBeVisible();
  const print = settings.getByRole('button', { name: ar ? 'طباعة الفاتورة' : 'Print invoice', exact: true });
  const ref = settings.getByRole('textbox', { name: ar ? 'الرقم المرجعي' : 'Reference number' });
  await expect(ref).toHaveValue(id);
  const customer = settings.locator('summary').filter({ hasText: ar ? 'بيانات العميل' : 'Customer details' });
  await customer.focus();
  await page.keyboard.press('Enter');
  const city = settings.getByLabel(ar ? 'المدينة' : 'City', { exact: true });
  await city.fill('Cairo');
  await expect(paper).toContainText('Cairo');
  const toggle = settings.getByRole('checkbox', { name: ar ? /إظهار المدينة/ : /Include City/ });
  await toggle.uncheck();
  await expect(paper.getByText('Cairo', {exact: true})).toHaveCount(0);
  await toggle.check();
  await expect(paper.getByText('Cairo', {exact: true})).toBeVisible();
  await customer.click();
  const employee = settings.locator('summary').filter({ hasText: ar ? 'بيانات الموظف' : 'Employee details' });
  await employee.click();
  await settings.getByLabel(ar ? 'اسم الموظف' : 'Employee name').fill('Test Operator');
  await expect(paper).toContainText('Test Operator');
  await employee.click();
  const sku = settings.getByRole('checkbox', { name: ar ? 'رقم الصنف' : 'SKU' });
  await sku.uncheck();
  await expect(paper.locator('tbody tr').filter({ hasText: 'Print preview coffee' })).not.toContainText(id);
  await sku.check();
  await expect(paper.locator('tbody tr').filter({ hasText: 'Print preview coffee' })).toContainText(id);
  await page.evaluate(() => { window.print = () => { document.documentElement.dataset.printed = 'true'; }; });
  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1024, 600], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect(print).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await settings.getByRole('button', { name: ar ? 'إخفاء الإعدادات' : 'Hide settings' }).click();
    await expect(ref).toHaveCount(0);
    await print.click();
    await expect(page.locator('html')).toHaveAttribute('data-printed', 'true');
    await page.evaluate(() => { delete document.documentElement.dataset.printed; });
    await settings.getByRole('button', { name: ar ? 'إظهار الإعدادات' : 'Show settings' }).click();
    await expect(ref).toHaveValue(id);
    await expect(paper.getByText('Cairo', {exact: true})).toBeVisible();
    await expect(paper).toContainText('Test Operator');
    await print.click();
    await expect(page.locator('html')).toHaveAttribute('data-printed', 'true');
    await page.evaluate(() => { delete document.documentElement.dataset.printed; });
  }
  await page.emulateMedia({ media: 'print' });
  await expect(settings).toBeHidden();
  await expect(paper.locator('[data-print-financials]')).toBeVisible();
  await expect(paper.locator('[data-print-signatures]')).toBeVisible();
  const folder = process.env.ZONE_QA_PDF_DIR;
  if (folder) await mkdir(folder, { recursive: true });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true,
    path: folder ? join(folder, app + '-' + locale + '.pdf') : undefined });
  assert.ok(pdf.byteLength > 5000);
  if (app === 'mobile') {
    await page.emulateMedia({ media: 'screen' });
    const back = settings.getByRole('link', { name: ar ? 'العودة إلى الفواتير' : 'Back to invoices' });
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).toHaveURL(origins.mobile + '/' + locale + '/m/invoices');
  }
  assert.deepEqual(errors, []);
  await context.close();
  console.log(app, locale, '5 widths, settings, columns and print passed');
}

(async () => {
  const runtime = await start();
  let browser;
  try {
    const id = await seed(runtime.db);
    browser = await chromium.launch({ executablePath: process.env.ZONE_QA_CHROME || '/opt/google/chrome/chrome' });
    for (const app of ['website', 'mobile']) {
      for (const locale of ['en', 'ar']) await verify(browser, runtime, app, locale, id);
    }
  } finally {
    await browser?.close();
    await runtime.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
