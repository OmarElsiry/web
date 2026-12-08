import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSupplyNumbers,
  validateSupplierSupply,
  validateSupplierPayment,
  serializeSupplierLedgerMetadata,
  extractSupplierLedgerFromAuditLogs,
  computeSupplierSummaryFromEntries,
} from '../../src/lib/supplier-ledger';

test('user scenario: receive goods for 1000 paying 500 -> owe 500, then pay 100 later -> owe 400', () => {
  // Step 1: Supplier delivers goods worth 1000, user pays 500 now
  const supply = validateSupplierSupply({
    currentBalance: 0,
    totalAmount: 1000,
    settlementMode: 'PARTIAL',
    partialPaid: 500,
    method: 'CASH',
    supplyDate: '2026-12-07',
    itemsSummary: 'بن برازيلي 10 كجم',
  });

  assert.equal(supply.valid, true);
  if (!supply.valid) return;
  assert.equal(supply.totalAmount, 1000);
  assert.equal(supply.amountPaid, 500);
  assert.equal(supply.unpaidAmount, 500);
  assert.equal(supply.newBalance, 500);

  // Step 2: Another day, user pays 100 toward the 500 balance -> 400 remaining
  const payment = validateSupplierPayment({
    currentBalance: supply.newBalance,
    amount: 100,
    method: 'INSTAPAY',
    paymentDate: '', // optional date omitted
    notes: 'دفعة تحت الحساب',
  });

  assert.equal(payment.valid, true);
  if (!payment.valid) return;
  assert.equal(payment.previousBalance, 500);
  assert.equal(payment.amountPaid, 100);
  assert.equal(payment.remainingBalance, 400);
  assert.equal(payment.isFullSettlement, false);
  assert.equal(payment.paymentDate, null);
});

test('calculateSupplyNumbers supports FULL, PARTIAL, and UNPAID modes with optional dates', () => {
  const full = calculateSupplyNumbers({
    currentBalance: 300,
    totalAmount: 1200,
    settlementMode: 'FULL',
  });
  assert.equal(full.amountPaid, 1200);
  assert.equal(full.unpaidAmount, 0);
  assert.equal(full.newBalance, 300);

  const unpaid = calculateSupplyNumbers({
    currentBalance: 300,
    totalAmount: 700,
    settlementMode: 'UNPAID',
  });
  assert.equal(unpaid.amountPaid, 0);
  assert.equal(unpaid.unpaidAmount, 700);
  assert.equal(unpaid.newBalance, 1000);
});

test('validateSupplierSupply and validateSupplierPayment reject invalid or over-paid amounts', () => {
  const zeroSupply = validateSupplierSupply({
    currentBalance: 0,
    totalAmount: 0,
    settlementMode: 'FULL',
  });
  assert.equal(zeroSupply.valid, false);

  const overPaidSupply = validateSupplierSupply({
    currentBalance: 0,
    totalAmount: 500,
    settlementMode: 'PARTIAL',
    partialPaid: 600,
  });
  assert.equal(overPaidSupply.valid, false);

  const overPaidDebt = validateSupplierPayment({
    currentBalance: 400,
    amount: 450,
  });
  assert.equal(overPaidDebt.valid, false);

  const fullCheckPayment = validateSupplierPayment({
    currentBalance: 400,
    amount: 0,
    payFullBalance: true,
  });
  assert.equal(fullCheckPayment.valid, true);
  if (fullCheckPayment.valid) {
    assert.equal(fullCheckPayment.amountPaid, 400);
    assert.equal(fullCheckPayment.remainingBalance, 0);
    assert.equal(fullCheckPayment.isFullSettlement, true);
  }
});

test('extractSupplierLedgerFromAuditLogs and computeSupplierSummaryFromEntries aggregate supplier history', () => {
  const logs = [
    {
      id: 'log-2',
      timestamp: '2026-12-07T14:00:00.000Z',
      user: { name: 'عمر السيري' },
      reason: serializeSupplierLedgerMetadata({
        kind: 'SUPPLIER_PAYMENT',
        entryId: 'pay-1',
        supplierId: 'sup-1',
        supplierName: 'مورد البن الذهبي',
        amountPaid: 100,
        previousBalance: 500,
        remainingBalance: 400,
        method: 'INSTAPAY',
        paymentDate: null,
        notes: 'دفعة جزئية',
      }),
    },
    {
      id: 'log-1',
      timestamp: '2026-12-07T10:00:00.000Z',
      user: { name: 'عمر السيري' },
      reason: serializeSupplierLedgerMetadata({
        kind: 'SUPPLIER_SUPPLY',
        entryId: 'sup-entry-1',
        supplierId: 'sup-1',
        supplierName: 'مورد البن الذهبي',
        totalAmount: 1000,
        amountPaid: 500,
        unpaidAmount: 500,
        previousBalance: 0,
        newBalance: 500,
        settlementMode: 'PARTIAL',
        method: 'CASH',
        supplyDate: '2026-12-07T00:00:00.000Z',
        itemsSummary: 'بن كولومبي',
        notes: '',
        transactionId: null,
      }),
    },
  ];

  const entries = extractSupplierLedgerFromAuditLogs(logs, 'sup-1');
  assert.equal(entries.length, 2);

  const summary = computeSupplierSummaryFromEntries(entries, 400);
  assert.equal(summary.totalBilled, 1000);
  assert.equal(summary.totalPaid, 600);
  assert.equal(summary.currentBalance, 400);
  assert.equal(summary.suppliesCount, 1);
  assert.equal(summary.paymentsCount, 1);
});

test('a partial receipt requires a positive amount smaller than its total', () => {
  for (const partialPaid of [undefined, 0, 100, 101, Infinity, NaN]) {
    assert.equal(validateSupplierSupply({
      currentBalance: 0, totalAmount: 100, settlementMode: 'PARTIAL', partialPaid,
    }).valid, false);
  }

  const unpaid = validateSupplierSupply({
    currentBalance: 400, totalAmount: 100, settlementMode: 'UNPAID',
  });
  assert.equal(unpaid.valid && unpaid.newBalance, 500);
});

test('supplier dates can be blank and reject impossible calendar dates', () => {
  const blank = validateSupplierSupply({
    currentBalance: 0, totalAmount: 100, settlementMode: 'FULL', supplyDate: '',
  });
  assert.equal(blank.valid && blank.supplyDate, null);
  assert.equal(validateSupplierSupply({
    currentBalance: 0, totalAmount: 100, settlementMode: 'FULL', supplyDate: '2026-02-30',
  }).valid, false);
  assert.equal(validateSupplierPayment({
    currentBalance: 100, amount: 10, paymentDate: 'invalid date',
  }).valid, false);
});
