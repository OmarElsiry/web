// Run with the isolated responsive fixture after building both apps.
const { chromium, expect } = require('@playwright/test');
const { start, path, origins } = require('./runtime.cjs');

async function check(browser, runtime, app, locale, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
  try {
    await context.addCookies([runtime.cookie(app, 'ROOT')]);
    await context.route('**/*', route => new URL(route.request().url()).origin === origins[app]
      ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto(path(app, '/customers', locale));
    const ar = locale === 'ar';
    const add = page.getByRole('button', { name: ar ? /^إضافة عميل/ : 'Add Customer' }).first();
    const dialog = page.getByRole('dialog');
    await add.focus();
    await add.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(dialog.locator(':focus')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(add).toBeFocused();

    if (app === 'website') {
      const upload = page.getByRole('button', { name: ar ? 'استيراد CSV' : 'Import CSV' });
      await upload.click();
      await expect(dialog).toContainText(ar ? 'اختيار ملف' : 'Choose CSV file');
      await page.keyboard.press('Tab');
      await expect(dialog.locator('input[type=file]')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(upload).toBeFocused();
    }
    console.log(app, locale, width, 'customer dialogs passed');
  } finally {
    await context.close();
  }
}

async function checkLoginFailure(browser, app, locale) {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    const message = locale === 'ar' ? 'تعذر تسجيل الدخول' : 'Sign-in failed';
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origins[app]) return route.abort();
      if (url.pathname === '/api/auth/login') {
        return route.fulfill({ status: 401, json: { success: false, error: message } });
      }
      return route.continue();
    });
    await page.goto(path(app, '/login', locale));
    await page.locator('input[type=email]').fill('demo@example.test');
    await page.locator('input[type=password]').fill('local-invalid-password');
    const submit = page.locator('button[type=submit]');
    await submit.click();
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await expect(submit).toBeEnabled();
    console.log(app, locale, 'sign-in failure and retry control passed');
  } finally {
    await context.close();
  }
}

(async () => {
  const runtime = await start();
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.ZONE_QA_CHROME || '/opt/google/chrome/chrome' });
    for (const locale of ['en', 'ar']) {
      for (const app of ['website', 'mobile']) await checkLoginFailure(browser, app, locale);
      await check(browser, runtime, 'website', locale, 768, 1024);
      await check(browser, runtime, 'mobile', locale, 360, 800);
    }
  } finally {
    await browser?.close();
    await runtime.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
