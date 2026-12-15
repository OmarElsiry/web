const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {chromium, expect} = require('@playwright/test');
const {start, path, origins} = require('./runtime.cjs');

async function check(runtime,browser,app){
  const id=randomUUID(), name='Ledger '+id.slice(0,8);
  const db=runtime.db;
  for(const table of ['Customer','Supplier']) await db.query('INSERT INTO "'+table+'"(id,name,balance,"updatedAt") VALUES($1,$2,2000,now())',[id,name]);
  const mobile=app==='mobile';
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},serviceWorkers:'block'});
  await ctx.addCookies([runtime.cookie(app,'ROOT')]);
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origins[app]?r.continue():r.abort());
  const page=await ctx.newPage();
  page.setDefaultTimeout(6500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',async dialog=>dialog.accept());
  const panel=page.getByTestId('account-ledger');
  const click=(label,section=panel)=>section.getByRole('button',{name:label,exact:true}).first().click();
  const value=async(table)=>(await db.query('SELECT balance::float FROM "'+table+'" WHERE id=$1',[id])).rows[0].balance;
  const submit = () => panel.locator('fieldset').getByRole('button', {
    name: /^(Save balance change|Confirm reversal|Record payment)$/,
  }).click();
  async function openPayment() {
    const toggle = panel.getByRole('button', {name:/^Ledger & allocations/});
    if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
    await click(mobile ? 'Record payment' : 'Payment from ledger');
  }
  async function save(table,target){
    await submit();
    await expect.poll(()=>value(table)).toBe(target);
    await expect(panel.getByText('Entry saved')).toBeVisible();
    await expect(panel.getByTestId('adjust-balance')).toBeVisible();
  }
  try{
    await page.goto(path(app,mobile?'/customers':'/customers/profile?id='+id));
    if(mobile) {
      await page.getByRole('textbox').first().fill(name);
      await page.getByText(name,{exact:true}).first().click();
    }
    await click('Adjust balance');
    await panel.getByLabel(/^Amount in EGP/).fill('٢٠٠');
    await panel.getByLabel('Reason').selectOption('1');
    await panel.getByLabel('Notes').fill('Credit agreement');
    await save('Customer',200);
    await expect(panel.getByText(/Credit agreement/)).toBeVisible();
    await click('Reverse adjustment');
    await panel.getByText(/2,000.00/).first().waitFor();
    await db.query('INSERT INTO "Invoice"(id,date,"customerId","totalAmount","amountPaid","paymentMethod","previousBalance","currentBalance") VALUES($1,now(),$1,500,0,\'CREDIT\',200,700)',[id]);
    await db.query('UPDATE "Customer" SET balance=balance+500 WHERE id=$1',[id]);
    await submit();
    await expect(panel.getByText(/Balance changed/)).toBeVisible();
    assert.equal(await value('Customer'),700);
    await click('Reverse adjustment');
    await save('Customer',2500);
    await openPayment();
    await panel.getByLabel(/^Amount in EGP/).fill('100');
    await save('Customer',2400);
    await expect(panel.getByText('Payment',{exact:true})).toBeVisible();
    await click('Adjust balance');
    await panel.getByLabel('Adjustment mode').selectOption('zero');
    await save('Customer',0);
    await expect(panel.locator('article').first()).toContainText('After 0.00');
    const buyer = randomUUID(), label = 'Split '+buyer.slice(0,8);
    await db.query('INSERT INTO "Customer"(id,name,balance,"updatedAt") VALUES($1,$2,1025.25,now())',[buyer,label]);
    await db.query(`INSERT INTO "Invoice"(id,date,"customerId","totalAmount","amountPaid","paymentMethod","previousBalance","currentBalance")
      VALUES($1,now()-interval '1 minute',$1,1000,0,'CREDIT',25.25,1025.25)`,[buyer]);
    await page.goto(path(app,mobile?'/customers':'/customers/profile?id='+buyer));
    if(mobile){
      await page.getByRole('textbox').first().fill(label);
      await page.getByText(label,{exact:true}).first().click();
    }
    await openPayment();
    await panel.getByLabel(/^Amount in EGP/).fill('100');
    await submit();
    await expect(panel).toContainText('Opening balance · 25.25');
    await expect(panel).toContainText('#'+buyer+' · 74.75');
    await expect(panel).toContainText('Estimated outstanding 925.25');
    assert.equal((await db.query('SELECT balance::float FROM "Customer" WHERE id=$1',[buyer])).rows[0].balance,925.25);
    console.log(app,'allocation 25.25 + 74.75, balance 925.25');
    await page.goto(path(app,'/suppliers/'+id));
    await click('Adjust balance');
    await panel.getByLabel('Adjustment mode').selectOption('subtract');
    const amount = panel.getByLabel(/^Amount in EGP/);
    await expect(amount).toHaveAttribute('required', '');
    await amount.fill('100');
    await panel.getByLabel('Reason').selectOption('8');
    const change = panel.getByRole('button',{ name:'Save balance change' });
    await expect(change).toBeDisabled();
    await panel.getByLabel('Notes').fill('Separate supplier note');
    await expect(change).toBeEnabled();
    await click('Cancel');
    await expect(panel.getByTestId('adjust-balance')).toBeVisible();
    assert.equal(await value('Supplier'),2000);
    await click('Adjust balance');
    await panel.getByLabel('Adjustment mode').selectOption('subtract');
    await panel.getByLabel(/^Amount in EGP/).fill('١٢٫٢٥');
    await save('Supplier',1987.75);
    await click('Reverse adjustment');
    await save('Supplier',2000);
    await page.goto(path(app,'/logs'));
    const logs=page.getByTestId('changes');
    await logs.getByRole('button',{name:/^Changes & adjustments/}).click();
    await logs.getByPlaceholder('Name, ID or operator').fill(id);
    await logs.getByLabel('Direction').selectOption('zero');
    await click('Show history',logs);
    await expect(logs.locator('details')).toHaveCount(1);
    await logs.locator('summary').click();
    await expect(logs).toContainText(id);
    await click('Edit a value',logs);
    await logs.getByLabel('Entity').selectOption('Supplier');
    await logs.getByPlaceholder('Name, ID or operator').fill(id);
    await click('Search',logs);
    await logs.getByLabel('Record',{exact:true}).selectOption(id);
    await logs.getByLabel('Field',{exact:true}).selectOption('name');
    await logs.getByLabel('New value').fill(name+' corrected');
    await logs.getByLabel('Reason').fill('spelling');
    await click('Save change',logs);
    await expect(logs.getByText(/Saved. Select/)).toBeVisible();
    assert.equal((await db.query('SELECT name FROM "Supplier" WHERE id=$1',[id])).rows[0].name,name+' corrected');
    await logs.getByLabel('Direction').selectOption('');
    await logs.getByPlaceholder('Name, ID or operator').fill(id);
    await click('Show history',logs);
    const correction=logs.locator('details').filter({hasText:'spelling'}).first();
    await correction.locator('summary').click();
    await click('Review undo',correction);
    await expect(logs.getByLabel('New value')).toHaveValue(name);
    await click('Save change',logs);
    await expect(logs.getByText(/Saved. Select/)).toBeVisible();
    assert.deepEqual((await db.query(`SELECT name,balance::float,
      (SELECT count(*)::int FROM zone_internal.changes undo JOIN zone_internal.changes initial ON undo.undo_of=initial.seq
       WHERE initial.ref=$1 AND initial.entity='Supplier' AND initial.note='spelling') AS linked
       FROM "Supplier" WHERE id=$1`,[id])).rows[0],{name,balance:2000,linked:1});
    assert.deepEqual(errors,[]);
    console.log(app,'balance set, undo, race, clear, supplier, changes filter and correction passed');
  }catch(e){console.error((await page.locator('body').innerText()).slice(-900));throw e}
  finally{await ctx.close()}
}
(async()=>{
 const runtime=await start();
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.ZONE_QA_CHROME||'/opt/google/chrome/chrome'});
  for(const app of ['website','mobile'])await check(runtime,browser,app);
 }finally{await browser?.close();await runtime.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
