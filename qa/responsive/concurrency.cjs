// Against the disposable fixture only, after SQL tests and before browser runs.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {Pool} = require('pg');
const offset = Number(process.env.ZONE_QA_PORT_OFFSET || 0);
assert.ok(Number.isInteger(offset) && offset >= 0 && offset <= 1000);
const pool = new Pool({host:'127.0.0.1',port:54472+offset,database:'zone_erp_prototype',
  user:'fixture',password:'local-fixture-only',max:12,statement_timeout:15000});
const id=randomUUID();
async function once(sql, payload){
  const params=[id,{requestId:randomUUID(),...payload}];
  const results=await Promise.all(Array.from({length:12},()=>pool.query(sql,params)));
  const answer=results[0].rows[0].result;
  assert.ok(!answer.error,JSON.stringify(answer));
  for(const r of results) assert.deepEqual(r.rows[0].result,answer);
  return params;
}
async function check(){
  const query=async(sql,args=[id])=>(await pool.query(sql,args)).rows[0];
  assert.deepEqual(await query('SELECT current_database() db,current_user actor',[]),{db:'zone_erp_prototype',actor:'fixture'});
  await query(`INSERT INTO "User"(id,username,password,role,"updatedAt") VALUES($1,$1,'fixture','ROOT',now())`);
  await query(`INSERT INTO "Customer"(id,name,balance,"updatedAt") VALUES($1,$1,2000,now())`);
  await query('INSERT INTO "Category"(id,name) VALUES($1,$1)');
  await query('INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice") VALUES($1,$1,$1,$1,40,100)');
  await query(`INSERT INTO "Location"(id,name,type) VALUES($1,$1,'WAREHOUSE')`);
  await query('INSERT INTO "Inventory"(id,"productId","locationId",quantity) VALUES($1,$1,$1,10)');
  const balance=async()=> (await query('SELECT balance::float FROM "Customer" WHERE id=$1')).balance;
  await once("SELECT public.zone_operations($1,'customer',$1,$2) result",{expected:2000,value:200,origin:'web',note:'agreement'});
  assert.equal(await balance(),200);
  const payment='SELECT public.post_customer_payment($1,$2) result';
  const [,payload]=await once(payment,{customerId:id,previousBalance:200,amount:120,method:'CASH'});
  assert.equal(await balance(),80);
  assert.equal((await query(payment,[id,{...payload,amount:121}])).result.error,'request_conflict');
  await once('SELECT public.create_sale_order($1,$2) result',{customerId:id,method:'CREDIT',amountPaid:0,items:[{productId:id,quantity:2,unitPrice:250}]});
  assert.equal(await balance(),580);
  assert.equal((await query('SELECT quantity FROM "Inventory" WHERE id=$1')).quantity,8);
  assert.equal((await query('SELECT count(*)::int n FROM "Invoice" WHERE "customerId"=$1')).n,1);
  const {ledger}=await query("SELECT public.zone_operations($1,'customer',$1,'{}') ledger");
  assert.equal(ledger.rows.length,3);
  // Distinct concurrent sales must serialize on the buyer even if the server
  // clock hasn't advanced since the last payment.
  await query(`UPDATE "AuditLog" SET timestamp='2099-01-01'
    WHERE action='CUSTOMER_PAYMENT' AND public.read_order_audit_metadata(reason)->>'customerId'=$1`);
  const sales = await Promise.all(Array.from({length:8}, () =>
    query('SELECT public.create_sale_order($1,$2) result', [id, {
      requestId:randomUUID(),customerId:id,method:'CREDIT',amountPaid:0,
      items:[{productId:id,quantity:1,unitPrice:10}]
    }])));
  for (const {result} of sales) assert.ok(result.id,JSON.stringify(result));
  const stamps = await query(`SELECT array_agg((extract(epoch FROM (date-timestamp '2099-01-01'))*1000)::int
    ORDER BY date) offsets FROM "Invoice" WHERE "customerId"=$1 AND date>=timestamp '2099-01-01'`);
  assert.deepEqual(stamps.offsets,[1,2,3,4,5,6,7,8]);
  assert.equal(await balance(),660);
  console.log('Eight concurrent checkouts followed the payment in millisecond order.');
  console.log('12 copies each, 3 entries, 1 invoice, stock 8, balance 580. Changed request rejected.');
}
check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end());
