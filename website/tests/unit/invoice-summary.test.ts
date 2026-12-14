import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import { cairoTime, invoiceFinancials, invoiceLink, invoiceStatus } from '../../src/lib/invoice-summary';

const sale = {
  totalAmount: 200, amountPaid: 50, previousBalance: 25, currentBalance: 175,
  refundedAmount: 125.25, debtApplied: 100, invoiceDue: 0, liveBalance: 300, asOf: '2026-01-02T23:50:00Z',
};

test('a settled sale may have a partial refund and a separate outstanding account balance', () => {
  assert.deepEqual(invoiceStatus(sale, false), { settlement: 'Settled', returns: 'Partially refunded' });
  const rows = new Map(invoiceFinancials(sale).map(([key, , amount]) => [key, amount]));
  assert.equal(rows.get('Invoice Due at Issue'), 150);
  assert.equal(rows.get('Customer Balance at Issue'), 175);
  assert.equal(rows.get('Invoice Due Now'), 0);
  assert.equal(rows.get('Customer Balance Now'), 300);
  assert.equal(rows.get('Cash to Reimburse'), 25.25);
  assert.equal(rows.get('Net after Returns'), 74.75);
  assert.equal(invoiceStatus({ ...sale, invoiceDue: 0.01 }, false).settlement, 'Partially paid');
  assert.equal(invoiceStatus({ ...sale, invoiceDue: 74.75 }, false).settlement, 'Unpaid');
  assert.equal(invoiceStatus({ ...sale, refundedAmount: 200 }, true).returns, 'مرتجع كامل');
});

test('unknown legacy allocations are not presented as a payment or reimbursement', () => {
  const legacy = { ...sale, debtApplied: null, invoiceDue: null };
  const unknown = invoiceFinancials(legacy).filter(([, , value]) => value == null);
  assert.deepEqual(unknown.map(([key]) => key), ['Debt Reduction', 'Cash to Reimburse', 'Invoice Due Now']);
  assert.equal(invoiceStatus(legacy, false).settlement, 'Needs review');
  assert.ok(!invoiceFinancials({ ...sale, liveBalance: null }).some(([key]) => key === 'Customer Balance Now'));
});

test('a zoneless PostgREST date and a Prisma timestamp use the same Cairo day', () => {
  const stamp = '2026-01-02T23:50:00';
  assert.equal(cairoTime(stamp), cairoTime(new Date(stamp + 'Z')));
  assert.match(cairoTime(stamp), /03\/01\/2026.*01:50/);
});

test('staff QR is a scannable PNG with the invoice route only', async () => {
  const url = invoiceLink('https://staff.example.org/en?token=private', 'inv-3_4', 'ar');
  assert.equal(url, 'https://staff.example.org/ar/invoices/inv-3_4/print');
  assert.throws(() => invoiceLink('https://staff.example.org', '../contact', 'en'));
  assert.throws(() => invoiceLink('javascript:alert(1)', 'inv-3', 'en'));
  const qr = await QRCode.toDataURL(url, { margin: 4, scale: 6 });
  assert.match(qr, /^data:image\/png;base64,iVBOR/);
});
