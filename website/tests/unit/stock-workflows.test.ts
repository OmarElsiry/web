import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSearch, phoneSearchKey, matchesPhone } from '../../src/lib/customer-search';
import { validPriceChange } from '../../src/lib/bulk-pricing';
import { DEFAULT_LOW_STOCK_THRESHOLD, isLowStock, validThreshold } from '../../src/lib/stock-alerts';

test('Egyptian phones match both ways across local, international and Arabic digit formats', () => {
  const formats = ['01012345678', '+20 10 1234 5678', '٠١٠ ١٢٣٤-٥٦٧٨', '0020 (10) 1234 5678',
    '201012345678', '۱۰۱۲۳۴۵۶۷۸', '\u200f+٢٠ (٠) ١٠ ١٢٣٤ ٥٦٧٨'];
  for (const phone of formats) {
    assert.equal(phoneSearchKey(phone), '01012345678');
    for (const query of formats) assert.ok(matchesPhone(phone, query), phone + ' vs ' + query);
    assert.ok(matchesPhone(phone, '١٢ ٣٤'));
    assert.ok(!matchesPhone(phone, '01012345679'));
    assert.ok(!matchesPhone(phone, 'client 10'));
    assert.ok(!matchesPhone(phone, '+ - ()'));
  }
  assert.equal(matchesPhone(null, '٠١٠'), false);
  assert.equal(normalizeSearch('  AZ    ١٢۳ '), 'az 123');
});

test('stock alerts include the threshold and omit archived products', () => {
  const item = { totalStock: 10, lowStockThreshold: DEFAULT_LOW_STOCK_THRESHOLD };
  assert.ok(isLowStock(item));
  assert.ok(!isLowStock({ ...item, archivedAt: new Date() }));
  assert.ok(!isLowStock({ ...item, lowStockThreshold: 9 }));
  assert.ok(isLowStock({ totalStock: 0, lowStockThreshold: 0 }));
  assert.ok(validThreshold(0));
  for (const value of [-1, 1.5, Infinity, NaN, 2147483648]) assert.ok(!validThreshold(value));
});

test('bulk price bounds reject invalid discounts, tiers and empty adjustments', () => {
  for (const value of [-100, -9.5, 0.01, 500]) assert.ok(validPriceChange(value, 'ALL'));
  for (const value of [-101, 0, 501, Infinity, NaN]) assert.ok(!validPriceChange(value, 'BASE'));
  assert.ok(!validPriceChange(10, 'OTHER' as 'ALL'));
});
