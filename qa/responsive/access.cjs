// Use only runtime.cjs's isolated fixture. Expected permissions are independent of the UI.
const assert=require('node:assert/strict');
const {chromium,expect}=require('@playwright/test');
const {start,path,origins,users}=require('./runtime.cjs');
const {randomUUID}=require('node:crypto');
const rules={
 ROOT:'*', ADMIN:'*', ACCOUNTANT:'dashboard invoices customers expenses profits staff-sales logs',
 SALESPERSON:'dashboard sales invoices customers', READ_ONLY:'dashboard invoices', SCOPED:'dashboard invoices'
};
const routes={
 dashboard:['dashboard','analytics'],sales:['sales'],invoices:['invoices','refunds'],
 customers:['customers'], expenses:['expenses'],profits:['profits'],'staff-sales':['staff-sales'],
 logs:['logs'],users:['users'],products:['products','pricing','inventory'],
 movements:['movements','incoming','suppliers','suppliers/incoming','suppliers/payables','suppliers/debts'],
 stocktake:['stocktake']
};
const allowed=(role,area)=>rules[role]==='*'||rules[role].split(' ').includes(area);
let runtime,browser;
const failures=[];
async function open(app,role) {
 const ctx=await browser.newContext({viewport:app==='mobile'?{width:390,height:844}:{width:1440,height:1000},
   extraHTTPHeaders:{'x-forwarded-for':'192.0.2.'+(10+Object.keys(rules).indexOf(role))},serviceWorkers:'block'});
 await ctx.addCookies([runtime.cookie(app,role)]);
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===origins[app]?r.continue():r.abort());
 const p=await ctx.newPage();
 p.setDefaultTimeout(14000);
 p.on('pageerror',e=>failures.push([role,app,e.message]));
 return p;
}
async function check(app,role) {
 const p=await open(app,role);
 const mobile=app==='mobile';
 let count=0,buttons=0;
 try {
  for (const [area,paths] of Object.entries(routes)) for (const route of paths) {
   if (mobile?['refunds','products','pricing','movements','incoming','suppliers/payables','stocktake'].includes(route)
     :['inventory','suppliers/debts'].includes(route)) continue;
   if(process.env.ONLY_ROUTES && !process.env.ONLY_ROUTES.split(",").includes(route))continue;
   const expected=allowed(role,area);
   const url=path(app,mobile&&route==='dashboard'?'/':'/'+route);
   try {
    await p.goto(url,{waitUntil:'domcontentloaded'});
    const panel=p.locator('[data-testid="access-granted"],[data-testid="access-denied"]').first();
    await panel.waitFor({state:'attached'});
    const actual=await panel.getAttribute('data-testid');
    assert.equal(actual,expected?'access-granted':'access-denied');
    if (!expected) assert.equal(await panel.locator('button,input,form').count(),0);
    if(expected && process.env.ZONE_CONTROL_LOG)await require('./controls.cjs').exercise(p,panel,{app,role,route});
    buttons+=await panel.getByRole('button').count();
    count++;
   } catch(e){failures.push([app,role,route,expected,e.message.slice(0,200)]);}
  }
  const report=await p.request.get(origins[app]+'/api/reports/inventory/pdf');
  assert.equal(report.status(),allowed(role,'products')?200:403);
  if(mobile){
    for(const [resource,area] of [['products','sales'],['categories','sales'],['invoices','invoices']]){
      const r=await p.request.get(origins[app]+'/api/mobile/bootstrap?resource='+resource);
      assert.equal(r.status(),allowed(role,area)?200:403);
    }
  }
  console.log(app,role,{count,buttons});
 } finally {await p.context().close();}
}
async function draft(app,role) {
 const p=await open(app,role);
 try {
  await p.goto(path(app,'/customers'));
  await p.getByRole('button',{name:'Add Customer',exact:true}).first().click();
  const field=app==='mobile'?p.locator('#cust-name'):p.locator('.fixed.inset-0:not(.h-dvh) input[type=text]').first();
  const close=p.getByRole('button',{name:'Close',exact:true}).last();
  const name='Unsaved '+randomUUID();
  await field.fill(name);
  for(const discard of [false,true]){
   let message;
   p.once('dialog',d=>{message=d.message();return discard?d.accept():d.dismiss()});
   await close.click();
   assert.match(message,/unsaved changes/i);
   if (!discard) await expect(field).toHaveValue(name);
  }
  await expect(field).toBeHidden();
  assert.equal((await runtime.db.query('SELECT count(*)::int n FROM "Customer" WHERE name=$1',[name])).rows[0].n,0);
  console.log(app,role,'draft preserved then discarded, rows 0');
 } finally {await p.context().close()}
}
async function stars(){
 const id=randomUUID();
 const db=runtime.db;
 await db.query('INSERT INTO "Category"(id,name) VALUES ($1,$1)',[id]);
 await db.query(`INSERT INTO "Location"(id,name,type) SELECT $1,$1,'WAREHOUSE' WHERE NOT EXISTS(SELECT FROM "Location" WHERE type='WAREHOUSE')`,[id]);
 await db.query('INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice") VALUES ($1,$1,$1,$1,42,80)',[id]);
 await db.query(`INSERT INTO "Inventory"(id,"productId","locationId",quantity) SELECT $1,$1,id,10 FROM "Location" WHERE type='WAREHOUSE' ORDER BY name,id LIMIT 1`,[id]);
 const web=await open('website','ROOT'),mobile=await open('mobile','ROOT'),other=await open('website','ADMIN');
 const selected=async()=> (await db.query('SELECT selected FROM zone_internal.favorites WHERE actor=$1 AND product=$2',[users[0].id,id])).rows[0]?.selected;
 const star=p=>p.getByRole('button',{name:'Mark as favorite'}).and(p.locator('[aria-description="'+id+'"]')).first();
 async function show(p){
  await p.goto(path(p===mobile?'mobile':'website','/sales'));
  await p.getByPlaceholder(p===mobile?'Search product by name or SKU...':'ابحث عن صنف لإضافته للفاتورة...').fill(id);
  await star(p).waitFor();
 }
 await show(web);
 await star(web).click();
 await expect.poll(selected,{timeout:12000}).toBe(true);
 await show(mobile);
 await expect(star(mobile)).toHaveAttribute('aria-pressed','true');
 await show(other);
 await expect(star(other)).toHaveAttribute('aria-pressed','false');
 await mobile.context().setOffline(true);
 await mobile.waitForFunction(()=>!navigator.onLine);
 await star(mobile).click();
 await expect(star(mobile)).toHaveAttribute('aria-pressed','false');
 assert.equal(await selected(),true);
 await mobile.context().setOffline(false);
 await expect.poll(selected,{timeout:12000}).toBe(false);
 await web.bringToFront();
 await web.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(star(web)).toHaveAttribute('aria-pressed','false',{timeout:18000});
 console.log('web -> mobile, isolation, offline removal -> web passed');
 for(const p of [web,mobile,other])await p.context().close();
}
async function invoiceControls(){
 // Uses the sole sale from concurrency.cjs on a fresh fixture.
 const {rows:[invoice],rowCount}=await runtime.db.query('SELECT id,"customerId" FROM "Invoice"');
 assert.equal(rowCount,1);
 for(const role of Object.keys(rules))for(const app of ['website','mobile']){
  const p=await open(app,role);
  const mobile=app==='mobile';
  try{
   await p.goto(path(app,'/invoices'+(mobile?'?open='+invoice.id:'')));
   if(!mobile)await p.locator('div[data-id="'+invoice.id+'"]').getByText('# '+invoice.id.slice(0,8).toUpperCase(),{exact:true}).first().click();
   else await p.getByRole('dialog',{name:/^Invoice #/}).waitFor();
   const refund=p.getByRole('button',{name:mobile?/Process Refund/:/Process Item Refund/});
   if(role==='READ_ONLY'){
    await p.waitForLoadState('networkidle');
    await expect(refund).toHaveCount(0);
   }else{
    await refund.click();
    const submit=p.getByRole('button',{name:mobile?'Confirm Refund & Update Stock':'Process Refund',exact:true});
    await expect(submit).toBeDisabled();
    if(mobile)await p.getByRole('button',{name:/Increase refund/}).click();
    else await p.getByLabel(/Refund quantity for/).fill('1');
    await expect(submit).toBeEnabled();
    const close=p.getByRole('button',{name:mobile?'Close':'Cancel',exact:true}).last();
    for(const discard of [false,true]){
     let message='';
     p.once('dialog',d=>{message=d.message();return discard?d.accept():d.dismiss()});
     await close.click();
     assert.match(message,/unsaved changes/i);
     if(discard)await expect(submit).toBeHidden();
     else await expect(submit).toBeEnabled();
    }
   }
   const state=await runtime.db.query('SELECT balance::float balance,(SELECT count(*)::int FROM "Refund") refunds FROM "Customer" WHERE id=$1',[invoice.customerId]);
   assert.deepEqual(state.rows,[{balance:580,refunds:0}]);
   console.log(role,app,'invoice controls pass');
  }catch(e){console.error(app,role,e.message.slice(0,350));failures.push([app,role,e.message.slice(0,300)])}
  finally{await p.context().close()}
 }
 assert.deepEqual(failures,[]);
}
(async()=>{
 runtime=await start();
 try{
  browser=await chromium.launch({executablePath:process.env.ZONE_QA_CHROME||'/opt/google/chrome/chrome'});
  if(process.env.INVOICE_ONLY)return await invoiceControls();
  if(!process.env.MATRIX_ONLY){
   if(!process.env.DRAFT_ONLY) await stars();
   for(const role of Object.keys(rules).filter(x=>allowed(x,'customers')))
    for(const app of ['website','mobile'])await draft(app,role);
  }
  if(!process.env.FOCUS_ONLY)for(const role of Object.keys(rules).filter(role=>!process.env.ONLY_ROLE || role===process.env.ONLY_ROLE))
    for(const app of ['website','mobile'])if(!process.env.ONLY_APP || app===process.env.ONLY_APP)await check(app,role).catch(e=>failures.push([role,app,e.message]));
  assert.deepEqual(failures,[]);
 }finally{await browser?.close();await runtime.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
