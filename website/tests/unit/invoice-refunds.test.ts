import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRefundableQuantities, getQuotedRefundAmount } from '../../src/lib/invoice-refunds';
import { LruCache } from '../../src/lib/cache';

test('returns are applied once to the sold line even when the SKU repeats', () => {
  const remaining = calculateRefundableQuantities([
    { id: 'b', productId: 'sku', quantity: 3 },
    { id: 'a', productId: 'sku', quantity: 2 },
  ], [
    { invoiceItemId: 'b', productId: 'sku', quantity: 1 },
    { invoiceItemId: null, productId: 'sku', quantity: 2 },
  ]);
  assert.equal(remaining.get('a'), 0);
  assert.equal(remaining.get('b'), 2);
});

test('partial returns add up to the discounted invoice line', () => {
  assert.deepEqual([0, 1, 2].map(n => getQuotedRefundAmount(100 / 3, 1, n)), [33.33, 33.34, 33.33]);
});

test('live debt reads ignore cached balances from before a refund', async () => {
  const cache = new LruCache<number>({ maxEntries: 10 });
  cache.set('buyer', 1000);
  const current = await cache.getOrSet('buyer', async () => 0, { ttlMs: 0 });
  assert.equal(current.value, 0);
});
