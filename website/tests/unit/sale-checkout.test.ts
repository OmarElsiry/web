import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustmentReason, cashChange, createSaleIntent, readFavorites, type SaleDraft } from '../../src/lib/sale-checkout';
import { salePayment } from '../../src/lib/use-invoice-balance';

const draft: SaleDraft = {
  sellerId: 'seller', method: 'CASH', customerId: 'buyer', amountPaid: 80,
  items: [{ productId: 'item', quantity: 1, unitPrice: 80 }],
  balanceCorrection: { expected: 10, value: 15 }, balanceReason: 'Opening balance correction',
};

test('only one sale can be in flight and retries reuse the original ID and payload', () => {
  const intent = createSaleIntent();
  const request = intent.start(draft);
  assert.ok(request);
  assert.match(request.requestId, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
  assert.equal(intent.start(draft), undefined);
  intent.finish(true);
  const retry = intent.start({ ...draft, sellerId: 'changed-user', amountPaid: 40 });
  assert.deepEqual(retry, request);
  intent.finish(true);
  assert.deepEqual(intent.start(draft), request);
  intent.finish(false);
  assert.notEqual(intent.start(draft)?.requestId, request.requestId);
});

test('tender and change leave invoice payment and balance untouched', () => {
  const sale = salePayment(true, 'CREDIT', 0, 80.01);
  assert.deepEqual(sale, { checkoutMethod: 'CASH', checkoutPaid: 80.01 });
  assert.deepEqual(cashChange(sale.checkoutMethod, sale.checkoutPaid, '100'), { change: 19.99, valid: true });
  assert.equal(sale.checkoutPaid, 80.01);
  assert.equal(cashChange('CASH', 80.01, '80').valid, false);
  for (const invalid of ['-10', '1.003', 'abc', 'Infinity']) {
    assert.equal(cashChange('CASH', 0, invalid).valid, false);
  }
  assert.deepEqual(cashChange('CASH', 80, ''), { change: 0, valid: true });
  assert.deepEqual(cashChange('INSTAPAY', 80, '100'), { change: 0, valid: true });
  assert.equal(salePayment(false, 'CASH', 110, 80).checkoutPaid, 110);
  assert.equal(salePayment(false, 'CREDIT', 20, 80).checkoutPaid, 20);
});

test('correction reasons are localized and free text is trimmed', () => {
  assert.equal(adjustmentReason('correction', '', true), 'تصحيح رصيد سابق');
  assert.equal(adjustmentReason('correction', '', false), 'Opening balance correction');
  assert.equal(adjustmentReason('other', '   ', true), '');
  assert.equal(adjustmentReason('other', '  مراجعة الدفتر  ', true), 'مراجعة الدفتر');
});

test('favorites tolerate absent or damaged browser storage and deduplicate ids', () => {
  assert.deepEqual([...readFavorites(null)], []);
  assert.deepEqual([...readFavorites('{')], []);
  assert.deepEqual([...readFavorites('["a",2,"b","b",null]')], ['a', 'b']);
});
