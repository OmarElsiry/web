'use client';

import {
  X,
  Truck,
  Banknote,
  Phone,
  MapPin,
  Calendar,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import clsx from 'clsx';
import type { SupplierDetailPayload, SupplierOverviewItem } from '@/app/actions/suppliers';
import type { SupplierLedgerEntry } from '@/lib/supplier-ledger';
import { getPaymentMethodLabel } from '@/lib/customer-payments';

function formatEntryDate(entry: SupplierLedgerEntry, locale: string): string {
  const raw = entry.eventDate || entry.recordedAt;
  if (!raw) return '—';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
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
  const titleLabel = getEntryKindTitle(isSupply, isAr);

  return (
    <div
      data-testid={`supplier-ledger-entry-${entry.kind.toLowerCase()}`}
      className="rounded-xl border border-border bg-background/70 p-3 space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={clsx(
              'h-8 w-8 rounded-lg flex items-center justify-center shrink-0',
              isSupply
                ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                : 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
            )}
          >
            {isSupply ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-black text-foreground">{titleLabel}</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-secondary text-muted-foreground">
                {getPaymentMethodLabel(entry.method, isAr)}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
              <span className="inline-flex items-center gap-1">
                <Calendar size={11} />
                {dateLabel}
              </span>
              {entry.itemsSummary && (
                <span className="truncate font-semibold text-foreground/80">
                  • {entry.itemsSummary}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="text-end shrink-0">
          {isSupply ? (
            <div className="text-xs font-black text-foreground tabular-nums">
              {isAr ? 'قيمة البضاعة:' : 'Total:'} {entry.totalAmount.toLocaleString(locale)}{' '}
              {currency}
            </div>
          ) : (
            <div className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
              -{entry.amountPaid.toLocaleString(locale)} {currency}
            </div>
          )}
          <div className="text-[10px] font-bold text-muted-foreground tabular-nums">
            {isAr ? 'الرصيد بعدها:' : 'Balance after:'}{' '}
            <span
              className={clsx(
                'font-black',
                entry.balanceAfter > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400',
              )}
            >
              {entry.balanceAfter.toLocaleString(locale)} {currency}
            </span>
          </div>
        </div>
      </div>

      {isSupply && (
        <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-border/60 text-[11px]">
          <div>
            <span className="text-muted-foreground">{isAr ? 'الإجمالي:' : 'Total:'} </span>
            <span className="font-black tabular-nums">
              {entry.totalAmount.toLocaleString(locale)}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground">{isAr ? 'دُفع وقتها:' : 'Paid:'} </span>
            <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
              {entry.amountPaid.toLocaleString(locale)}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground">{isAr ? 'الآجل:' : 'Unpaid:'} </span>
            <span className="font-black text-red-600 dark:text-red-400 tabular-nums">
              {entry.unpaidAmount.toLocaleString(locale)}
            </span>
          </div>
        </div>
      )}

      {entry.notes && (
        <p className="text-[11px] text-muted-foreground bg-secondary/30 px-2.5 py-1.5 rounded-lg">
          {entry.notes}
        </p>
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
    <div className="px-4 py-3 border-b border-border bg-background/50 grid grid-cols-3 gap-2 text-center shrink-0">
      <div className="p-2 rounded-xl bg-secondary/30 border border-border/60">
        <div className="text-[10px] font-bold text-muted-foreground">
          {isAr ? 'إجمالي البضاعة المستلمة' : 'Total Goods'}
        </div>
        <div
          data-testid="supplier-detail-total-billed"
          className="text-xs sm:text-sm font-black tabular-nums mt-0.5"
        >
          {supplier.totalBilled.toLocaleString(locale)} {currency}
        </div>
      </div>
      <div className="p-2 rounded-xl bg-emerald-500/8 border border-emerald-500/20">
        <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
          {isAr ? 'إجمالي ما دفعته له' : 'Total Paid'}
        </div>
        <div
          data-testid="supplier-detail-total-paid"
          className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5"
        >
          {supplier.totalPaid.toLocaleString(locale)} {currency}
        </div>
      </div>
      <div className="p-2 rounded-xl bg-red-500/8 border border-red-500/20">
        <div className="text-[10px] font-bold text-red-700 dark:text-red-300">
          {isAr ? 'المتبقي عليّ له الآن' : 'Remaining Owed'}
        </div>
        <div
          data-testid="supplier-detail-current-balance"
          className={clsx(
            'text-xs sm:text-sm font-black tabular-nums mt-0.5',
            supplier.balance > 0
              ? 'text-red-600 dark:text-red-400'
              : 'text-emerald-600 dark:text-emerald-400',
          )}
        >
          {supplier.balance.toLocaleString(locale)} {currency}
        </div>
      </div>
    </div>
  );
}

function SupplierDetailHeader({
  supplier,
  isAr,
  onClose,
}: {
  supplier?: SupplierOverviewItem;
  isAr: boolean;
  onClose: () => void;
}) {
  const hasBalance = Boolean(supplier && supplier.balance > 0);
  const owedBadgeLabel = isAr ? 'له مستحقات' : 'Balance Owed';
  const settledBadgeLabel = isAr ? 'خالص' : 'Settled';
  const statusBadgeText = hasBalance ? owedBadgeLabel : settledBadgeLabel;
  const fallbackTitle = isAr ? 'تفاصيل المورد' : 'Supplier Details';

  return (
    <div className="px-4 py-3.5 border-b border-border flex items-start justify-between gap-3 bg-secondary/20 shrink-0">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h3 className="text-base sm:text-lg font-black truncate">
            {supplier?.name || fallbackTitle}
          </h3>
          {supplier && (
            <span
              className={clsx(
                'px-2 py-0.5 rounded-full text-[10px] font-black',
                hasBalance
                  ? 'bg-red-500/12 text-red-600 dark:text-red-400'
                  : 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
              )}
            >
              {statusBadgeText}
            </span>
          )}
        </div>
        {supplier && (supplier.phone || supplier.address) && (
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
      <button
        type="button"
        data-testid="supplier-detail-close-btn"
        onClick={onClose}
        className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary shrink-0"
      >
        <X size={18} />
      </button>
    </div>
  );
}

function SupplierDetailFooter({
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
  const hasBalance = supplier.balance > 0;
  const payButtonLabel = isAr ? 'سداد دفعة للمورد' : 'Pay Supplier';
  const settledButtonLabel = isAr ? 'الحساب خالص' : 'Settled';
  const payActionLabel = hasBalance ? payButtonLabel : settledButtonLabel;

  return (
    <div className="px-4 py-3 border-t border-border bg-secondary/20 flex items-center gap-2.5 shrink-0">
      <button
        type="button"
        data-testid="detail-record-supply-btn"
        onClick={() => onOpenSupply(supplier)}
        className="flex-1 h-10 rounded-xl bg-primary text-primary-foreground text-xs font-black hover:bg-primary/90 transition-colors inline-flex items-center justify-center gap-1.5"
      >
        <Truck size={15} />
        <span>{isAr ? 'استلام بضاعة جديدة' : 'Receive Goods'}</span>
      </button>
      <button
        type="button"
        data-testid="detail-pay-supplier-btn"
        disabled={!hasBalance}
        onClick={() => onOpenPayment(supplier)}
        className="flex-1 h-10 rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-700 disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1.5"
      >
        {hasBalance ? <Banknote size={15} /> : <CheckCircle2 size={15} />}
        <span>{payActionLabel}</span>
      </button>
    </div>
  );
}

export function SupplierDetailModal({
  detail,
  loading,
  isAr,
  locale,
  currency,
  onClose,
  onOpenSupply,
  onOpenPayment,
}: {
  detail: SupplierDetailPayload | null;
  loading: boolean;
  isAr: boolean;
  locale: string;
  currency: string;
  onClose: () => void;
  onOpenSupply: (supplier: SupplierOverviewItem) => void;
  onOpenPayment: (supplier: SupplierOverviewItem) => void;
}) {
  if (!detail && !loading) return null;

  const supplier = detail?.supplier;
  const entries = detail?.entries ?? [];

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="supplier-detail-modal"
        className="bg-card w-full max-w-xl max-h-[85dvh] flex flex-col rounded-2xl border border-border shadow-xl overflow-hidden zone-sheet-in"
      >
        <SupplierDetailHeader supplier={supplier} isAr={isAr} onClose={onClose} />

        {supplier && (
          <SupplierDetailSummaryStrip
            supplier={supplier}
            isAr={isAr}
            locale={locale}
            currency={currency}
          />
        )}

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-scroll p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-black text-muted-foreground px-0.5">
            <span>{isAr ? 'سجل التوريدات والدفعات بالتفصيل' : 'Supplies & Payments Timeline'}</span>
            <span>
              {entries.length} {isAr ? 'حركة' : 'entries'}
            </span>
          </div>

          {entries.length === 0 ? (
            <div className="py-10 text-center text-muted-foreground space-y-1.5 border border-dashed border-border rounded-xl">
              <Clock size={26} className="mx-auto opacity-30" />
              <p className="text-xs font-bold">
                {isAr
                  ? 'لا توجد حركات مسجلة لهذا المورد بعد.'
                  : 'No supplies or payments recorded for this supplier yet.'}
              </p>
            </div>
          ) : (
            entries.map((entry) => (
              <LedgerEntryCard
                key={entry.id}
                entry={entry}
                isAr={isAr}
                locale={locale}
                currency={currency}
              />
            ))
          )}
        </div>

        {supplier && (
          <SupplierDetailFooter
            supplier={supplier}
            isAr={isAr}
            onOpenSupply={onOpenSupply}
            onOpenPayment={onOpenPayment}
          />
        )}
      </div>
    </div>
  );
}
