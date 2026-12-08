'use client';

import { useLocale } from 'next-intl';
import { Truck } from 'lucide-react';
import { getSupplierReceiptHistory } from '@/app/actions/suppliers';
import { SupplierPayablesLink } from '@/components/suppliers/SupplierPaymentActions';
import { useSupplierResource } from '@/components/suppliers/useSupplierResource';
import { Link } from '@/i18n/routing';

export default function SupplierReceiptsPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const { data: receipts, loadError, refresh } = useSupplierResource(getSupplierReceiptHistory);
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP' });
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });

  return (
    <div className="mx-auto max-w-3xl space-y-4" dir={isAr ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold sm:text-2xl">{isAr ? 'توريدات الموردين' : 'Supplier receipts'}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <SupplierPayablesLink isAr={isAr} />
          <Link href="/suppliers" className="inline-flex min-h-11 items-center gap-2 px-2 text-sm font-bold text-primary hover:underline">
            <Truck aria-hidden="true" size={16} /> {isAr ? 'الموردون' : 'Suppliers'}
          </Link>
        </div>
      </header>
      {loadError && (
        <p role="alert" className="rounded-xl border border-border bg-card p-4 text-sm">
          {isAr ? 'تعذر تحميل التوريدات.' : 'Could not load supplier receipts.'}{' '}
          <button type="button" onClick={refresh} className="font-bold text-primary underline">{isAr ? 'إعادة المحاولة' : 'Retry'}</button>
        </p>
      )}
      {!receipts && !loadError && <p role="status">{isAr ? 'جاري التحميل…' : 'Loading…'}</p>}
      {receipts?.length === 0 && <p className="rounded-xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">{isAr ? 'لا توجد توريدات مسجلة.' : 'No supplier receipts yet.'}</p>}
      {Boolean(receipts?.length) && (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {receipts?.map((receipt) => (
            <li key={receipt.id}>
              <Link href={`/suppliers/${encodeURIComponent(receipt.supplierId)}`} className="flex flex-wrap items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm hover:bg-secondary/60">
                <span className="min-w-0">
                  <span className="block break-words font-bold">{receipt.supplierName}</span>
                  <span className="block text-xs text-muted-foreground">
                    {!receipt.eventDate && (isAr ? 'تاريخ التسجيل: ' : 'Recorded: ')}
                    {dates.format(new Date(receipt.eventDate || receipt.recordedAt))}
                  </span>
                  {receipt.itemsSummary && <span className="mt-1 block break-words text-xs text-muted-foreground">{receipt.itemsSummary}</span>}
                </span>
                <span className="text-end tabular-nums">
                  <strong className="block">{money.format(receipt.totalAmount)}</strong>
                  <span className="text-xs text-muted-foreground">{isAr ? 'مدفوع عند الاستلام' : 'Paid at receipt'} {money.format(receipt.amountPaid)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
