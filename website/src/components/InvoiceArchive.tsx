'use client';

import { useRef, useState } from 'react';
import { FileArchive } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { downloadFile } from '@/lib/download';
import { cairoReportDate } from '@/lib/cairo-report-date';
import { invoiceArchive, maxInvoices } from '@/lib/invoice-archive';
import { archiveInvoiceIds } from '@/app/actions/invoice-archive';

export function InvoiceArchive({ ar, start, end }: { ar: boolean; start: string; end: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const today = cairoReportDate(new Date());
  function show() { setOpen(true); setMessage(''); }
  function close() {
    request.current?.abort();
    setBusy(false);
    setOpen(false);
  }
  const dateLabels = ar ? ['من', 'إلى'] : ['From', 'To'];
  const cancel = ar ? 'إلغاء' : 'Cancel';
  const dismiss = ar ? 'إغلاق' : 'Close';
  const oversized = ar ? 'الملف كبير. اختر فترة أقصر.' : 'Archive too large. Choose a shorter period.';
  const incomplete = ar ? 'تعذّر تجهيز جميع الفواتير. حاول مرة أخرى.' : 'Could not prepare all PDFs. Try again.';
  const invalid = ar ? 'راجع ترتيب التاريخين.' : 'Check the date order.';
  const finding = ar ? 'جارٍ حصر الفواتير…' : 'Finding invoices…';
  const empty = ar ? 'لا توجد فواتير خلال الفترة.' : 'No invoices in this period.';
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const from = String(data.get('from'));
    const to = String(data.get('to'));
    if (from > to) return setMessage(invalid);
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setBusy(true);
    setMessage(finding);
    try {
      const ids = await archiveInvoiceIds(from, to);
      if (signal.aborted) return;
      if (!ids.length) return setMessage(empty);
      if (ids.length > maxInvoices) throw new RangeError();
      const blob = await invoiceArchive(ids, signal, n => setMessage(`${n} / ${ids.length}`));
      if (signal.aborted) return;
      downloadFile(blob, `invoices-${from}-${to}.zip`);
      setMessage(ar ? `بدأ تنزيل ${ids.length} فاتورة.` : `Downloading ${ids.length} invoices.`);
    } catch (error) {
      if (!signal.aborted) setMessage(error instanceof RangeError ? oversized : incomplete);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      <button type="button" onClick={show} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-bold hover:bg-secondary">
        <FileArchive size={16} /> {ar ? 'تحميل ZIP' : 'Download ZIP'}
      </button>
      {open && (
        <Modal onDismiss={close} className="fixed inset-0 flex items-center justify-center bg-black/60">
          <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-card p-5 text-foreground">
            <h2 className="font-bold">{ar ? 'تحميل فواتير PDF' : 'Download PDF invoices'}</h2>
            <p className="text-sm text-muted-foreground">{ar ? 'كل فواتير الفترة بتوقيت القاهرة، بدون فلتر البحث. بحد أقصى ٥٠٠ فاتورة.' : 'All invoices in this Cairo date range, regardless of search. Up to 500 invoices.'}</p>
            {['from', 'to'].map((name, i) => (
              <label key={name} className="block text-sm">
                {dateLabels[i]}
                <input name={name} type="date" required disabled={busy} defaultValue={i ? end || today : start || end || today}
                  className="mt-1 block w-full rounded-xl border border-border bg-background p-2" />
              </label>
            ))}
            <p role="status" className="text-sm">{message}</p>
            <div className="flex gap-3 text-sm font-bold">
              <button disabled={busy} className="rounded-xl bg-primary px-4 py-3 text-primary-foreground disabled:opacity-50">{ar ? 'تنزيل' : 'Download'}</button>
              <button type="button" onClick={close}>{busy ? cancel : dismiss}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
