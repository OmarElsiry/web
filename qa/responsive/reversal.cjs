const assert = require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {chromium,expect}=require('@playwright/test');
const {start,path,origins,users}=require('./runtime.cjs');

async function run(runtime,browser,app) {
 const db=runtime.db,id=randomUUID(), actor=users[0].id;
 await db.query('INSERT INTO "Category"(id,name) VALUES($1,$1)',[id]);
 await db.query('INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice") VALUES($1,$1,$1,$1,5,10)',[id]);
 await db.query(`INSERT INTO "Location"(id,name,type) SELECT $1,$1,'WAREHOUSE' WHERE NOT EXISTS(SELECT FROM "Location" WHERE type='WAREHOUSE')`,[id]);
 const {rows}=await db.query('SELECT public.record_order_refund($1,$2,NULL,$3) data',[actor,id,{items:[{productId:id,quantity:1,condition:'NEW',unitPrice:10}]}]);
 assert.equal(rows[0].data.id,id);
 const context=await browser.newContext({viewport:app==='website'?{width:1440,height:1000}:{width:390,height:844},serviceWorkers:'block'});
 await context.addCookies([runtime.cookie(app,'ROOT')]);
 await context.route('**/*',r=>new URL(r.request().url()).origin===origins[app]?r.continue():r.abort());
 const p=await context.newPage();
 p.setDefaultTimeout(9000);
 try {
   await p.goto(path(app,app==='website'?'/refunds':'/invoices'));
   if(app==='mobile'){
     await p.getByText(/^Refunds \(/).first().click();
     await p.getByRole('button',{name:'New Direct Refund'}).click();
   }
   await expect(p.getByText(/A direct refund leaves customer debt unchanged/)).toBeVisible();
   await p.waitForLoadState('networkidle');
   await p.getByText('Find the invoice',{exact:true}).click();
   if(app==='website'){
     await p.waitForURL('**/invoices');
     await p.waitForLoadState('networkidle');
     await p.goto(path(app,'/refunds'));
   }else await expect(p.getByRole('button',{name:'New Direct Refund'})).toHaveCount(0);
   assert.equal((await db.query('SELECT count(*)::int n FROM "Refund" WHERE id=$1',[id])).rows[0].n,1);
   if(app==='website')await p.locator('[data-id="'+id+'"]').first().click();
   else await p.getByText(/^Refunds \(/).first().click();
   await p.getByRole('button',{name:'Reverse refund'}).first().click();
   const save=p.getByRole('button',{name:'Confirm reversal'});
   await expect(save).toBeDisabled();
   await p.getByLabel('Reason for reversal').fill('Test reversal');
   await p.getByRole('checkbox').last().check();
   await save.click();
   await expect(p.getByText(/Refund reversed. Original/)).toBeVisible();
   const {rows:[snapshot]}=await db.query(`SELECT reversed_by, (SELECT count(*)::int FROM "Refund" WHERE id=$1) active,
      (SELECT quantity FROM "Inventory" WHERE "productId"=$1) quantity FROM zone_internal.refund_receipts WHERE id=$1`,[id]);
   assert.deepEqual(snapshot,{reversed_by:actor,active:0,quantity:0});
   await p.waitForLoadState('networkidle');
   console.log(app,'reversal passed');
 }catch(e){console.error((await p.locator('body').innerText()).slice(-800));throw e}
 finally{await context.close()}
}
(async()=>{const r=await start();let b;try{b=await chromium.launch({executablePath:'/opt/google/chrome/chrome'});for(const a of ['website','mobile'])await run(r,b,a)}finally{await b?.close();await r.close()}})().catch(e=>{console.error(e);process.exitCode=1});
