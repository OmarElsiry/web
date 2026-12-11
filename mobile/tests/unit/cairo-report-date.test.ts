import assert from 'node:assert/strict';
import test from 'node:test';
import { cairoReportDate, endOfCairoDate, startOfCairoDate } from '../../src/lib/cairo-report-date';

test('a Cairo sales period starts on the preceding UTC evening', () => {
  assert.equal(cairoReportDate('2026-11-30T22:01:00Z'), '2026-12-01');
  assert.equal(startOfCairoDate('2026-12-01').toISOString(), '2026-11-30T22:00:00.000Z');
  assert.equal(endOfCairoDate('2026-12-01').toISOString(), '2026-12-01T22:00:00.000Z');
});

test('the Cairo day that skips local midnight uses the first valid instant', () => {
  const start = startOfCairoDate('2026-04-24');
  const end = endOfCairoDate('2026-04-24');
  assert.equal(cairoReportDate(start), '2026-04-24');
  assert.equal(cairoReportDate(new Date(start.valueOf() - 1)), '2026-04-23');
  assert.equal(end.valueOf() - start.valueOf(), 23 * 60 * 60 * 1000);
});
