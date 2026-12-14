import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, parseMoney, type Entry } from '../../src/lib/ledger';

const row=(id:string,label:string,before:number,delta:number,doc=id):Entry=>({
  id,label,before,delta,after:before+delta,doc,actor:'tester',at:'2026-12-14T00:00:00Z',
});
test('customer payment handles cents and settles an older opening balance first',()=>{
  const {payments,remaining}=allocate([row('sale','SALE',25.25,1000),row('paid','CUSTOMER_PAYMENT',1025.25,-100)]);
  assert.deepEqual(payments.get('paid'),[{id:'opening',amount:25.25},{id:'sale',amount:74.75}]);
  assert.equal(remaining.get('sale'),925.25);
});
test('a linked refund leaves older debt in place and never counts as a payment',()=>{
  const {payments,remaining}=allocate([row('a','SALE',0,500),row('b','SALE',500,300),row('r','REFUND',800,-300,'b')]);
  assert.equal(remaining.get('a'),500);
  assert.equal(remaining.get('b'),0);
  assert.equal(payments.size,0);
});
test('Arabic amounts and zero are accepted, ambiguous and out-of-range inputs rejected',()=>{
  assert.equal(parseMoney('١٢٫٢٥'),12.25);
  assert.equal(parseMoney('٠'),0);
  for(const invalid of ['-1','1,000','10.987','2e3','', '1000000000001']) assert.ok(Number.isNaN(parseMoney(invalid)));
});

test('linked credit in excess of open invoice clears oldest remaining debt',()=>{
  const {remaining}=allocate([row('a','SALE',0,500),row('b','SALE',500,300),
    row('pay','CUSTOMER_PAYMENT',800,-600),row('r','REFUND',200,-200,'a')]);
  assert.equal(remaining.get('b'),0);
});
test('supplier return matches receipt reference even when the log ID differs',()=>{
  const {remaining}=allocate([row('a','SUPPLIER_SUPPLY',0,500,'first'),
    row('b','SUPPLIER_SUPPLY',500,300,'second'),row('r','SUPPLIER_RETURN',800,-200,'second')]);
  assert.equal(remaining.get('first'),500);
  assert.equal(remaining.get('second'),100);
});
