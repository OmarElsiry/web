import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMobileCartTotals,
  validateRefundDraft,
  buildMobileNavModel,
  buildWebsiteMobileTabs,
  isAndroidUserAgent,
  formatEgp,
  formatShortDate,
  formatDateOnly,
  sliceVisibleItems,
} from '../../src/lib/mobile-erp';
import { DEFAULT_PERMISSIONS } from '../../src/lib/permissions';

test('calculateMobileCartTotals computes cash order with percentage discount accurately', () => {
  const result = calculateMobileCartTotals({
    items: [
      { productId: 'p1', name: 'Coffee 1kg', sku: 'CF-1', quantity: 2, unitPrice: 250, maxStock: 10 },
      { productId: 'p2', name: 'Espresso 500g', sku: 'ES-2', quantity: 1, unitPrice: 100, maxStock: 5 },
    ],
    discountType: 'PERCENTAGE',
    discountValue: 10,
    paymentMethod: 'CASH',
    previousBalance: 200,
  });

  assert.equal(result.itemCount, 3);
  assert.equal(result.subtotal, 600);
  assert.equal(result.discountAmount, 60);
  assert.equal(result.netTotal, 540);
  assert.equal(result.amountPaid, 540);
  assert.equal(result.currentBalance, 200);
  assert.equal(result.effectiveUnitPrices['p1'], 225);
  assert.equal(result.effectiveUnitPrices['p2'], 90);
});

test('calculateMobileCartTotals handles CREDIT order and partial payment balance math', () => {
  const creditFull = calculateMobileCartTotals({
    items: [{ productId: 'p1', name: 'Beans', sku: 'B1', quantity: 4, unitPrice: 100, maxStock: 20 }],
    paymentMethod: 'CREDIT',
    previousBalance: 150,
  });
  assert.equal(creditFull.amountPaid, 0);
  assert.equal(creditFull.currentBalance, 550);

  const partial = calculateMobileCartTotals({
    items: [{ productId: 'p1', name: 'Beans', sku: 'B1', quantity: 4, unitPrice: 100, maxStock: 20 }],
    discountType: 'FIXED',
    discountValue: 50,
    paymentMethod: 'INSTAPAY',
    previousBalance: 100,
    customAmountPaid: 200,
  });
  assert.equal(partial.netTotal, 350);
  assert.equal(partial.amountPaid, 200);
  assert.equal(partial.currentBalance, 250);
});

test('validateRefundDraft enforces refundable quantity bounds and splits NEW vs DEFECTIVE', () => {
  const empty = validateRefundDraft([
    { productId: 'p1', productName: 'Beans', maxQuantity: 3, quantity: 0, unitPrice: 100, condition: 'NEW' },
  ]);
  assert.equal(empty.valid, false);
  assert.equal(empty.error, 'SELECT_AT_LEAST_ONE');

  const over = validateRefundDraft([
    { productId: 'p1', productName: 'Beans', maxQuantity: 2, quantity: 3, unitPrice: 100, condition: 'NEW' },
  ]);
  assert.equal(over.valid, false);
  assert.equal(over.error, 'EXCEEDS_REFUNDABLE_QTY');

  const valid = validateRefundDraft([
    { productId: 'p1', productName: 'Beans', maxQuantity: 3, quantity: 2, unitPrice: 150, condition: 'NEW' },
    { productId: 'p2', productName: 'Pods', maxQuantity: 5, quantity: 1, unitPrice: 80, condition: 'DEFECTIVE' },
  ]);
  assert.equal(valid.valid, true);
  assert.equal(valid.totalAmount, 380);
  assert.equal(valid.restockCount, 2);
  assert.equal(valid.defectiveCount, 1);
  assert.equal(valid.selectedItems.length, 2);
});

