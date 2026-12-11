import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStandaloneReportHtml,
  detectLocaleFromHtml,
  extractTablesToCsv,
  extractTitleFromHtml,
  sanitizeCsvValue,
  sanitizeExportFilename,
} from '../../src/lib/report-export';

test('extractTablesToCsv converts HTML report tables into UTF-8 BOM CSV', () => {
  const html = `
    <html dir="rtl">
      <head><title>تقرير الفواتير</title></head>
      <body>
        <table>
          <thead><tr><th>التاريخ</th><th>العميل</th><th>الإجمالي</th></tr></thead>
          <tbody>
            <tr><td>2026-11-28</td><td>فروستي</td><td>EGP 4,500</td></tr>
            <tr><td>2026-11-28</td><td>ann</td><td>EGP 1,740</td></tr>
          </tbody>
        </table>
      </body>
    </html>
  `;

  const csv = extractTablesToCsv(html);
  assert.ok(csv, 'Expected CSV output');
  assert.ok(csv.startsWith('\uFEFF'), 'Expected UTF-8 BOM for Excel Arabic support');
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'التاريخ,العميل,الإجمالي');
  assert.equal(lines[1], '2026-11-28,فروستي,"EGP 4,500"');
  assert.equal(lines[2], '2026-11-28,ann,"EGP 1,740"');
});

test('sanitizeCsvValue neutralizes formula injection and escapes quotes', () => {
  assert.equal(sanitizeCsvValue('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeCsvValue('+12345'), "'+12345");
  assert.equal(sanitizeCsvValue('Cafe "Cairo", Egypt'), '"Cafe ""Cairo"", Egypt"');
});

test('extractTablesToCsv returns null when report has no tables', () => {
  assert.equal(extractTablesToCsv('<div>No tables here</div>'), null);
});

test('sanitizeExportFilename preserves Arabic and English titles with date stamp', () => {
  const fixedDate = new Date('2026-11-30T12:00:00Z');
  assert.equal(
    sanitizeExportFilename('Sales Invoices Report', 'csv', fixedDate),
    'sales-invoices-report-2026-11-30.csv',
  );
  assert.equal(
    sanitizeExportFilename('تقرير الفواتير', 'html', fixedDate),
    'تقرير-الفواتير-2026-11-30.html',
  );
  assert.equal(
    sanitizeExportFilename('!!!', 'html', fixedDate),
    'zone-erp-report-2026-11-30.html',
  );
});

test('extractTitleFromHtml and detectLocaleFromHtml extract metadata accurately', () => {
  const rtlHtml = '<html dir="rtl"><head><title>تقرير المبيعات</title></head><body></body></html>';
  assert.equal(extractTitleFromHtml(rtlHtml), 'تقرير المبيعات');
  assert.equal(detectLocaleFromHtml(rtlHtml), 'ar');

  const ltrHtml = '<html dir="ltr"><body><h1>Invoices Report</h1></body></html>';
  assert.equal(extractTitleFromHtml(ltrHtml), 'Invoices Report');
  assert.equal(detectLocaleFromHtml(ltrHtml), 'en');
});

test('buildStandaloneReportHtml injects print toolbar and print-hide styles', () => {
  const html = '<html dir="ltr"><head><title>Invoices</title></head><body><h1>Report</h1></body></html>';
  const out = buildStandaloneReportHtml(html, { title: 'Invoices', locale: 'en' });
  assert.ok(out.includes('zone-standalone-toolbar'));
  assert.ok(out.includes('@media print'));
  assert.ok(out.includes('Print / Save as PDF'));
});

test('the totals from a report footer stay in the amount column in CSV', () => {
  const html = '<table><thead><tr><th>Date</th><th>Invoice</th><th>Buyer</th><th>Amount</th><th>Payment</th></tr></thead>'
    + '<tfoot><tr><td colspan="3">TOTAL</td><td>EGP 7,915</td><td></td></tr></tfoot></table>';
  const csv = extractTablesToCsv(html);
  assert.ok(csv);
  assert.equal(csv.split('\r\n')[1], 'TOTAL,,,"EGP 7,915",');
});
