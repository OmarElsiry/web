import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPaymentAuditDetails,
  calculatePaymentPreview,
  extractCustomerPaymentsFromAuditLogs,
  normalizePaymentMethod,
  parsePaymentMetadata,
  roundCurrency,
  serializePaymentMetadata,
  validateCustomerPayment,
} from '../../src/lib/customer-payments';

test('validateCustomerPayment handles partial payment accurately (1000 owes, pays 200 -> 800 remaining)', () => {
  const res = validateCustomerPayment({
    currentBalance: 1000,
    amount: 200,
    method: 'CASH',
    notes: 'دفعة أولى',
  });

  assert.equal(res.valid, true);
  if (!res.valid) return;
  assert.equal(res.previousBalance, 1000);
  assert.equal(res.normalizedAmount, 200);
  assert.equal(res.remainingBalance, 800);
  assert.equal(res.isFullSettlement, false);
  assert.equal(res.method, 'CASH');
  assert.equal(res.notes, 'دفعة أولى');
});

test('validateCustomerPayment handles full settlement and decimal precision', () => {
  const full = validateCustomerPayment({
    currentBalance: 1000,
    amount: 1000,
    method: 'INSTAPAY',
  });
  assert.equal(full.valid, true);
  if (full.valid) {
    assert.equal(full.remainingBalance, 0);
    assert.equal(full.isFullSettlement, true);
    assert.equal(full.method, 'INSTAPAY');
  }

  const decimal = validateCustomerPayment({
    currentBalance: 1000,
    amount: 200.15,
    method: 'transfer',
  });
  assert.equal(decimal.valid, true);
  if (decimal.valid) {
    assert.equal(decimal.remainingBalance, 799.85);
    assert.equal(decimal.method, 'TRANSFER');
  }
});

test('validateCustomerPayment rejects zero, negative, NaN, overpayments, and zero-debt customers', () => {
  const zeroAmount = validateCustomerPayment({ currentBalance: 1000, amount: 0 });
  assert.equal(zeroAmount.valid, false);
  if (!zeroAmount.valid) assert.equal(zeroAmount.code, 'INVALID_AMOUNT');

  const negAmount = validateCustomerPayment({ currentBalance: 1000, amount: -50 });
  assert.equal(negAmount.valid, false);
  if (!negAmount.valid) assert.equal(negAmount.code, 'INVALID_AMOUNT');

  const nanAmount = validateCustomerPayment({ currentBalance: 1000, amount: Number.NaN });
  assert.equal(nanAmount.valid, false);
  if (!nanAmount.valid) assert.equal(nanAmount.code, 'INVALID_AMOUNT');

  const overpay = validateCustomerPayment({ currentBalance: 1000, amount: 1200 });
  assert.equal(overpay.valid, false);
  if (!overpay.valid) assert.equal(overpay.code, 'EXCEEDS_BALANCE');

  const noDebt = validateCustomerPayment({ currentBalance: 0, amount: 100 });
  assert.equal(noDebt.valid, false);
  if (!noDebt.valid) assert.equal(noDebt.code, 'NO_DEBT');
});

test('calculatePaymentPreview and currency/method helpers behave deterministically', () => {
  assert.equal(roundCurrency(799.849999999), 799.85);
  assert.equal(roundCurrency(-0), 0);
  assert.equal(normalizePaymentMethod('invalid'), 'CASH');
  assert.equal(normalizePaymentMethod('instapay'), 'INSTAPAY');

  const preview = calculatePaymentPreview(1000, 200);
  assert.deepEqual(preview, {
    previousBalance: 1000,
    amount: 200,
    remainingBalance: 800,
    isFullSettlement: false,
  });

  const fullPreview = calculatePaymentPreview(500, 500);
  assert.equal(fullPreview.remainingBalance, 0);
  assert.equal(fullPreview.isFullSettlement, true);
});

test('payment audit metadata serializes, parses, and filters by customerId safely', () => {
  const meta = {
    kind: 'CUSTOMER_PAYMENT' as const,
    customerId: 'cust-1',
    customerName: 'أحمد محمد',
    amount: 200,
    previousBalance: 1000,
    remainingBalance: 800,
    method: 'CASH' as const,
    notes: 'استلام نقدي',
  };

  const serialized = serializePaymentMetadata(meta);
  const parsed = parsePaymentMetadata(serialized);
  assert.deepEqual(parsed, meta);

  const details = buildPaymentAuditDetails(meta);
  assert.match(details, /تسجيل دفعة/);
  assert.match(details, /1000 → 800/);

  assert.equal(parsePaymentMetadata('not-json'), null);
  assert.equal(parsePaymentMetadata(JSON.stringify({ kind: 'OTHER' })), null);

  const records = extractCustomerPaymentsFromAuditLogs(
    [
      {
        id: 'log-1',
        reason: serialized,
        timestamp: new Date('2026-12-07T10:00:00.000Z'),
        user: { name: 'Omar', username: 'omar@zone.com' },
      },
      {
        id: 'log-2',
        reason: serializePaymentMetadata({ ...meta, customerId: 'cust-2', amount: 150 }),
        timestamp: '2026-12-07T11:00:00.000Z',
        user: { name: 'Admin' },
      },
      {
        id: 'log-3',
        reason: 'malformed text',
        timestamp: '2026-12-07T12:00:00.000Z',
      },
    ],
    'cust-1',
  );

  assert.equal(records.length, 1);
  assert.equal(records[0].id, 'log-1');
  assert.equal(records[0].amount, 200);
  assert.equal(records[0].remainingBalance, 800);
  assert.equal(records[0].recordedBy, 'Omar');
});
