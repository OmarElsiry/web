import { startOfCairoDate, endOfCairoDate, cairoReportDate } from './cairo-report-date';

export const maxInvoices = 500;

export function archiveDates(from: string, to: string) {
  const valid = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && cairoReportDate(startOfCairoDate(day)) === day;
  if (!valid(from) || !valid(to) || from > to) throw new Error('Invalid dates');
  return { gte: startOfCairoDate(from), lt: endOfCairoDate(to) };
}

export async function invoiceArchive(ids: string[], signal: AbortSignal, progress: (n: number) => void) {
  if (!ids.length || ids.length > maxInvoices || new Set(ids).size !== ids.length) throw new Error('Invalid selection');
  const { zipSync } = await import('fflate');
  const files: Record<string, Uint8Array> = {};
  let size = 0;
  for (const [i, id] of ids.entries()) {
    if (!/^[a-zA-Z0-9_-]{1,150}$/.test(id)) throw new Error('Invalid ID');
    const url = '/api/invoices/' + id + '/pdf';
    const options = { signal, cache: 'no-store', redirect: 'error' } as const;
    let response = await fetch(url, options);
    if (response.status === 429) {
      const seconds = Math.min(65, Number(response.headers.get('Retry-After')) || 61);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, seconds * 1000);
        signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
      });
      response = await fetch(url, options);
    }
    if (!response.ok || !response.headers.get('content-type')?.startsWith('application/pdf')) throw new Error('PDF unavailable');
    const pdf = new Uint8Array(await response.arrayBuffer());
    if (new TextDecoder().decode(pdf.subarray(0, 5)) !== '%PDF-') throw new Error('Invalid PDF');
    size += pdf.length;
    if (size > 128 * 1024 * 1024) throw new RangeError();
    files['invoice-' + id + '.pdf'] = pdf;
    progress(i + 1);
  }
  return new Blob([zipSync(files, { level: 0 }).slice().buffer], { type: 'application/zip' });
}
