import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import { archiveDates, invoiceArchive } from '../../src/lib/invoice-archive';
import { backupQuery, backupTables, writeBackup } from '../../src/lib/business-backup';
import { generateSku } from '../../src/lib/sku';

test('invoice export uses inclusive Cairo days and rejects invalid dates', () => {
  const range = archiveDates('2026-12-01', '2026-12-02');
  assert.equal(range.gte.toISOString(), '2026-11-30T22:00:00.000Z');
  assert.equal(range.lt.toISOString(), '2026-12-02T22:00:00.000Z');
  assert.throws(() => archiveDates('2026-02-30', '2026-03-02'));
  assert.throws(() => archiveDates('2026-12-02', '2026-12-01'));
});

test('ZIP includes every PDF beyond the first 50 and never returns a partial archive', async t => {
  const ids = Array.from({ length: 53 }, (_, i) => String(i));
  const signal = new AbortController().signal;
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) =>
    new Response('%PDF-' + url, { headers: { 'Content-Type': 'application/pdf' } }));
  const result = await invoiceArchive(ids, signal, () => {});
  const files = unzipSync(new Uint8Array(await result.arrayBuffer()));
  assert.equal(Object.keys(files).length, ids.length);
  assert.equal(new TextDecoder().decode(files['invoice-52.pdf']), '%PDF-/api/invoices/52/pdf');
  mock.mock.mockImplementation(async () => new Response('denied', { status: 403 }));
  await assert.rejects(invoiceArchive(ids, signal, () => {}));
  await assert.rejects(invoiceArchive(['../bad'], signal, () => {}));
});

test('backup includes empty tables and exact decimal data, omits password columns and propagates failure', async () => {
  assert.doesNotMatch(backupQuery('User'), /password|\*/i);
  let json = '';
  await writeBackup(async function* (table) {
    if (table === 'Invoice') yield '{"value":123456789123456789.12}';
  }, async chunk => { json += chunk; });
  assert.ok(json.includes('123456789123456789.12'));
  assert.deepEqual(Object.keys(JSON.parse(json).data), backupTables);
  await assert.rejects(writeBackup(async function* () { yield '{}'; throw new Error('lost connection'); }, async () => {}));
});

test('SKU codes are editable-length, distinct and alphanumeric', () => {
  const codes = new Set(Array.from({ length: 1000 }, generateSku));
  assert.equal(codes.size, 1000);
  for (const code of codes) assert.match(code, /^ZN-[0-9A-F]{12}$/);
});
