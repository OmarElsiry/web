import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateWeeklyNetSales,
  toLocalDateKey,
  toNumericAmount,
} from '../../src/lib/dashboard-metrics';
import { getDefaultPermissions, DEFAULT_PERMISSIONS } from '../../src/lib/permissions';
import { tafqeet } from '../../src/lib/tafqeet';

test('toNumericAmount safely parses numbers, strings, Prisma-like decimals, and invalid values', () => {
  assert.equal(toNumericAmount(125.5), 125.5);
  assert.equal(toNumericAmount('99.95'), 99.95);
  assert.equal(toNumericAmount({ toNumber: () => 42.25 }), 42.25);
  assert.equal(toNumericAmount('not-a-number'), 0);
  assert.equal(toNumericAmount(Number.NaN), 0);
});

test('aggregateWeeklyNetSales computes 7-day net sales (invoices minus refunds) in O(N)', () => {
  const ref = new Date(2026, 4, 15, 14, 0, 0); // May 15, 2026
  const todayKey = toLocalDateKey(ref);
  const yesterday = new Date(2026, 4, 14, 10, 0, 0);
  const yesterdayKey = toLocalDateKey(yesterday);

  const points = aggregateWeeklyNetSales(
    [
      { date: ref, totalAmount: 500 },
      { date: ref, totalAmount: '250.5' },
      { date: yesterday, totalAmount: 1000 },
    ],
    [
      { date: ref, totalAmount: 100.25 },
      { date: yesterday, totalAmount: 200 },
    ],
    ref,
  );

  assert.equal(points.length, 7);
  const todayPoint = points.find((p) => p.dateKey === todayKey);
  const yesterdayPoint = points.find((p) => p.dateKey === yesterdayKey);

  assert.ok(todayPoint);
  assert.ok(yesterdayPoint);
  assert.equal(todayPoint.amount, 650.25);
  assert.equal(yesterdayPoint.amount, 800);
});

test('getDefaultPermissions enforces least privilege per role', () => {
  assert.deepEqual(getDefaultPermissions('ROOT'), DEFAULT_PERMISSIONS.ROOT);
  assert.equal(getDefaultPermissions('READ_ONLY').includes('users'), false);
  assert.equal(getDefaultPermissions('SALESPERSON').includes('sales'), true);
  assert.equal(getDefaultPermissions('SALESPERSON').includes('profits'), false);
  assert.deepEqual(getDefaultPermissions('UNKNOWN_ROLE'), []);
});

test('tafqeet formats Arabic currency strings accurately', () => {
  assert.equal(tafqeet(0), 'صفر');
  assert.equal(tafqeet(0.5), 'فقط 50 قرشاً لا غير');
  assert.ok(tafqeet(1250).includes('جنيهاً مصرياً'));
  assert.ok(tafqeet(1250.75).includes('75 قرشاً'));
});
