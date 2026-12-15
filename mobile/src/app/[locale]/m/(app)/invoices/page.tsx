'use client';
import { localizedText } from '@/lib/localized-text';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Link } from '@/i18n/routing';
import {
  RefreshCcw,
  Printer,
  FileDown,
  Edit3,
  Plus,
  Minus,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  PackageCheck,
  XCircle,
  Calendar,
  RotateCw,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { getCurrentInvoiceReportDue, getInvoices } from '@/app/actions/invoices';
import { CancelledInvoices } from '@/components/CancelledInvoices';
import { OrderEditing } from '@/components/orders/OrderEditing';
import { RefundPreview, useRefundPreview } from '@/components/RefundPreview';
import { createRefund, getRefunds } from '@/app/actions/refunds';
import { getProducts } from '@/app/actions/sales';
import {
  formatEgp,
  formatShortDate,
  sliceVisibleItems,
  validateRefundDraft,
  type PaymentMethodType,
  type RefundDraftLine,
} from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { InvoiceStatus, InvoiceSettlementDetail } from '@/components/InvoiceStatus';
import type { InvoiceSettlement } from '@/lib/invoice-summary';
import { printHtmlDocument } from '@/components/ui/PrintExport';
import { BottomSheet } from '@/components/mobile/BottomSheet';
import { canManageInvoices } from '@/lib/permissions';
import { useMobileSession } from '@/components/mobile/MobileShell';
import { useMobileToast } from '@/components/mobile/ToastProvider';
import { RefundCorrections, useRefundCorrections, type ReplacementInvoice } from '@/components/RefundCorrections';
import { SearchInput } from '@/components/ui/SearchInput';
import { getAndroidExport, openAndroidInvoicePdf } from '@/lib/android-export';

interface InvoiceItemRow {
  id: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  refundableQuantity: number;
  product?: { name: string; sku: string } | null;
}

interface InvoiceRecord extends InvoiceSettlement {
  refundedAmount: number;
  debtApplied: number | null;
  id: string;
  date: string | Date;
  totalAmount: number;
  paymentMethod: PaymentMethodType;
  customerName?: string | null;
  customerPhone?: string | null;
  customerAddress?: string | null;
  previousBalance: number;
  amountPaid: number;
  currentBalance: number;
  user?: { name: string | null; username: string } | null;
  items: InvoiceItemRow[];
}

interface RefundRecord {
  debtApplied: number | null;
  id: string;
  createdAt: string | Date;
  totalAmount: number;
  reason?: string | null;
  invoiceId?: string | null;
  user?: { name: string | null; username: string } | null;
  items: {
    id: string;
    productId: string;
    quantity: number;
    unitPrice: number;
    condition: 'NEW' | 'DEFECTIVE';
    product?: { name: string; sku: string } | null;
  }[];
}

interface CatalogProduct {
  id: string;
  name: string;
  sku: string;
  baseSellingPrice: number;
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function getPaymentLabel(method: string, isAr: boolean): string {
  if (method === 'CASH') return isAr ? 'كاش' : 'Cash';
  if (method === 'INSTAPAY') return isAr ? 'إنستاباي' : 'InstaPay';
  return isAr ? 'آجل' : 'Credit';
}

async function fetchInvoicesBundle(
  force: boolean,
): Promise<{ invList: InvoiceRecord[]; refList: RefundRecord[] }> {
  const [invList, refList] = await Promise.all([
    mobileCache.getOrFetch<InvoiceRecord[]>(
      'invoices:list',
      async () => (await getInvoices()) as InvoiceRecord[],
      { ttlMs: 25_000, tags: [MOBILE_CACHE_TAGS.INVOICES, MOBILE_CACHE_TAGS.REFUNDS], force },
    ),
    mobileCache.getOrFetch<RefundRecord[]>('refunds:list', async () => (await getRefunds()) as RefundRecord[], {
      ttlMs: 25_000,
      tags: [MOBILE_CACHE_TAGS.REFUNDS],
      force,
    }),
  ]);
  return { invList, refList };
}

function buildInvoicesReportHtml(
  filteredInvoices: InvoiceRecord[],
  totalDue: number,
  isAr: boolean,
  locale: string,
): string {
  const reportTitle = isAr ? 'تقرير الفواتير — ZONE ERP' : 'Invoices Report — ZONE ERP';
  const totalSales = filteredInvoices.reduce((s, i) => s + i.totalAmount, 0);
  const invoiceDueAtIssue = (inv: InvoiceRecord) =>
    Math.max(0, Math.round(inv.totalAmount * 100) - Math.round(inv.amountPaid * 100));
  const totalAtIssue = filteredInvoices.reduce((sum, inv) => sum + invoiceDueAtIssue(inv), 0) / 100;
  const walkInLabel = isAr ? 'عميل نقدي' : 'Walk-in';
  const rowsHtml = filteredInvoices
    .map(
      (inv) => `
        <tr>
          <td>#${escapeHtml(inv.id.length <= 12 ? inv.id : inv.id.slice(0, 8))}</td>
          <td>${escapeHtml(formatShortDate(inv.date, locale))}</td>
          <td>${escapeHtml(inv.customerName || walkInLabel)}</td>
          <td>${escapeHtml(inv.paymentMethod)}</td>
          <td>${inv.totalAmount.toFixed(2)}</td>
          <td>${inv.amountPaid.toFixed(2)}</td>
          <td>${(invoiceDueAtIssue(inv) / 100).toFixed(2)}</td>
          <td>${inv.currentBalance.toFixed(2)}</td>
        </tr>`,
    )
    .join('');

  return `
    <html dir="${isAr ? 'rtl' : 'ltr'}">
      <head>
        <meta charset="utf-8" />
        <title>${reportTitle}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 28px; color: #111; }
          h1 { font-size: 20px; margin-bottom: 6px; }
          p { font-size: 12px; color: #555; margin: 2px 0; }
          table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: ${isAr ? 'right' : 'left'}; }
          th { background: #f5f5f5; }
        </style>
      </head>
      <body>
        <h1>${reportTitle}</h1>
        <p>${isAr ? 'عدد الفواتير:' : 'Count:'} ${filteredInvoices.length} · ${isAr ? 'الإجمالي:' : 'Total:'} ${formatEgp(totalSales, locale)} · ${isAr ? 'إجمالي متبقي الفواتير وقت الإصدار:' : 'Invoice due at issue:'} ${formatEgp(totalAtIssue, locale)} · ${isAr ? 'المستحق الحالي للعملاء الظاهرين:' : 'Current due for listed customers:'} ${formatEgp(totalDue, locale)}</p>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>${isAr ? 'التاريخ' : 'Date'}</th>
              <th>${isAr ? 'العميل' : 'Customer'}</th>
              <th>${isAr ? 'الدفع' : 'Method'}</th>
              <th>${isAr ? 'الإجمالي' : 'Total'}</th>
              <th>${isAr ? 'المدفوع' : 'Paid'}</th>
              <th>${isAr ? 'متبقي الفاتورة وقت الإصدار' : 'Invoice due at issue'}</th>
              <th>${isAr ? 'رصيد العميل وقت الإصدار' : 'Customer balance at issue'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </body>
    </html>
  `;
}

function InvoiceCard({
  inv,
  isAr,
  locale,
  onSelect,
}: {
  inv: InvoiceRecord;
  isAr: boolean;
  locale: string;
  onSelect: (inv: InvoiceRecord) => void;
}) {
  const reference = inv.id.length <= 12 ? inv.id : `${inv.id.slice(0, 8)}…`;
  function handleOnSelect() {
    return onSelect(inv);
  }
  function resolveInv() {
    if (inv.items.length === 1) return 'item';
    return 'items';
  }
  return (
    <div className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 hover:border-[#EA580C]/50 transition-colors space-y-2">
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={handleOnSelect} className="min-w-0 flex-1 text-start">
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-50 wrap-anywhere">
            {inv.customerName || (isAr ? 'عميل نقدي' : 'Walk-in Customer')}
          </p>
          <p className="text-sm text-muted-foreground dark:text-neutral-300 mt-1">
            <bdi className="m3-mono" title={inv.id}>
              #{reference}
            </bdi>
            {' · '}
            {getPaymentLabel(inv.paymentMethod, isAr)}
            {' · '}
            {formatShortDate(inv.date, locale)}
          </p>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <p className="text-base font-extrabold text-neutral-900 dark:text-neutral-50 m3-num">
            {formatEgp(inv.totalAmount, locale)}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm">
        <span>
          {inv.items.length} {isAr ? 'أصناف' : resolveInv()}
        </span>
        <InvoiceStatus invoice={inv} ar={isAr} />
        {inv.currentBalance > 0 && (
          <span className="w-full font-semibold text-red-700 dark:text-red-400">
            {isAr ? 'الرصيد وقت البيع' : 'Balance at issue'} <bdi>{formatEgp(inv.currentBalance, locale)}</bdi>
          </span>
        )}
        <div className="flex w-full flex-wrap gap-2">
          <button
            type="button"
            onClick={handleOnSelect}
            className="min-h-[44px] flex-1 rounded-xl bg-brand px-3 py-1 font-bold text-white"
          >
            {isAr ? 'عرض تفاصيل الفاتورة' : 'View invoice details'}
          </button>
          <Link
            href={`/invoices/${inv.id}/print`}
            aria-label={isAr ? `طباعة فاتورة ${inv.id}` : `Print invoice ${inv.id}`}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-border px-3 py-1 font-semibold"
          >
            <Printer size={16} aria-hidden />
            <span>{isAr ? 'طباعة الفاتورة' : 'Print invoice'}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

function InvoicesTabView({
  showDateFilter,
  startDate,
  endDate,
  methodFilter,
  filteredInvoices,
  visibleCount,
  loading,
  isAr,
  locale,
  onStartDateChange,
  onEndDateChange,
  onClearDates,
  onMethodChange,
  onPrintReport,
  preparingReport,
  onSelectInvoice,
  onLoadMore,
}: {
  showDateFilter: boolean;
  startDate: string;
  endDate: string;
  methodFilter: 'ALL' | PaymentMethodType;
  filteredInvoices: InvoiceRecord[];
  visibleCount: number;
  loading: boolean;
  isAr: boolean;
  locale: string;
  onStartDateChange: (v: string) => void;
  onEndDateChange: (v: string) => void;
  onClearDates: () => void;
  onMethodChange: (m: 'ALL' | PaymentMethodType) => void;
  onPrintReport: () => void;
  preparingReport: boolean;
  onSelectInvoice: (inv: InvoiceRecord) => void;
  onLoadMore: () => void;
}) {
  const hasDateFilter = Boolean(startDate || endDate);
  const visible = useMemo(
    () => sliceVisibleItems(filteredInvoices, visibleCount),
    [filteredInvoices, visibleCount],
  );

  function handleOnStartDateChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onStartDateChange(e.target.value);
  }
  function handleOnEndDateChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onEndDateChange(e.target.value);
  }
  function resolveFilteredInvoices() {
    if (filteredInvoices.length === 0)
      return (
        <div className="rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 p-10 text-center text-sm text-muted-foreground">
          {isAr ? 'لا توجد فواتير مطابقة.' : 'No invoices found.'}
        </div>
      );
    return (
      <div className="space-y-2.5">
        {visible.items.map((inv) => (
          <InvoiceCard key={inv.id} inv={inv} isAr={isAr} locale={locale} onSelect={onSelectInvoice} />
        ))}
        {visible.hasMore && (
          <button
            type="button"
            onClick={onLoadMore}
            className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-primary dark:text-[#FB923C]"
          >
            {isAr
              ? `عرض المزيد (${visible.remainingCount} فاتورة متبقية)`
              : `Load more (${visible.remainingCount} remaining)`}
          </button>
        )}
      </div>
    );
  }
  return (
    <>
      {showDateFilter && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="inv-from" className="text-[11px] font-bold text-muted-foreground">
                {isAr ? 'من تاريخ' : 'From'}
              </label>
              <input
                id="inv-from"
                type="date"
                value={startDate}
                onChange={handleOnStartDateChange}
                className="w-full h-10 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="inv-to" className="text-[11px] font-bold text-muted-foreground">
                {isAr ? 'إلى تاريخ' : 'To'}
              </label>
              <input
                id="inv-to"
                type="date"
                value={endDate}
                onChange={handleOnEndDateChange}
                className="w-full h-10 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
              />
            </div>
          </div>
          {hasDateFilter && (
            <button
              type="button"
              onClick={onClearDates}
              className="text-xs font-bold text-red-700 dark:text-red-400 flex items-center gap-1"
            >
              <X size={13} />
              <span>{isAr ? 'مسح فلتر التاريخ' : 'Clear date filter'}</span>
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'CASH', 'INSTAPAY', 'CREDIT'] as const).map((m) => {
            function handleOnMethodChange() {
              return onMethodChange(m);
            }
            return (
              <button
                key={m}
                type="button"
                aria-pressed={methodFilter === m}
                onClick={handleOnMethodChange}
                className={clsx(
                  'min-h-[44px] min-w-[44px] px-3 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors',
                  methodFilter === m
                    ? 'bg-brand text-white'
                    : 'bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300',
                )}
              >
                {m === 'ALL' ? localizedText(isAr, 'الكل', 'All') : getPaymentLabel(m, isAr)}
              </button>
            );
          })}
        </div>
        <div className="flex w-full items-center justify-between gap-2 text-sm">
          <span className="font-medium text-muted-foreground">
            {isAr ? 'عدد الفواتير' : 'Matching invoices'} · {filteredInvoices.length}
          </span>
          <button
            type="button"
            onClick={onPrintReport}
            disabled={filteredInvoices.length === 0 || preparingReport}
            aria-label={isAr ? 'طباعة تقرير الفواتير' : 'Print invoices report'}
            className="min-h-[44px] px-3 rounded-xl border border-border text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <Printer size={16} aria-hidden />
            <span>{isAr ? 'طباعة التقرير' : 'Print report'}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800"
            />
          ))}
        </div>
      ) : (
        resolveFilteredInvoices()
      )}
    </>
  );
}