test('buildMobileNavModel filters bottom tabs and More hub by RBAC role', () => {
  const rootNav = buildMobileNavModel(DEFAULT_PERMISSIONS.ROOT, 'ROOT');
  assert.equal(rootNav.bottomTabs.length, 5);
  assert.deepEqual(
    rootNav.moreModules.filter(({ group }) => group === 'procurement').map(({ href }) => href),
    ['/m/suppliers/incoming', '/m/suppliers', '/m/suppliers/debts'],
  );
  assert.equal(rootNav.inventoryTabs.stocktake, true);

  const salesNav = buildMobileNavModel(DEFAULT_PERMISSIONS.SALESPERSON, 'SALESPERSON');
  assert.deepEqual(
    salesNav.bottomTabs.map((t) => t.id),
    ['home', 'sales', 'invoices', 'more'],
  );
  assert.deepEqual(
    salesNav.moreModules.map((m) => m.id),
    ['customers', 'analytics'],
  );

  const readOnlyNav = buildMobileNavModel(DEFAULT_PERMISSIONS.READ_ONLY, 'READ_ONLY');
  assert.deepEqual(
    readOnlyNav.bottomTabs.map((t) => t.id),
    ['home', 'invoices', 'more'],
  );
});

test('buildWebsiteMobileTabs returns up to 4 permitted tabs plus menu trigger', () => {
  const fullTabs = buildWebsiteMobileTabs([
    '/dashboard',
    '/sales',
    '/invoices',
    '/products',
    '/customers',
  ]);
  assert.deepEqual(
    fullTabs.map((t) => t.id),
    ['dashboard', 'sales', 'invoices', 'products', 'menu'],
  );

  const sellerTabs = buildWebsiteMobileTabs(['/dashboard', '/sales', '/invoices', '/customers']);
  assert.deepEqual(
    sellerTabs.map((t) => t.id),
    ['dashboard', 'sales', 'invoices', 'customers', 'menu'],
  );

  const loadingFallback = buildWebsiteMobileTabs([]);
  assert.equal(loadingFallback.length, 5);
  assert.equal(loadingFallback[loadingFallback.length - 1].id, 'menu');
});

test('isAndroidUserAgent, cached date formatters, and sliceVisibleItems work reliably', () => {
  assert.equal(isAndroidUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36'), true);
  assert.equal(isAndroidUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), false);
  assert.match(formatEgp(1250.5, 'en'), /EGP/);
  assert.match(formatEgp(1250.5, 'ar'), /ج\.م/);
  assert.notEqual(formatShortDate('2026-05-01T10:30:00Z', 'en'), '—');
  assert.equal(formatShortDate('invalid-date', 'ar'), '—');
  assert.notEqual(formatDateOnly('2026-05-01T10:30:00Z', 'ar'), '—');

  const sliced = sliceVisibleItems([1, 2, 3, 4, 5], 3);
  assert.deepEqual(sliced.items, [1, 2, 3]);
  assert.equal(sliced.hasMore, true);
  assert.equal(sliced.remainingCount, 2);

  const full = sliceVisibleItems([1, 2], 5);
  assert.deepEqual(full.items, [1, 2]);
  assert.equal(full.hasMore, false);
  assert.equal(full.remainingCount, 0);
});

test('allocated discount preserves the invoice total after SQL rounds each line', () => {
  const item = { productId: 'p', name: 'Item', sku: 'P', quantity: 3, unitPrice: 1000, maxStock: 10 };
  const cases = [
    { items: [item], discount: 1, total: 2999 },
    { items: [{ ...item, quantity: 6 }], discount: 1, total: 5999 },
    { items: [item, { ...item, productId: 'q', quantity: 7, unitPrice: 0.11 }], discount: 1.23, total: 2999.54 },
  ];

  for (const { items, discount, total } of cases) {
    const result = calculateMobileCartTotals({ items, discountType: 'FIXED', discountValue: discount, paymentMethod: 'CASH' });
    const postedCents = items.reduce((sum, line) => (
      sum + Math.round(result.effectiveUnitPrices[line.productId] * line.quantity * 100)
    ), 0);
    assert.equal(result.netTotal, total);
    assert.equal(result.amountPaid, total);
    assert.equal(postedCents, Math.round(total * 100));
    assert.equal(result.currentBalance, 0);
  }
});
