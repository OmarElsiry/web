// Run from the project root against the local responsive fixture and production builds.
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');
const { start, path, origins } = require('./runtime.cjs');

async function openPage(browser, runtime, app, locale, route, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
  await context.addCookies([runtime.cookie(app, 'ROOT')]);
  await context.route('**/*', route => new URL(route.request().url()).origin === origins[app]
    ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  if (locale === 'ar') await page.addInitScript(() => localStorage.setItem('zone_android_theme', 'dark'));
  await page.goto(path(app, route, locale));
  return page;
}

async function checkSearch(browser, runtime, locale) {
  const page = await openPage(browser, runtime, 'website', locale, '/dashboard', 768, 1024);
  const opener = page.getByRole('button', { name: locale === 'ar' ? 'بحث سريع' : 'Quick search', exact: true });
  await opener.click();
  const search = page.getByRole('combobox');
  await expect(search).toBeFocused();
  const list = page.getByRole('listbox');
  const selected = list.locator('[aria-selected=true]');
  const options = list.getByRole('option');
  const count = await options.count();
  assert.ok(count > 10);
  async function checkSelection(index) {
    await expect(search).toHaveAttribute('aria-activedescendant', 'quick-result-' + index);
    await expect.poll(() => selected.evaluate(node => {
      const row = node.getBoundingClientRect();
      const list = node.closest('[role=listbox]').getBoundingClientRect();
      return row.top >= list.top - 1 && row.bottom <= list.bottom + 1;
    })).toBe(true);
  }
  const modal = page.getByRole('dialog');
  const previous = modal.getByRole('button', { name: locale === 'ar' ? 'النتيجة السابقة' : 'Previous result' });
  const next = modal.getByRole('button', { name: locale === 'ar' ? 'النتيجة التالية' : 'Next result' });
  const open = modal.getByRole('button', { name: locale === 'ar' ? 'فتح' : 'Open', exact: true });
  await previous.click();
  await checkSelection(count - 1);
  await next.click();
  await checkSelection(0);
  await expect(search).toBeFocused();
  await search.press('ArrowUp');
  await checkSelection(count - 1);
  await search.press('ArrowDown');
  await checkSelection(0);
  await page.setViewportSize({ width: 740, height: 360 });
  for (let index = 1; index <= 10; index++) {
    await search.press('ArrowDown');
    await checkSelection(index);
  }
  await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await search.dispatchEvent('keydown', { key: 'ArrowDown', isComposing: true });
  await checkSelection(10);
  await search.fill('zz-no-result-zz');
  await expect(options).toHaveCount(0);
  await expect(previous).toBeDisabled();
  await expect(next).toBeDisabled();
  await expect(open).toBeDisabled();
  await expect(search).not.toHaveAttribute('aria-activedescendant', /.+/);
  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await page.setViewportSize({ width: 768, height: 1024 });
  await opener.focus();
  await opener.press('Enter');
  await expect(search).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(search).toBeFocused();
  await search.fill('/products');
  await expect(selected).toContainText(locale === 'ar' ? 'الأصناف' : 'Products');
  if (locale === 'ar') await open.click();
  else await search.press('Enter');
  await expect(page).toHaveURL(path('website', '/products', locale));
  await page.context().close();
  console.log(locale, 'Quick Search, composition, scroll, navigation and focus passed');
}

async function checkGuide(browser, runtime, locale) {
  const page = await openPage(browser, runtime, 'website', locale, '/guide', 360, 800);
  const open = page.getByRole('button', { name: locale === 'ar' ? /^تكبير الصورة/ : /^Zoom screenshot/ }).first();
  await open.click();
  const dialog = page.getByTestId('guide-lightbox');
  const image = dialog.locator('img');
  await expect(image).toHaveAttribute('src', '/guide/dashboard-' + locale + '.png');
  await expect.poll(() => image.evaluate(el => el.naturalWidth)).toBeGreaterThan(0);
  const zoomIn = dialog.getByRole('button', { name: locale === 'ar' ? 'تكبير' : 'Zoom in', exact: true });
  await zoomIn.press('Enter');
  await expect(dialog.locator('output')).toHaveText('150%');
  const region = dialog.getByRole('region');
  assert.ok(await region.evaluate(el => el.scrollWidth > el.clientWidth));
  await region.focus();
  await page.keyboard.press(locale === 'ar' ? 'ArrowLeft' : 'ArrowRight');
  await expect.poll(() => region.evaluate(el => Math.abs(el.scrollLeft))).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await page.context().close();
  console.log(locale, 'Guide language, zoom, scroll and dismissal passed');
}

async function checkStaff(browser, runtime, locale) {
  const page = await openPage(browser, runtime, 'mobile', locale, '/users', 360, 800);
  const add = page.getByRole('button', { name: locale === 'ar' ? 'إضافة مستخدم' : 'Add User' });
  await add.click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('button[type=submit]').click();
  await expect(dialog.locator('#u-email')).toBeFocused();
  await dialog.locator('summary').click();
  const permissions = dialog.getByRole('checkbox');
  await expect(permissions).toHaveCount(13);
  for (const [role, total] of [['SALESPERSON', 4], ['ACCOUNTANT', 7], ['READ_ONLY', 2]]) {
    await dialog.locator('#u-role').selectOption(role);
    await expect(dialog.locator('input:checked')).toHaveCount(total);
  }
  assert.ok((await dialog.locator('details label').allTextContents()).every(label =>
    locale === 'ar' ? /[\u0600-\u06ff]/.test(label) : !/[\u0600-\u06ff]/.test(label)));
  await page.setViewportSize({ width: 740, height: 360 });
  await permissions.last().check();
  await expect(dialog.locator('input:checked')).toHaveCount(3);
  await expect(dialog.locator('button[type=submit]')).toBeInViewport({ ratio: 0.98 });
  for (const discard of [false, true]) {
    const confirmation = page.waitForEvent('dialog').then(async prompt => {
      assert.equal(prompt.type(), 'confirm');
      if (discard) await prompt.accept();
      else await prompt.dismiss();
    });
    await page.keyboard.press('Escape');
    await confirmation;
    if (!discard) {
      await expect(dialog).toBeVisible();
      await expect(permissions.last()).toBeChecked();
      // Resume editing between dismissal gestures to verify the draft is still interactive.
      await permissions.last().uncheck();
      await expect(dialog.locator('input:checked')).toHaveCount(2);
      await permissions.last().check();
    }
  }
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
  await page.context().close();
  console.log(locale, 'Staff creation, role changes and translated permissions passed');
}

async function checkFilters(browser, runtime, locale) {
  const ar = locale === 'ar';
  for (const route of ['/expenses', '/movements']) {
    const page = await openPage(browser, runtime, 'website', locale, route, 768, 1024);
    const start = page.getByLabel(ar ? /^من/ : /^From/).and(page.locator('input[type=date]'));
    const end = page.getByLabel(ar ? /^إلى/ : /^To/).and(page.locator('input[type=date]'));
    await start.fill('2026-02-01');
    await end.fill('2026-02-12');
    await page.setViewportSize({ width: 360, height: 780 });
    await expect(start).toHaveValue('2026-02-01');
    await expect(end).toHaveValue('2026-02-12');
    await start.fill('');
    await expect(start).toHaveValue('');
    await expect(end).toHaveValue('2026-02-12');
    await page.context().close();
  }
  console.log(locale, 'Expense and movement date filters passed');
}

async function checkInventory(browser, runtime, locale) {
  const ar = locale === 'ar';
  const page = await openPage(browser, runtime, 'website', locale, '/products', 768, 1024);
  const archive = page.getByRole('button', { name: ar ? 'الأصناف المؤرشفة' : 'Archived products', exact: true });
  await archive.press('Enter');
  await expect(archive).toHaveAttribute('aria-expanded', 'true');
  await archive.click();
  await expect(archive).toHaveAttribute('aria-expanded', 'false');
  await page.goto(path('website', '/incoming', locale));
  const receipts = page.locator('main a[href$="/suppliers/incoming"]');
  await expect(receipts).toHaveCount(1);
  await receipts.click();
  await expect(page).toHaveURL(path('website', '/suppliers/incoming', locale));
  await page.getByRole('button', { name: ar ? 'استلام بضاعة' : 'Receive goods', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const units = dialog.getByLabel(ar ? 'عدد الوحدات المستلمة' : 'Quantity (units)');
  await expect(units).toHaveValue('1');
  await units.fill('3');
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(units).toHaveValue('3');
  await expect.poll(() => dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.context().close();
  console.log(locale, 'Archive disclosure, receipt navigation and unit input passed');
}

async function checkSections(browser, runtime, locale) {
  const page = await openPage(browser, runtime, 'website', locale, '/users', 1440, 900);
  const side = page.getByTestId('website-sidebar');
  const menu = page.getByTestId('website-sidebar-nav');
  const active = menu.locator('a[aria-current=page]');
  const trigger = id => menu.locator('button[aria-controls="sidebar-group-' + id + '"]');
  const panel = id => menu.locator('#sidebar-group-' + id);
  async function currentVisible(url) {
    await expect(active).toHaveCount(1);
    await expect(active).toHaveAttribute('href', new RegExp('/' + url + '$'));
    await expect.poll(() => active.evaluate(el => {
      const row = el.getBoundingClientRect();
      const bounds = el.closest('nav').getBoundingClientRect();
      return row.height >= 40 && row.bottom <= bounds.bottom + 1 && row.top >= bounds.top - 1;
    })).toBe(true);
  }
  await currentVisible('users');
  await page.setViewportSize({width: 768, height: 1024});
  await currentVisible('users');
  const guide = side.getByTestId('sidebar-hidden-guide-link');
  await expect(guide).toBeInViewport({ ratio: 0.99 });
  assert.ok(await guide.evaluate(el => el.clientHeight >= 44 && el.scrollWidth <= el.clientWidth));
  const header = page.getByTestId('dashboard-top-header');
  const smallControls = await header.locator('button:visible, a:visible').evaluateAll(nodes =>
    nodes.filter(el => el.getBoundingClientRect().height < 44).map(el => el.outerHTML.slice(0, 100)));
  assert.deepEqual(smallControls, []);
  await trigger('suppliers').focus();
  await page.keyboard.press('Enter');
  await expect(trigger('suppliers')).toHaveAttribute('aria-expanded', 'true');
  const due = panel('suppliers').locator('a[href$="/suppliers/payables"]');
  await expect(due).toBeVisible();
  await due.click();
  await currentVisible('suppliers/payables');
  await expect(trigger('suppliers')).toHaveAttribute('aria-expanded', 'true');
  await expect(trigger('management')).toHaveAttribute('aria-expanded', 'false');
  for (const id of ['sales', 'inventory', 'management']) {
    await trigger(id).click();
    await expect(panel(id)).toBeVisible();
    const clipped = await panel(id).locator('a span').evaluateAll(nodes => nodes.filter(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      const link = el.closest('a').getBoundingClientRect();
      return el.scrollWidth > el.clientWidth + 1 || text.left < link.left - 1
        || text.right > link.right + 1 || text.top < link.top - 1 || text.bottom > link.bottom + 1;
    }).map(el => el.textContent));
    assert.deepEqual(clipped, []);
  }
  await panel('sales').locator('a[href$="/staff-sales"]').click();
  await currentVisible('staff-sales');
  await page.setViewportSize({width: 1024, height: 500});
  await currentVisible('staff-sales');
  await side.getByRole('button', { name: locale === 'ar' ? 'طي القائمة الجانبية' : 'Collapse sidebar' }).click();
  await currentVisible('staff-sales');
  await expect(active).toHaveAccessibleName(locale === 'ar' ? 'مبيعات الموظفين' : 'Staff Sales');
  await side.getByRole('button', { name: locale === 'ar' ? 'توسيع القائمة الجانبية' : 'Expand sidebar' }).click();
  await currentVisible('staff-sales');
  await side.getByRole('button', { name: locale === 'ar' ? 'طي القائمة الجانبية' : 'Collapse sidebar' }).click();
  await page.setViewportSize({width: 375, height: 812});
  await expect(side).toBeHidden();
  const menuButton = page.getByTestId('website-mobile-bottom-nav').getByRole('button', {
    name: locale === 'ar' ? 'فتح القائمة الكاملة' : 'Open full menu'
  });
  await menuButton.click();
  await expect(side).toBeVisible();
  await expect(active).toHaveText(locale === 'ar' ? 'مبيعات الموظفين' : 'Staff Sales');
  await currentVisible('staff-sales');
  await side.getByRole('button', { name: locale === 'ar' ? 'إغلاق القائمة' : 'Close sidebar' }).click();
  await expect(side).toBeHidden();
  await page.context().close();
  console.log(locale, 'section navigation, active links, resizing and readable labels passed');
}

async function checkMobileDashboard(browser, runtime, locale) {
  const page = await openPage(browser, runtime, 'mobile', locale, '', 360, 800);
  const main = page.getByTestId('mobile-app-main');
  const tabs = page.getByTestId('mobile-app-bottom-nav');
  const points = main.locator('section button[aria-pressed]');
  await expect(points).toHaveCount(7);
  await points.last().click();
  await expect(points.last()).toHaveAttribute('aria-pressed','true');
  await expect(main.getByRole('status').first()).toBeVisible();
  await points.last().click();
  await expect(points.last()).toHaveAttribute('aria-pressed','false');
  for (const [width,height] of [[320,640], [360,800], [812,375]]) {
    await page.setViewportSize({width,height});
    await main.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => main.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThanOrEqual(1);
    const bounds = await main.boundingBox();
    const nav = await tabs.boundingBox();
    assert.ok(nav.y + 1 >= bounds.y + bounds.height);
    const crowded = await tabs.locator('a').evaluateAll(links => links.filter(el =>
      el.scrollWidth > el.clientWidth + 1 || el.offsetHeight < 44).map(el => el.textContent));
    assert.deepEqual(crowded, []);
  }
  await tabs.locator('a[href$="/invoices"]').click();
  await expect(tabs.locator('a[href$="/invoices"]')).toHaveAttribute('aria-current', 'page');
  await page.context().close();
  console.log(locale, 'day selection, scrolling and mobile bottom tabs passed');
}


(async () => {
  const runtime = await start();
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.ZONE_QA_CHROME || '/opt/google/chrome/chrome' });
    for (const locale of ['en', 'ar']) {
      await checkSearch(browser, runtime, locale);
      await checkGuide(browser, runtime, locale);
      await checkSections(browser, runtime, locale);
      await checkFilters(browser, runtime, locale);
      await checkInventory(browser, runtime, locale);
      await checkMobileDashboard(browser, runtime, locale);
      await checkStaff(browser, runtime, locale);
    }
  } finally {
    await browser?.close();
    await runtime.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
