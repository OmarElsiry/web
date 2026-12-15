'use client';

import { localizedText } from '@/lib/localized-text';
import {
  Truck,
  Phone,
  MapPin,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { EditReceiptButton } from '@/components/orders/OrderEditing';
import { PaymentCorrectionButton } from '@/components/payments/PaymentCorrectionDialog';
import clsx from 'clsx';
import type { SupplierDetailPayload, SupplierOverviewItem } from '@/app/actions/suppliers';
import type { SupplierLedgerEntry } from '@/lib/supplier-ledger';
import { Link } from '@/i18n/routing';
import { getPaymentMethodLabel } from '@/lib/customer-payments';
import { SupplierPaymentButton } from '@/components/suppliers/SupplierPaymentActions';

function formatEntryDate(entry: SupplierLedgerEntry, locale: string): string {
  const raw = entry.eventDate || entry.recordedAt;
  if (!raw) return '—';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(entry.eventDate ? { timeZone: 'UTC' } : {}),
  });
}

function getEntryKindTitle(isSupply: boolean, isAr: boolean): string {
  if (isSupply) {
    return isAr ? 'استلام بضاعة' : 'Goods Received';
  }
  return isAr ? 'سداد دفعة للمورد' : 'Payment to Supplier';
}

function LedgerEntryCard({
  entry,
  isAr,
  locale,
  currency,
}: {
  entry: SupplierLedgerEntry;
  isAr: boolean;
  locale: string;
  currency: string;
}) {
  const isSupply = entry.kind === 'SUPPLIER_SUPPLY';
  const dateLabel = formatEntryDate(entry, locale);
  const dateSource = entry.eventDate ? '' : localizedText(isAr, 'تاريخ التسجيل: ', 'Recorded: ');
  const isReturn = entry.kind === 'SUPPLIER_RETURN';
  const titleLabel = isReturn
    ? localizedText(isAr, 'مرتجع مورد', 'Supplier return')
    : getEntryKindTitle(isSupply, isAr);

  return (
    <div
      data-testid={`supplier-ledger-entry-${entry.kind.toLowerCase()}`}
      className="rounded-xl border border-border bg-background/70 p-3 space-y-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={clsx(
              'h-8 w-8 rounded-lg flex items-center justify-center shrink-0',
              isSupply
                ? 'bg-amber-500/12 text-amber-800 dark:text-amber-400'
                : 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-400',
            )}
          >
            {isSupply ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-black text-foreground">{titleLabel}</span>
              {!isReturn && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-secondary text-muted-foreground">
                  {entry.amountPaid > 0
                    ? getPaymentMethodLabel(entry.method, isAr)
                    : localizedText(isAr, 'آجل', 'Unpaid')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
              <span className="inline-flex items-center gap-1">
                <Calendar size={11} />
                {dateSource}
                {dateLabel}
              </span>
              {entry.itemsSummary && (
                <span className="truncate font-semibold text-foreground/80">• {entry.itemsSummary}</span>
              )}
            </div>
          </div>
        </div>

        <div className="text-end shrink-0">
          {isSupply ? (
            <div className="text-xs font-black text-foreground tabular-nums">
              {entry.totalAmount.toLocaleString(locale)} {currency}
            </div>
          ) : (
            <div className="text-xs font-black text-emerald-800 dark:text-emerald-400 tabular-nums">
              <bdi>
                {(-(isReturn ? entry.totalAmount : entry.amountPaid)).toLocaleString(locale)} {currency}
              </bdi>
            </div>
          )}
          <div className="text-sm font-semibold text-muted-foreground tabular-nums">
            {isAr ? 'الرصيد بعدها:' : 'Balance after:'}{' '}
            <span
              className={clsx(
                'font-black',
                entry.balanceAfter > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-emerald-800 dark:text-emerald-400',
              )}
            >
              {entry.balanceAfter.toLocaleString(locale)} {currency}
            </span>
          </div>
        </div>
      </div>

      {isReturn && (entry.cashRecovery ?? 0) > 0 && (
        <p className="text-xs">
          {isAr ? 'استرداد خارج النظام' : 'Recovery outside the app'} ·{' '}
          {entry.cashRecovery?.toLocaleString(locale)} {currency}
        </p>
      )}
      {isSupply && (
        <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-border/60 text-[11px]">
          <div>
            <span className="text-muted-foreground">{isAr ? 'دُفع وقتها:' : 'Paid:'} </span>
            <span className="font-black text-emerald-800 dark:text-emerald-400 tabular-nums">
              {entry.amountPaid.toLocaleString(locale)}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground">{isAr ? 'الآجل:' : 'Unpaid:'} </span>
            <span className="font-black text-red-700 dark:text-red-400 tabular-nums">
              {entry.unpaidAmount.toLocaleString(locale)}
            </span>
          </div>
        </div>
      )}

      {entry.notes && (
        <p className="text-[11px] text-muted-foreground bg-secondary/30 px-2.5 py-1.5 rounded-lg">{entry.notes}</p>
      )}
    </div>
  );
}

function SupplierDetailSummaryStrip({
  supplier,
  isAr,
  locale,
  currency,
}: {
  supplier: SupplierOverviewItem;
  isAr: boolean;
  locale: string;
  currency: string;
}) {
  return (
    <div className="px-4 py-3 border-b border-border bg-background/50 grid grid-cols-1 sm:grid-cols-3 gap-2 text-start shrink-0">
      <div className="p-3 rounded-xl bg-secondary/30 border border-border/60">
        <div className="text-sm font-semibold text-muted-foreground">
          {isAr ? 'إجمالي البضاعة المستلمة' : 'Total Goods'}
        </div>
        <div data-testid="supplier-detail-total-billed" className="text-lg font-black tabular-nums mt-0.5">
          {supplier.totalBilled.toLocaleString(locale)} {currency}
        </div>
      </div>
      <div className="p-3 rounded-xl bg-emerald-500/8 border border-emerald-500/20">
        <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
          {isAr ? 'إجمالي ما دفعته له' : 'Total Paid'}
        </div>
        <div
          data-testid="supplier-detail-total-paid"
          className="text-lg font-black text-emerald-800 dark:text-emerald-400 tabular-nums mt-0.5"
        >
          {supplier.totalPaid.toLocaleString(locale)} {currency}
        </div>
      </div>
      <div
        className={clsx(
          'p-3 rounded-xl border',
          supplier.balance > 0 ? 'bg-red-500/8 border-red-500/20' : 'bg-emerald-500/8 border-emerald-500/20',
        )}
      >
        <div className="text-sm font-semibold text-foreground">
          {isAr ? 'المتبقي عليّ له الآن' : 'Remaining Owed'}
        </div>
        <div
          data-testid="supplier-detail-current-balance"
          className={clsx(
            'text-lg font-black tabular-nums mt-0.5',
            supplier.balance > 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-800 dark:text-emerald-400',
          )}
        >
          {supplier.balance.toLocaleString(locale)} {currency}
        </div>
      </div>
    </div>
  );
}

function SupplierDetailHeader({ supplier, isAr }: { supplier: SupplierOverviewItem; isAr: boolean }) {
  const hasBalance = supplier.balance > 0;
  const owedBadgeLabel = isAr ? 'له مستحقات' : 'Balance Owed';
  const settledBadgeLabel = isAr ? 'خالص' : 'Settled';
  const statusBadgeText = hasBalance ? owedBadgeLabel : settledBadgeLabel;

  return (
    <div className="px-4 py-3.5 border-b border-border flex items-start justify-between gap-3 bg-secondary/20 shrink-0">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="text-xl sm:text-2xl font-black break-words">{supplier.name}</h1>
          <span
            className={clsx(
              'px-2 py-0.5 rounded-full text-sm font-semibold',
              hasBalance
                ? 'bg-red-500/12 text-red-700 dark:text-red-400'
                : 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-400',
            )}
          >
            {statusBadgeText}
          </span>
        </div>
        {(supplier.phone || supplier.address) && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground mt-1">
            {supplier.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone size={11} />
                {supplier.phone}
              </span>
            )}
            {supplier.address && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={11} />
                {supplier.address}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SupplierDetailActions({
  supplier,
  isAr,
  onOpenSupply,
  onOpenPayment,
}: {
  supplier: SupplierOverviewItem;
  isAr: boolean;
  onOpenSupply: (supplier: SupplierOverviewItem) => void;
  onOpenPayment: (supplier: SupplierOverviewItem) => void;
}) {
  function handleOnOpenPayment() {
    return onOpenPayment(supplier);
  }
  function handleOnOpenSupply() {
    return onOpenSupply(supplier);
  }
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
      {supplier.balance > 0 ? (
        <SupplierPaymentButton isAr={isAr} testId="detail-pay-supplier-btn" onClick={handleOnOpenPayment} />
      ) : (
        <p className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 aria-hidden="true" size={16} className="shrink-0" />
          {isAr ? 'لا توجد مستحقات' : 'No outstanding balance'}
        </p>
      )}
      <button
        type="button"
        data-testid="detail-record-supply-btn"
        onClick={handleOnOpenSupply}
        className={clsx(
          'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 text-base font-semibold transition-colors',
          supplier.balance > 0
            ? 'border-border hover:bg-secondary'
            : 'ms-auto border-transparent bg-primary text-primary-foreground hover:bg-primary/90',
        )}
      >
        <Truck aria-hidden="true" size={15} className="shrink-0" />
        <span>{isAr ? 'استلام بضاعة' : 'Receive goods'}</span>
      </button>
    </div>
  );
}

export function SupplierDetail({
  detail,
  isAr,
  locale,
  currency,
  onEditReceipt,
  onCorrectPayment,
  onOpenSupply,
  onOpenPayment,
}: {
  detail: SupplierDetailPayload;
  isAr: boolean;
  locale: string;
  currency: string;
  onEditReceipt: (id: string) => void;
  onCorrectPayment: (id: string) => void;
  onOpenSupply: (supplier: SupplierOverviewItem) => void;
  onOpenPayment: (supplier: SupplierOverviewItem) => void;
}) {
  const { supplier, entries } = detail;
  const Arrow = isAr ? ChevronRight : ChevronLeft;

  return (
    <div className="space-y-4" data-testid="supplier-detail-page">
      <nav
        aria-label={isAr ? 'أقسام الموردين' : 'Supplier pages'}
        className="flex flex-wrap items-center gap-4 text-base font-semibold"
      >
        <Link
          href="/suppliers"
          className="inline-flex min-h-[44px] items-center gap-1 text-primary hover:underline"
        >
          <Arrow size={16} /> {isAr ? 'الموردون' : 'Suppliers'}
        </Link>
        <Link
          href="/suppliers/payables"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border bg-card px-4 text-foreground hover:bg-secondary"
        >
          {isAr ? 'المستحقات' : 'Payables'}
        </Link>
      </nav>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <SupplierDetailHeader supplier={supplier} isAr={isAr} />
        <SupplierDetailActions
          supplier={supplier}
          isAr={isAr}
          onOpenSupply={onOpenSupply}
          onOpenPayment={onOpenPayment}
        />
        <SupplierDetailSummaryStrip supplier={supplier} isAr={isAr} locale={locale} currency={currency} />
      </div>
      <section
        aria-labelledby="supplier-ledger-heading"
        className="space-y-3 rounded-2xl border border-border bg-card p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="supplier-ledger-heading" className="text-sm font-bold">
            {isAr ? 'سجل التوريدات والدفعات' : 'Receipts and payments'}
          </h2>
          <span className="text-sm text-muted-foreground">
            {entries.length} {isAr ? 'حركة' : 'entries'}
          </span>
        </div>
        {entries.length === 0 ? (
          <div className="space-y-2 rounded-xl border border-dashed border-border px-3 py-8 text-center text-muted-foreground">
            <Clock size={24} className="mx-auto opacity-40" />
            <p className="text-sm">
              {isAr ? 'لا توجد حركات مسجلة لهذا المورد بعد.' : 'No receipts or payments for this supplier yet.'}
            </p>
          </div>
        ) : (
          <ol className="space-y-2">
            {entries.map((entry) => {
              function handleOnEditReceipt() {
                return onEditReceipt(entry.id);
              }
              function handleOnCorrectPayment() {
                return onCorrectPayment(entry.id);
              }
              return (
                <li key={entry.id} className="space-y-1">
                  <LedgerEntryCard entry={entry} isAr={isAr} locale={locale} currency={currency} />
                  {entry.kind === 'SUPPLIER_SUPPLY' ? (
                    <EditReceiptButton onClick={handleOnEditReceipt} />
                  ) : (
                    entry.kind === 'SUPPLIER_PAYMENT' && (
                      <PaymentCorrectionButton onClick={handleOnCorrectPayment} />
                    )
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