function RefundsTabView({
  refunds,
  onReversed,
  onReplace,
  loading,
  filteredRefunds,
  visibleCount,
  isAr,
  locale,
  onOpenStandalone,
  onLoadMore,
}: {
  loading: boolean;
  filteredRefunds: RefundRecord[];
  refunds: RefundRecord[];
  onReversed: () => void;
  onReplace: (invoice: ReplacementInvoice) => void;
  visibleCount: number;
  isAr: boolean;
  locale: string;
  onOpenStandalone?: () => void;
  onLoadMore: () => void;
}) {
  const corrections = useRefundCorrections(refunds);
  const visible = useMemo(() => sliceVisibleItems(filteredRefunds, visibleCount), [filteredRefunds, visibleCount]);

  function resolveFilteredRefunds() {
    if (filteredRefunds.length === 0)
      return (
        <div className="rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 p-10 text-center text-sm text-muted-foreground">
          {isAr ? 'لا توجد مرتجعات مسجلة.' : 'No refunds recorded.'}
        </div>
      );
    return (
      <div className="space-y-2.5">
        {visible.items.map((ref) => {
          function handleCorrectionsSetSelected() {
            return corrections.setSelected(ref);
          }
          return (
            <div
              key={ref.id}
              className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-neutral-900 dark:text-neutral-50">
                    {ref.invoiceId
                      ? `${localizedText(isAr, 'مرتجع فاتورة', 'Invoice Refund')} #${ref.invoiceId}`
                      : localizedText(isAr, 'مرتجع مباشر', 'Direct Refund')}
                  </p>
                  <p className="text-sm text-muted-foreground dark:text-neutral-300 mt-1">
                    {formatShortDate(ref.createdAt, locale)}
                    {' · '}
                    {ref.user?.name || ref.user?.username || '—'}
                  </p>
                </div>
                <span className="text-base font-extrabold text-red-700 dark:text-red-400 m3-num shrink-0">
                  - {formatEgp(ref.totalAmount, locale)}
                </span>
              </div>

              {ref.debtApplied != null && (
                <p className="text-xs">
                  {isAr ? 'خصم من المديونية ' : 'Debt reduction '}
                  {formatEgp(ref.debtApplied, locale)} ·{isAr ? ' يُردّ للعميل ' : ' Reimburse '}
                  {formatEgp(ref.totalAmount - ref.debtApplied, locale)}
                </p>
              )}
              {corrections.history && ref.debtApplied != null && (
                <button
                  type="button"
                  onClick={handleCorrectionsSetSelected}
                  className="min-h-11 rounded-xl border border-red-300 px-3 text-xs font-bold text-red-700 dark:text-red-300"
                >
                  {isAr ? 'عكس المرتجع' : 'Reverse refund'}
                </button>
              )}
              {ref.reason && (
                <p className="text-xs text-neutral-600 dark:text-neutral-300 bg-[#F8F9FA] dark:bg-[#0F1115] px-3 py-2 rounded-xl">
                  {isAr ? 'السبب:' : 'Reason:'} {ref.reason}
                </p>
              )}

              <div className="space-y-1.5 pt-1 border-t border-neutral-100 dark:border-neutral-800">
                {ref.items.map((it) => (
                  <div key={it.id} className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-neutral-800 dark:text-neutral-200 truncate">
                      {it.product?.name || it.productId} × {it.quantity}
                    </span>
                    <span
                      className={clsx(
                        'font-bold flex items-center gap-1 shrink-0',
                        it.condition === 'NEW'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400',
                      )}
                    >
                      {it.condition === 'NEW' ? (
                        <>
                          <PackageCheck size={14} />
                          <span>{isAr ? 'جديد للمخزن' : 'Restocked'}</span>
                        </>
                      ) : (
                        <>
                          <XCircle size={14} />
                          <span>{isAr ? 'تالف' : 'Defective'}</span>
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        {visible.hasMore && (
          <button
            type="button"
            onClick={onLoadMore}
            className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-primary dark:text-[#FB923C]"
          >
            {isAr
              ? `عرض المزيد (${visible.remainingCount} مرتجع متبقي)`
              : `Load more (${visible.remainingCount} remaining)`}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <RefundCorrections
        state={corrections}
        onReversed={onReversed}
        onReplace={onReplace}
        onDirect={onOpenStandalone}
      />
      <div className="flex justify-end">
        {onOpenStandalone && (
          <button
            type="button"
            onClick={onOpenStandalone}
            className="min-h-[44px] px-4 rounded-2xl bg-brand hover:bg-brand-hover text-white text-xs font-bold flex items-center gap-2"
          >
            <RefreshCcw size={16} />
            <span>{isAr ? 'مرتجع مباشر جديد' : 'New Direct Refund'}</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800"
            />
          ))}
        </div>
      ) : (
        resolveFilteredRefunds()
      )}
    </div>
  );
}

function InvoiceAmounts({ invoice, locale, isAr }: { invoice: InvoiceRecord; locale: string; isAr: boolean }) {
  return (
    <div className="p-4 rounded-2xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 space-y-1.5 text-base">
      <div className="flex flex-wrap gap-x-3 justify-between">
        <span className="text-muted-foreground">{isAr ? 'إجمالي الفاتورة' : 'Invoice Total'}</span>
        <span className="font-bold m3-num">{formatEgp(invoice.totalAmount, locale)}</span>
      </div>
      <InvoiceSettlementDetail invoice={invoice} ar={isAr} />
      {invoice.previousBalance !== 0 && (
        <div className="flex flex-wrap gap-x-3 justify-between">
          <span className="text-muted-foreground">{isAr ? 'رصيد سابق' : 'Previous Balance'}</span>
          <span className="font-bold m3-num">{formatEgp(invoice.previousBalance, locale)}</span>
        </div>
      )}
      <div className="flex flex-wrap gap-x-3 justify-between">
        <span className="text-muted-foreground">{isAr ? 'المدفوع' : 'Paid'}</span>
        <span className="font-bold m3-num">{formatEgp(invoice.amountPaid, locale)}</span>
      </div>
      <div className="flex flex-wrap gap-x-3 justify-between pt-1.5 mt-2 border-t border-neutral-200 dark:border-neutral-800">
        <span className="font-bold">{isAr ? 'الرصيد وقت البيع' : 'Balance when issued'}</span>
        <span
          className={clsx(
            'font-extrabold m3-num',
            invoice.currentBalance > 0
              ? 'text-red-700 dark:text-red-400'
              : 'text-emerald-800 dark:text-emerald-400',
          )}
        >
          {formatEgp(invoice.currentBalance, locale)}
        </span>
      </div>
    </div>
  );
}

function InvoiceDetailsSheet({
  invoice,
  isAr,
  locale,
  onClose,
  onOpenRefund,
  onOpenEdit,
  allowInvoiceChanges,
}: {
  invoice: InvoiceRecord | null;
  isAr: boolean;
  locale: string;
  onClose: () => void;
  onOpenRefund: (inv: InvoiceRecord) => void;
  onOpenEdit: (inv: InvoiceRecord) => void;
  allowInvoiceChanges: boolean;
}) {
  const [openingPdf, setOpeningPdf] = useState(false);
  const { showToast } = useMobileToast();

  async function handlePdfClick(event: React.MouseEvent<HTMLAnchorElement>, invoiceId: string) {
    const native = getAndroidExport();
    if (!native) return;
    event.preventDefault();
    if (openingPdf) return;
    setOpeningPdf(true);
    try {
      const outcome = await openAndroidInvoicePdf(native, invoiceId);
      if (outcome === 'saved') showToast(isAr ? 'تم حفظ الفاتورة.' : 'Invoice saved.', 'success');
    } catch {
      showToast(isAr ? 'تعذّر فتح ملف الفاتورة.' : 'Could not open the invoice PDF.', 'error');
    } finally {
      setOpeningPdf(false);
    }
  }

  function shortInvoiceId(invoice: InvoiceRecord) {
    if (invoice.id.length <= 12) return invoice.id;
    return invoice.id.slice(0, 8);
  }
  function startRefund() {
    if (invoice) onOpenRefund(invoice);
  }
  function editInvoice() {
    if (invoice) onOpenEdit(invoice);
  }
  function handleAClick(event: React.MouseEvent<HTMLAnchorElement, MouseEvent>) {
    if (invoice) void handlePdfClick(event, invoice.id);
  }
  return (
    <BottomSheet
      open={!!invoice}
      onClose={onClose}
      title={
        invoice ? `${localizedText(isAr, 'فاتورة', 'Invoice')} #${shortInvoiceId(invoice).toUpperCase()}` : ''
      }
      subtitle={
        invoice
          ? `${invoice.customerName || localizedText(isAr, 'عميل نقدي', 'Walk-in')} · ${formatShortDate(invoice.date, locale)}`
          : undefined
      }
      footer={
        invoice &&
        allowInvoiceChanges && (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={invoice.items.every((i) => i.refundableQuantity <= 0)}
              onClick={startRefund}
              className="min-h-[48px] rounded-2xl border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950 font-bold text-sm flex items-center justify-center gap-1.5 disabled:opacity-45"
            >
              <RefreshCcw size={16} />
              <span>{isAr ? 'إجراء مرتجع' : 'Process Refund'}</span>
            </button>
            <button
              type="button"
              onClick={editInvoice}
              className="min-h-[48px] rounded-2xl bg-brand text-white hover:bg-brand-hover font-bold text-sm flex items-center justify-center gap-1.5"
            >
              <Edit3 size={16} />
              <span>{isAr ? 'تعديل الفاتورة' : 'Edit Invoice'}</span>
            </button>
          </div>
        )
      }
    >
      {invoice && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={`/${locale}/invoices/${invoice.id}/print`}
              className="min-h-[44px] rounded-xl border border-neutral-200 dark:border-neutral-700 flex items-center justify-center gap-1.5 text-sm font-bold"
            >
              <Printer size={18} />
              <span>{isAr ? 'طباعة' : 'Print'}</span>
            </a>
            <a
              href={`/api/invoices/${invoice.id}/pdf`}
              onClick={handleAClick}
              aria-busy={openingPdf}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] rounded-xl border border-neutral-200 dark:border-neutral-700 flex items-center justify-center gap-1.5 text-sm font-bold"
            >
              <FileDown size={15} />
              <span>{isAr ? 'تحميل PDF' : 'PDF'}</span>
            </a>
          </div>

          <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
            {invoice.items.map((it) => (
              <div key={it.id} className="p-3 flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <p className="font-bold text-neutral-900 dark:text-neutral-100 wrap-anywhere">
                    {it.product?.name || it.productId}
                  </p>
                  <p className="text-muted-foreground m3-num mt-0.5">
                    {it.quantity} × {formatEgp(it.unitPrice, locale)}
                    {it.refundableQuantity < it.quantity && (
                      <span className="text-amber-800 dark:text-amber-400">
                        {' · '}
                        {isAr
                          ? `قابل للاسترجاع: ${it.refundableQuantity}`
                          : `Refundable: ${it.refundableQuantity}`}
                      </span>
                    )}
                  </p>
                </div>
                <span className="font-extrabold m3-num shrink-0">{formatEgp(it.subtotal, locale)}</span>
              </div>
            ))}
          </div>

          <InvoiceAmounts invoice={invoice} locale={locale} isAr={isAr} />
        </div>
      )}
    </BottomSheet>
  );
}

function StandaloneRefundPicker({
  loadingCatalog,
  catalog,
  standaloneProductId,
  isAr,
  locale,
  onSelectStandalone,
  onAddStandalone,
}: {
  loadingCatalog: boolean;
  catalog: CatalogProduct[];
  standaloneProductId: string;
  isAr: boolean;
  locale: string;
  onSelectStandalone: (id: string) => void;
  onAddStandalone: () => void;
}) {
  function handleOnSelectStandalone(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return onSelectStandalone(e.target.value);
  }
  return (
    <div className="space-y-2">
      <label htmlFor="direct-refund-item" className="block text-sm font-bold">
        {isAr ? 'الصنف المرتجع' : 'Product to return'}
      </label>
      <div className="flex gap-2">
        {loadingCatalog ? (
          <div className="min-w-0 flex-1 h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800" />
        ) : (
          <select
            id="direct-refund-item"
            value={standaloneProductId}
            onChange={handleOnSelectStandalone}
            aria-label={isAr ? 'اختر الصنف' : 'Select product'}
            className="min-w-0 flex-1 h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm font-medium"
          >
            {catalog.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({formatEgp(p.baseSellingPrice, locale)})
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          onClick={onAddStandalone}
          className="min-h-[44px] px-4 rounded-xl bg-brand text-white text-sm font-bold shrink-0"
        >
          {isAr ? 'إضافة' : 'Add'}
        </button>
      </div>
    </div>
  );
}

function RefundLineCard({
  line,
  refundInvoiceId,
  isAr,
  locale,
  onUpdateLine,
}: {
  line: RefundDraftLine;
  refundInvoiceId: string | undefined;
  isAr: boolean;
  locale: string;
  onUpdateLine: (productId: string, updater: (line: RefundDraftLine) => RefundDraftLine) => void;
}) {
  const maxText = refundInvoiceId ? ` · ${localizedText(isAr, 'الحد الأقصى', 'Max')} ${line.maxQuantity}` : '';
  function handleOnUpdateLine() {
    return onUpdateLine(line.itemId ?? line.productId, (l) => ({ ...l, quantity: Math.max(0, l.quantity - 1) }));
  }
  function handleOnUpdateLine2() {
    return onUpdateLine(line.itemId ?? line.productId, (l) => ({
      ...l,
      quantity: Math.min(l.maxQuantity, l.quantity + 1),
    }));
  }
  function handleOnUpdateLine3() {
    return onUpdateLine(line.itemId ?? line.productId, (l) => ({ ...l, condition: 'NEW' }));
  }
  function handleOnUpdateLine4() {
    return onUpdateLine(line.itemId ?? line.productId, (l) => ({ ...l, condition: 'DEFECTIVE' }));
  }
  return (
    <div className="p-3.5 rounded-2xl border border-neutral-200 dark:border-neutral-800 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold truncate">{line.productName}</p>
          <p className="text-sm text-muted-foreground m3-num">
            {formatEgp(line.unitPrice, locale)}
            {maxText}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleOnUpdateLine}
            aria-label={`Decrease refund for ${line.productName}`}
            className="w-11 h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center"
          >
            <Minus size={18} />
          </button>
          <span className="w-8 text-center text-sm font-extrabold m3-num">{line.quantity}</span>
          <button
            type="button"
            onClick={handleOnUpdateLine2}
            aria-label={`Increase refund for ${line.productName}`}
            className="w-11 h-11 rounded-xl bg-brand text-white flex items-center justify-center"
          >
            <Plus size={18} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleOnUpdateLine3}
          className={clsx(
            'min-h-[40px] rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 border',
            line.condition === 'NEW'
              ? 'bg-emerald-700 border-emerald-600 text-white'
              : 'bg-[#F8F9FA] dark:bg-[#0F1115] border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300',
          )}
        >
          <PackageCheck size={14} />
          <span>{isAr ? 'جديد (يعود للمخزن)' : 'New (Restock)'}</span>
        </button>
        <button
          type="button"
          onClick={handleOnUpdateLine4}
          className={clsx(
            'min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border',
            line.condition === 'DEFECTIVE'
              ? 'bg-red-600 border-red-600 text-white'
              : 'bg-[#F8F9FA] dark:bg-[#0F1115] border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300',
          )}
        >
          <AlertTriangle size={14} />
          <span>{isAr ? 'تالف (مخزون تالف)' : 'Defective'}</span>
        </button>
      </div>
    </div>
  );
}

function getRefundEmptyMessage(refundInvoiceId: string | undefined, isAr: boolean) {
  if (refundInvoiceId) {
    return isAr
      ? 'لا توجد كميات متبقية قابلة للاسترجاع في هذه الفاتورة.'
      : 'No refundable quantities remain on this invoice.';
  }
  return isAr
    ? 'أضف صنفاً واحداً على الأقل لعمل مرتجع مباشر.'
    : 'Add at least one product to create a direct refund.';
}

function RefundProcessSheet({
  open,
  refundInvoiceId,
  loadingCatalog,
  catalog,
  standaloneProductId,
  refundLines,
  refundReason,
  refundValidation,
  preview,
  onFindInvoice,
  submittingRefund,
  isAr,
  locale,
  onClose,
  onSelectStandalone,
  onAddStandalone,
  onUpdateLine,
  onReasonChange,
  onSubmit,
}: {
  open: boolean;
  refundInvoiceId: string | undefined;
  loadingCatalog: boolean;
  catalog: CatalogProduct[];
  standaloneProductId: string;
  refundLines: RefundDraftLine[];
  refundReason: string;
  refundValidation: ReturnType<typeof validateRefundDraft>;
  preview: ReturnType<typeof useRefundPreview>;
  onFindInvoice: () => void;
  submittingRefund: boolean;
  isAr: boolean;
  locale: string;
  onClose: () => void;
  onSelectStandalone: (id: string) => void;
  onAddStandalone: () => void;
  onUpdateLine: (productId: string, updater: (line: RefundDraftLine) => RefundDraftLine) => void;
  onReasonChange: (v: string) => void;
  onSubmit: () => void;
}) {
  const label = (arabic: string, english: string) => (isAr ? arabic : english);
  const subtitle = refundInvoiceId
    ? `${label('مرتبط بالفاتورة', 'Linked to')} #${refundInvoiceId}`
    : localizedText(isAr, 'مرتجع مباشر للمخزون أو التالف', 'Direct return to stock or defective');
  const summaryCounts = isAr
    ? `سليم: ${refundValidation.restockCount} · تالف: ${refundValidation.defectiveCount}`
    : `Restock: ${refundValidation.restockCount} · Defective: ${refundValidation.defectiveCount}`;

  function handleOnReasonChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onReasonChange(e.target.value);
  }
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={label('تنفيذ مرتجع أصناف', 'Process Item Refund')}
      subtitle={subtitle}
      footer={
        <div className="space-y-2.5">
          {!refundValidation.selectedItems.length && (
            <p role="status" className="text-sm font-semibold">
              {refundInvoiceId ? label('اختر كمية واحدة على الأقل لتأكيد المرتجع.', 'Set a quantity of at least 1 to confirm the refund.') : label('أضف صنفًا ثم راجع الكمية وحالة الصنف.', 'Add an item, then review its quantity and condition.')}
            </p>
          )}
          <div className="flex items-center justify-between text-xs">
            <span className="text-sm font-semibold">{summaryCounts}</span>
            <span className="text-base font-extrabold text-red-700 dark:text-red-400 m3-num">
              {formatEgp(preview.quote?.total ?? refundValidation.totalAmount, locale)}
            </span>
          </div>
          <button
            type="button"
            disabled={!refundValidation.valid || submittingRefund || Boolean(refundInvoiceId && !preview.quote)}
            onClick={onSubmit}
            className="w-full h-12 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:bg-secondary disabled:text-foreground disabled:cursor-not-allowed"
          >
            {submittingRefund ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <>
                <CheckCircle2 size={18} />
                <span>{label('تأكيد المرتجع وتحديث المخزون', 'Confirm Refund & Update Stock')}</span>
              </>
            )}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {!refundInvoiceId && (
          <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
            {isAr
              ? 'المرتجع المباشر لا يخصم من مديونية أي عميل. لخصم المديونية، ابدأ المرتجع من فاتورة البيع.'
              : 'A direct refund leaves customer debt unchanged. To reduce debt, start the return from the original invoice.'}
            <button
              type="button"
              onClick={onFindInvoice}
              disabled={submittingRefund}
              className="block min-h-11 font-bold underline"
            >
              {label('ابحث عن الفاتورة', 'Find the invoice')}
            </button>
          </div>
        )}
        {!refundInvoiceId && (
          <StandaloneRefundPicker
            loadingCatalog={loadingCatalog}
            catalog={catalog}
            standaloneProductId={standaloneProductId}
            isAr={isAr}
            locale={locale}
            onSelectStandalone={onSelectStandalone}
            onAddStandalone={onAddStandalone}
          />
        )}

        {refundLines.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground border border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl">
            {getRefundEmptyMessage(refundInvoiceId, isAr)}
          </div>
        ) : (
          <div className="space-y-3">
            {refundLines.map((line) => (
              <RefundLineCard
                key={line.itemId ?? line.productId}
                line={line}
                refundInvoiceId={refundInvoiceId}
                isAr={isAr}
                locale={locale}
                onUpdateLine={onUpdateLine}
              />
            ))}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="m-refund-reason" className="text-xs font-bold text-muted-foreground">
            {label('سبب المرتجع (اختياري)', 'Refund Reason (Optional)')}
          </label>
          <input
            id="m-refund-reason"
            type="text"
            value={refundReason}
            onChange={handleOnReasonChange}
            placeholder={label('مثال: تبديل صنف أو عبوة تالفة', 'e.g. Damaged packaging or exchange')}
            className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          />
        </div>
        {refundInvoiceId && refundValidation.valid && <RefundPreview preview={preview} isAr={isAr} />}
      </div>
    </BottomSheet>
  );
}

function InvoicesRefundsTabSwitch({
  activeTab,
  invoicesCount,
  refundsCount,
  isAr,
  onSelect,
}: {
  activeTab: 'invoices' | 'refunds';
  invoicesCount: number;
  refundsCount: number;
  isAr: boolean;
  onSelect: (tab: 'invoices' | 'refunds') => void;
}) {
  function handleInvoicesChange() {
    return onSelect('invoices');
  }
  function handleRefundsChange() {
    return onSelect('refunds');
  }
  return (
    <div className="grid grid-cols-2 p-1 rounded-2xl bg-neutral-200/75 dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800">
      <button
        type="button"
        onClick={handleInvoicesChange}
        className={clsx(
          'min-h-[44px] rounded-xl text-sm font-bold transition-colors',
          activeTab === 'invoices'
            ? 'bg-white dark:bg-brand text-neutral-900 dark:text-white shadow-xs'
            : 'text-neutral-600 dark:text-neutral-400',
        )}
      >
        {isAr ? 'الفواتير' : 'Invoices'} ({invoicesCount})
      </button>
      <button
        type="button"
        onClick={handleRefundsChange}
        className={clsx(
          'min-h-[44px] rounded-xl text-sm font-bold transition-colors',
          activeTab === 'refunds'
            ? 'bg-white dark:bg-brand text-neutral-900 dark:text-white shadow-xs'
            : 'text-neutral-600 dark:text-neutral-400',
        )}
      >
        {isAr ? 'المرتجعات' : 'Refunds'} ({refundsCount})
      </button>
    </div>
  );
}

function getInvoicesSearchPlaceholder(activeTab: 'invoices' | 'refunds', isAr: boolean) {
  if (activeTab === 'invoices') {
    return isAr ? 'بحث بالعميل أو رقم الفاتورة...' : 'Search customer or invoice ID...';
  }
  return isAr ? 'بحث في المرتجعات بالصنف أو السبب...' : 'Search refunds by item or reason...';
}

function InvoicesSearchHeader({
  activeTab,
  search,
  dateFiltered,
  refreshing,
  isAr,
  onSearchChange,
  onToggleDateFilter,
  onRefresh,
}: {
  activeTab: 'invoices' | 'refunds';
  search: string;
  dateFiltered: boolean;
  refreshing: boolean;
  isAr: boolean;
  onSearchChange: (val: string) => void;
  onToggleDateFilter: () => void;
  onRefresh: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <SearchInput
        variant="mobile"
        value={search}
        onChange={onSearchChange}
        placeholder={getInvoicesSearchPlaceholder(activeTab, isAr)}
        clearLabel={isAr ? 'مسح البحث' : 'Clear search'}
        className="flex-1"
      />
      {activeTab === 'invoices' && (
        <button
          type="button"
          onClick={onToggleDateFilter}
          aria-label={isAr ? 'فلتر التاريخ' : 'Date filter'}
          className={clsx(
            'min-h-[48px] min-w-[48px] rounded-2xl border flex items-center justify-center shrink-0 transition-colors',
            dateFiltered
              ? 'bg-brand border-[#EA580C] text-white'
              : 'bg-white dark:bg-[#181B21] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300',
          )}
        >
          <Calendar size={18} />
        </button>
      )}
      <button
        type="button"
        onClick={onRefresh}
        disabled={refreshing}
        aria-label={isAr ? 'تحديث' : 'Refresh'}
        className="min-h-[48px] min-w-[48px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-neutral-600 dark:text-neutral-300 shrink-0"
      >
        <RotateCw size={18} className={refreshing ? 'animate-spin' : ''} />
      </button>
    </div>
  );
}

export default function MobileInvoicesAndRefundsPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const searchParams = useSearchParams();
  const { user, loadingUser } = useMobileSession();
  const allowInvoiceChanges = !loadingUser && canManageInvoices(user);
  const { showToast } = useMobileToast();

  const initialTab = searchParams.get('tab') === 'refunds' ? 'refunds' : 'invoices';
  const [preparingReport, setPreparingReport] = useState(false);
  const [activeTab, setActiveTab] = useState<'invoices' | 'refunds'>(initialTab);

  const cachedInvoices = mobileCache.peek<InvoiceRecord[]>('invoices:list');
  const cachedRefunds = mobileCache.peek<RefundRecord[]>('refunds:list');
  const cachedCatalog = mobileCache.peek<CatalogProduct[]>('pos:products');

  const [invoices, setInvoices] = useState<InvoiceRecord[]>(cachedInvoices ?? []);
  const [refunds, setRefunds] = useState<RefundRecord[]>(cachedRefunds ?? []);
  const [catalog, setCatalog] = useState<CatalogProduct[]>(cachedCatalog ?? []);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [loading, setLoading] = useState(() => !cachedInvoices);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [methodFilter, setMethodFilter] = useState<'ALL' | PaymentMethodType>('ALL');
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [visibleCount, setVisibleCount] = useState(40);

  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);

  const refundRequest = useRef<{ draft: string; id: string } | null>(null);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundInvoiceId, setRefundInvoiceId] = useState<string | undefined>(undefined);
  const [refundLines, setRefundLines] = useState<RefundDraftLine[]>([]);
  const [refundReason, setRefundReason] = useState('');
  const confirmDiscard = useUnsavedChanges(
    refundOpen &&
      Boolean(
        refundReason || refundLines.some((line) => line.quantity > 0 || line.condition !== 'NEW' || !line.itemId),
      ),
    locale,
  );
  const [submittingRefund, setSubmittingRefund] = useState(false);
  const [standaloneProductId, setStandaloneProductId] = useState('');

  const openId = searchParams.get('open');

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    try {
      const { invList, refList } = await fetchInvoicesBundle(true);
      setInvoices(invList);
      setRefunds(refList);
    } catch {
      showToast(isAr ? 'تعذر تحميل الفواتير والمرتجعات.' : 'Failed to load invoices & refunds.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAr, showToast]);

  useEffect(() => {
    let cancelled = false;
    fetchInvoicesBundle(true)
      .then(({ invList, refList }) => {
        if (cancelled) return;
        setInvoices(invList);
        setRefunds(refList);
        if (openId) {
          const match = invList.find((i) => i.id === openId);
          if (match) setSelectedInvoice(match);
        }
      })
      .catch(() => {
        if (!cancelled) {
          showToast(isAr ? 'تعذر تحميل الفواتير والمرتجعات.' : 'Failed to load invoices & refunds.', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAr, openId, showToast]);

  const ensureCatalogLoaded = useCallback(async () => {
    if (catalog.length > 0) return catalog;
    setLoadingCatalog(true);
    try {
      const list = await mobileCache.getOrFetch<CatalogProduct[]>(
        'pos:products',
        async () => (await getProducts()) as CatalogProduct[],
        { ttlMs: 30_000, tags: [MOBILE_CACHE_TAGS.PRODUCTS, MOBILE_CACHE_TAGS.INVENTORY] },
      );
      setCatalog(list);
      return list;
    } finally {
      setLoadingCatalog(false);
    }
  }, [catalog]);

  const filteredInvoices = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (methodFilter !== 'ALL' && inv.paymentMethod !== methodFilter) return false;
      if (startDate && new Date(inv.date) < new Date(startDate)) return false;
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (new Date(inv.date) > end) return false;
      }
      if (!q) return true;
      return (
        inv.id.toLowerCase().includes(q) ||
        (inv.customerName || '').toLowerCase().includes(q) ||
        (inv.customerPhone || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, methodFilter, deferredSearch, startDate, endDate]);

  const filteredRefunds = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return refunds;
    return refunds.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        (r.invoiceId || '').toLowerCase().includes(q) ||
        (r.reason || '').toLowerCase().includes(q) ||
        r.items.some((i) => (i.product?.name || '').toLowerCase().includes(q)),
    );
  }, [refunds, deferredSearch]);

  const handleSearchChange = useCallback((val: string) => {
    setSearch(val);
    setVisibleCount(40);
  }, []);

  function openInvoiceRefundSheet(inv: Pick<InvoiceRecord, 'id' | 'items'>) {
    const lines: RefundDraftLine[] = inv.items
      .filter((it) => it.refundableQuantity > 0)
      .map((it) => ({
        itemId: it.id,
        soldQuantity: it.quantity,
        productId: it.productId,
        productName: it.product?.name || it.productId,
        maxQuantity: it.refundableQuantity,
        quantity: 0,
        unitPrice: it.subtotal / it.quantity,
        condition: 'NEW',
      }));
    setRefundInvoiceId(inv.id);
    setRefundLines(lines);
    refundRequest.current = null;
    setRefundReason('');
    setRefundOpen(true);
  }

  async function openStandaloneRefundSheet() {
    setRefundInvoiceId(undefined);
    setRefundLines([]);
    refundRequest.current = null;
    setRefundReason('');
    setRefundOpen(true);
    const list = await ensureCatalogLoaded();
    if (list[0]) setStandaloneProductId(list[0].id);
  }

  function addStandaloneRefundProduct() {
    const prod = catalog.find((p) => p.id === standaloneProductId);
    if (!prod) return;
    setRefundLines((prev) => {
      if (prev.some((l) => l.productId === prod.id)) return prev;
      return [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          maxQuantity: 999,
          quantity: 1,
          unitPrice: prod.baseSellingPrice,
          condition: 'NEW',
        },
      ];
    });
  }

  const refundValidation = useMemo(() => validateRefundDraft(refundLines), [refundLines]);

  const preview = useRefundPreview(refundOpen ? refundInvoiceId : undefined, refundValidation.selectedItems);

  const missingQuote = refundInvoiceId && !preview.quote;
  const handleSubmitRefund = async () => {
    if (!allowInvoiceChanges || !refundValidation.valid || submittingRefund || missingQuote) return;
    if (!user?.id) {
      showToast(isAr ? 'يرجى تسجيل الدخول أولاً.' : 'User session required.', 'error');
      return;
    }
    setSubmittingRefund(true);
    try {
      const request = {
        invoiceId: refundInvoiceId,
        expectedQuote: preview.quote,
        items: refundValidation.selectedItems,
        reason: refundReason.trim() || undefined,
      };
      const draft = JSON.stringify(request);
      if (refundRequest.current?.draft !== draft) refundRequest.current = { draft, id: crypto.randomUUID() };
      const res = await createRefund({ ...request, requestId: refundRequest.current.id });

      if (!res.success) {
        if (res.code === 'refund_quote_changed') preview.refresh();
        showToast(isAr ? 'تعذّر تنفيذ المرتجع. راجع الرصيد والكميات ثم أعد التأكيد.' : res.error, 'error');
        return;
      }

      mobileCache.invalidateTags([
        MOBILE_CACHE_TAGS.INVOICES,
        MOBILE_CACHE_TAGS.REFUNDS,
        MOBILE_CACHE_TAGS.CUSTOMERS,
        MOBILE_CACHE_TAGS.DEBTS,
        MOBILE_CACHE_TAGS.LOGS,
        MOBILE_CACHE_TAGS.INVENTORY,
        MOBILE_CACHE_TAGS.PRODUCTS,
        MOBILE_CACHE_TAGS.SALES,
        MOBILE_CACHE_TAGS.MOVEMENTS,
        MOBILE_CACHE_TAGS.DASHBOARD,
        MOBILE_CACHE_TAGS.ANALYTICS,
        MOBILE_CACHE_TAGS.PROFITS,
      ]);

      setRefundOpen(false);
      setSelectedInvoice(null);
      setActiveTab('refunds');
      showToast(
        isAr
          ? `تم تسجيل المرتجع. خصم من المديونية ${res.debtApplied} ج.م. يُردّ للعميل ${res.reimburse} ج.م.`
          : `Refund recorded. Debt reduced by EGP ${res.debtApplied}. Reimburse EGP ${res.reimburse}.`,
        'success',
      );
      await refreshData();
    } catch {
      showToast(isAr ? 'حدث خطأ أثناء تنفيذ المرتجع.' : 'Unexpected refund error.', 'error');
    } finally {
      setSubmittingRefund(false);
    }
  };

  function handleInvoicesRefundsTabSwitchSelect(tab: 'invoices' | 'refunds') {
    setActiveTab(tab);
    setVisibleCount(40);
  }
  function handleSetShowDateFilter() {
    return setShowDateFilter((v) => !v);
  }
  function handleRefreshData() {
    return void refreshData();
  }
  function handleSetEditingOrderId() {
    return setEditingOrderId(null);
  }
  function handleInvoicesTabViewStartDateChange(v: string) {
    setStartDate(v);
    setVisibleCount(40);
  }
  function handleInvoicesTabViewEndDateChange(v: string) {
    setEndDate(v);
    setVisibleCount(40);
  }
  function handleInvoicesTabViewClearDates() {
    setStartDate('');
    setEndDate('');
    setVisibleCount(40);
  }
  function handleInvoicesTabViewMethodChange(m: 'ALL' | PaymentMethodType) {
    setMethodFilter(m);
    setVisibleCount(40);
  }
  async function handleInvoicesTabViewPrintReport() {
    const invoicesForReport = filteredInvoices;
    setPreparingReport(true);
    try {
      const due = await getCurrentInvoiceReportDue(invoicesForReport.map(({ id }) => id));
      printHtmlDocument(buildInvoicesReportHtml(invoicesForReport, due, isAr, locale), {
        locale: isAr ? 'ar' : 'en',
      });
    } catch {
      showToast(isAr ? 'تعذّر تجهيز تقرير الفواتير.' : 'Could not prepare the invoice report.', 'error');
    } finally {
      setPreparingReport(false);
    }
  }
  function handleSetVisibleCount() {
    return setVisibleCount((prev) => prev + 40);
  }
  function handleSetSelectedInvoice() {
    return setSelectedInvoice(null);
  }
  function handleInvoiceDetailsSheetOpenEdit(inv: InvoiceRecord) {
    setSelectedInvoice(null);
    setEditingOrderId(inv.id);
  }
  function handleRefundProcessSheetFindInvoice() {
    if (!confirmDiscard()) return;
    setRefundOpen(false);
    setActiveTab('invoices');
    handleSearchChange('');
    setMethodFilter('ALL');
    setStartDate('');
    setEndDate('');
  }
  function handleRefundProcessSheetClose() {
    if (!submittingRefund && confirmDiscard()) setRefundOpen(false);
  }
  function handleSetRefundLines(productId: string, updater: (line: RefundDraftLine) => RefundDraftLine) {
    return;
    setRefundLines((prev) => prev.map((l) => ((l.itemId ?? l.productId) === productId ? updater(l) : l)));
  }
  function triggerSubmitRefund() {
    return void handleSubmitRefund();
  }
  return (
    <div className="space-y-4">
      <InvoicesRefundsTabSwitch
        activeTab={activeTab}
        invoicesCount={invoices.length}
        refundsCount={refunds.length}
        isAr={isAr}
        onSelect={handleInvoicesRefundsTabSwitchSelect}
      />

      <InvoicesSearchHeader
        activeTab={activeTab}
        search={search}
        dateFiltered={showDateFilter || Boolean(startDate) || Boolean(endDate)}
        refreshing={refreshing}
        isAr={isAr}
        onSearchChange={handleSearchChange}
        onToggleDateFilter={handleSetShowDateFilter}
        onRefresh={handleRefreshData}
      />

      {activeTab === 'invoices' && <CancelledInvoices ar={isAr} />}
      <OrderEditing
        kind="sale"
        orderId={editingOrderId}
        onClose={handleSetEditingOrderId}
        onChanged={refreshData}
      />

      {activeTab === 'invoices' ? (
        <InvoicesTabView
          showDateFilter={showDateFilter}
          startDate={startDate}
          endDate={endDate}
          methodFilter={methodFilter}
          filteredInvoices={filteredInvoices}
          visibleCount={visibleCount}
          loading={loading}
          isAr={isAr}
          locale={locale}
          onStartDateChange={handleInvoicesTabViewStartDateChange}
          onEndDateChange={handleInvoicesTabViewEndDateChange}
          onClearDates={handleInvoicesTabViewClearDates}
          onMethodChange={handleInvoicesTabViewMethodChange}
          preparingReport={preparingReport}
          onPrintReport={handleInvoicesTabViewPrintReport}
          onSelectInvoice={setSelectedInvoice}
          onLoadMore={handleSetVisibleCount}
        />
      ) : (
        <RefundsTabView
          refunds={refunds}
          onReversed={refreshData}
          onReplace={openInvoiceRefundSheet}
          loading={loading}
          filteredRefunds={filteredRefunds}
          visibleCount={visibleCount}
          isAr={isAr}
          locale={locale}
          onOpenStandalone={allowInvoiceChanges ? openStandaloneRefundSheet : undefined}
          onLoadMore={handleSetVisibleCount}
        />
      )}

      <InvoiceDetailsSheet
        invoice={selectedInvoice}
        isAr={isAr}
        locale={locale}
        onClose={handleSetSelectedInvoice}
        allowInvoiceChanges={allowInvoiceChanges}
        onOpenRefund={openInvoiceRefundSheet}
        onOpenEdit={handleInvoiceDetailsSheetOpenEdit}
      />

      <RefundProcessSheet
        open={refundOpen}
        refundInvoiceId={refundInvoiceId}
        loadingCatalog={loadingCatalog}
        catalog={catalog}
        standaloneProductId={standaloneProductId}
        refundLines={refundLines}
        refundReason={refundReason}
        refundValidation={refundValidation}
        preview={preview}
        onFindInvoice={handleRefundProcessSheetFindInvoice}
        submittingRefund={submittingRefund}
        isAr={isAr}
        locale={locale}
        onClose={handleRefundProcessSheetClose}
        onSelectStandalone={setStandaloneProductId}
        onAddStandalone={addStandaloneRefundProduct}
        onUpdateLine={handleSetRefundLines}
        onReasonChange={setRefundReason}
        onSubmit={triggerSubmitRefund}
      />
    </div>
  );
}
