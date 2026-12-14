const { randomUUID } = require('node:crypto');
const { chromium, expect } = require('@playwright/test');
const { start, path, users, origins } = require('./runtime.cjs');

async function check(runtime, browser, app) {
  const mobile = app === 'mobile';
  const id = randomUUID();
  const name = 'Draft ' + id.slice(0, 8);
  const db = runtime.db;
  await db.query('INSERT INTO "Customer"(id,name,"updatedAt") VALUES($1,$2,now())', [id, name]);
  await db.query(`INSERT INTO "AuditLog"(id,"userId",action,reason)
    VALUES ($1,$2,'ORDER_EDIT_DRAFT',$3)`, ['order-draft:sale:' + id, users[0].id, JSON.stringify({customerId:id})]);
  const ctx = await browser.newContext({viewport:mobile ? {width:390,height:844} : {width:1440,height:1000},serviceWorkers:'block'});
  await ctx.addCookies([runtime.cookie(app,'ROOT')]);
  await ctx.route('**/*', r => new URL(r.request().url()).origin === origins[app] ? r.continue() : r.abort());
  const page = await ctx.newPage();
  page.setDefaultTimeout(7000);
  try {
    await page.goto(path(app,'/customers'));
    await page.getByRole('textbox').first().fill(name);
    await expect(page.getByText(name,{exact:true}).first()).toBeVisible();
    await page.getByRole('button',{name:mobile ? 'Delete '+name : 'Delete',exact:true}).first().click();
    await page.getByRole('button',{name:mobile ? 'Delete' : 'Yes, Delete',exact:true}).click();
    await expect(page.getByText('Save or discard the invoice edit draft before deleting this customer.')).toBeVisible();
    expect((await db.query('SELECT id FROM "Customer" WHERE id=$1',[id])).rowCount).toBe(1);
    console.log(app, 'protected customer and explained the open draft');
  } finally {
    await ctx.close();
  }
}

(async () => {
  const runtime = await start();
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.ZONE_QA_CHROME || '/opt/google/chrome/chrome'});
    for (const app of ['website','mobile']) await check(runtime,browser,app);
  } finally {
    await browser?.close();
    await runtime.close();
  }
})().catch(error => {console.error(error); process.exitCode=1;});
