'use client';

import { useLocale } from 'next-intl';
import { useState, useSyncExternalStore } from 'react';
import { Truck } from 'lucide-react';
import {
  getSupplierReceiptHistory,
  getSuppliersOverview,
  type SupplierOverviewItem,
} from '@/app/actions/suppliers';
import { SupplierPayablesLink } from '@/components/suppliers/SupplierPaymentActions';
import { RecordSupplyModal } from '@/components/suppliers/SupplierModals';
import { useSupplierResource } from '@/components/suppliers/useSupplierResource';
import { EditReceiptButton, OrderEditing } from '@/components/orders/OrderEditing';
import { Link } from '@/i18n/routing';

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export default function SupplierReceiptsPage() {
  const isReady = useSyncExternalStore(subscribe, clientReady, serverReady);
  const locale = useLocale();
  const isAr = locale === 'ar';
  const { data: receipts, loadError, refresh } = useSupplierResource(getSupplierReceiptHistory);
  const [receiptSuppliers, setReceiptSuppliers] = useState<SupplierOverviewItem[] | null>(null);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [openingReceipt, setOpeningReceipt] = useState(false);
  const [openError, setOpenError] = useState(false);
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP' });
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });

  async function openReceipt() {
    setOpenError(false);
    setOpeningReceipt(true);
    try {
      const overview = await getSuppliersOverview();
      setReceiptSuppliers(overview.suppliers);
    } catch {
      setOpenError(true);
    } finally {
      setOpeningReceipt(false);
    }
  }

  function handleSetReceiptSuppliers() {
    return setReceiptSuppliers(null);
  }
  function handleRecordSupplyModalSuccess() {
    setReceiptSuppliers(null);
    refresh();
  }
  function handleSetEditingOrderId() {
    return setEditingOrderId(null);
  }
  return (
    <div className="workspace-content mx-auto max-w-3xl space-y-4" dir={isAr ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold sm:text-2xl">{isAr ? 'توريدات الموردين' : 'Supplier receipts'}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!isReady || openingReceipt}
            onClick={openReceipt}
            className="min-h-11 rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {isAr ? 'استلام بضاعة' : 'Receive goods'}
          </button>
          <SupplierPayablesLink isAr={isAr} />
          <Link
            href="/suppliers"
            className="inline-flex min-h-11 items-center gap-2 px-2 text-sm font-bold text-primary hover:underline"
          >
            <Truck aria-hidden="true" size={16} /> {isAr ? 'الموردون' : 'Suppliers'}
          </Link>
        </div>
      </header>
      {openError && (
        <p role="alert">{isAr ? 'تعذر تحميل الموردين. حاول مرة أخرى.' : 'Could not load suppliers. Try again.'}</p>
      )}
      {receiptSuppliers && (
        <RecordSupplyModal
          isOpen
          isAr={isAr}
          locale={locale}
          currency={isAr ? 'ج.م' : 'EGP'}
          suppliers={receiptSuppliers}
          onClose={handleSetReceiptSuppliers}
          onSuccess={handleRecordSupplyModalSuccess}
        />
      )}
      <OrderEditing
        kind="supplier"
        orderId={editingOrderId}
        onClose={handleSetEditingOrderId}
        onChanged={refresh}
      />
      {loadError && (
        <p role="alert" className="rounded-xl border border-border bg-card p-4 text-sm">
          {isAr ? 'تعذر تحميل التوريدات.' : 'Could not load supplier receipts.'}{' '}
          <button type="button" onClick={refresh} className="font-bold text-primary underline">
            {isAr ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </p>
      )}
      {!receipts && !loadError && <p role="status">{isAr ? 'جاري التحميل…' : 'Loading…'}</p>}
      {receipts?.length === 0 && (
        <p className="rounded-xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
          {isAr ? 'لا توجد توريدات مسجلة.' : 'No supplier receipts yet.'}
        </p>
      )}
      {Boolean(receipts?.length) && (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {receipts?.map((receipt) => {
            function handleSetEditingOrderId2() {
              return setEditingOrderId(receipt.id);
            }
            return (
              <li key={receipt.id} className="flex flex-wrap items-center gap-1 pe-3">
                <Link
                  href={`/suppliers/${encodeURIComponent(receipt.supplierId)}`}
                  className="flex min-w-[14rem] flex-1 flex-wrap items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm hover:bg-secondary/60"
                >
                  <span className="min-w-0">
                    <span className="block break-words font-bold">{receipt.supplierName}</span>
                    <span className="block text-xs text-muted-foreground">
                      {!receipt.eventDate && (isAr ? 'تاريخ التسجيل: ' : 'Recorded: ')}
                      {dates.format(new Date(receipt.eventDate || receipt.recordedAt))}
                    </span>
                    {receipt.itemsSummary && (
                      <span className="mt-1 block break-words text-xs text-muted-foreground">
                        {receipt.itemsSummary}
                      </span>
                    )}
                  </span>
                  <span className="text-end tabular-nums">
                    <strong className="block">{money.format(receipt.totalAmount)}</strong>
                    <span className="text-xs text-muted-foreground">
                      {isAr ? 'مدفوع عند الاستلام' : 'Paid at receipt'} {money.format(receipt.amountPaid)}
                    </span>
                  </span>
                </Link>
                <div className="ms-4 pb-2 sm:ms-0 sm:pb-0">
                  <EditReceiptButton onClick={handleSetEditingOrderId2} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
