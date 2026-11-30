'use client';

import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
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
  Trash2,
  Calendar,
  RotateCw,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { getInvoices, updateInvoice } from '@/app/actions/invoices';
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
import { printHtmlDocument } from '@/components/ui/PrintExport';
import { BottomSheet } from '@/components/mobile/BottomSheet';
import { useMobileSession } from '@/components/mobile/MobileShell';
import { useMobileToast } from '@/components/mobile/ToastProvider';
import { SearchInput } from '@/components/ui/SearchInput';

interface InvoiceItemRow {
  id: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  refundableQuantity: number;
  product?: { name: string; sku: string } | null;
}

interface InvoiceRecord {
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

interface EditInvoiceLine {
  id: string;
  productId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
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
    mobileCache.getOrFetch<RefundRecord[]>(
      'refunds:list',
      async () => (await getRefunds()) as RefundRecord[],
      { ttlMs: 25_000, tags: [MOBILE_CACHE_TAGS.REFUNDS], force },
    ),
  ]);
  return { invList, refList };
}

function buildInvoicesReportHtml(
  filteredInvoices: InvoiceRecord[],
  isAr: boolean,
  locale: string,
): string {
  const totalSales = filteredInvoices.reduce((s, i) => s + i.totalAmount, 0);
  const totalDue = filteredInvoices.reduce((s, i) => s + Math.max(0, i.currentBalance), 0);
  const walkInLabel = isAr ? 'عميل نقدي' : 'Walk-in';
  const rowsHtml = filteredInvoices
    .map(
      (inv) => `
        <tr>
          <td>#${escapeHtml(inv.id.slice(0, 8))}</td>
          <td>${escapeHtml(formatShortDate(inv.date, locale))}</td>
          <td>${escapeHtml(inv.customerName || walkInLabel)}</td>
          <td>${escapeHtml(inv.paymentMethod)}</td>
          <td>${inv.totalAmount.toFixed(2)}</td>
          <td>${inv.amountPaid.toFixed(2)}</td>
          <td>${inv.currentBalance.toFixed(2)}</td>
        </tr>`,
    )
    .join('');

  return `
    <html dir="${isAr ? 'rtl' : 'ltr'}">
      <head>
        <meta charset="utf-8" />
        <title>${isAr ? 'تقرير الفواتير - ZONE ERP' : 'Invoices Report - ZONE ERP'}</title>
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
        <h1>${isAr ? 'تقرير الفواتير — ZONE ERP' : 'Invoices Report — ZONE ERP'}</h1>
        <p>${isAr ? 'عدد الفواتير:' : 'Count:'} ${filteredInvoices.length} · ${isAr ? 'الإجمالي:' : 'Total:'} ${formatEgp(totalSales, locale)} · ${isAr ? 'المتبقي:' : 'Due:'} ${formatEgp(totalDue, locale)}</p>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>${isAr ? 'التاريخ' : 'Date'}</th>
              <th>${isAr ? 'العميل' : 'Customer'}</th>
              <th>${isAr ? 'الدفع' : 'Method'}</th>
              <th>${isAr ? 'الإجمالي' : 'Total'}</th>
              <th>${isAr ? 'المدفوع' : 'Paid'}</th>
              <th>${isAr ? 'المتبقي' : 'Due'}</th>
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
  const refundableUnits = inv.items.reduce((sum, it) => sum + (it.refundableQuantity || 0), 0);

  return (
    <div className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 hover:border-[#EA580C]/50 transition-colors space-y-2">
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={() => onSelect(inv)} className="min-w-0 flex-1 text-start">
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-50 truncate">
            {inv.customerName || (isAr ? 'عميل نقدي' : 'Walk-in Customer')}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            <span className="m3-mono">#{inv.id.slice(0, 8)}</span>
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
          <Link
            href={`/invoices/${inv.id}/print` as any}
            aria-label={
              isAr ? `طباعة فاتورة ${inv.id.slice(0, 8)}` : `Print invoice ${inv.id.slice(0, 8)}`
            }
            className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 flex items-center justify-center"
          >
            <Printer size={15} />
          </Link>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onSelect(inv)}
        className="w-full flex items-center justify-between text-xs pt-2 border-t border-neutral-100 dark:border-neutral-800"
      >
        <span className="text-neutral-500 dark:text-neutral-400">
          {inv.items.length} {isAr ? 'أصناف' : 'items'}
          {refundableUnits === 0 && (
            <span className="text-amber-600 dark:text-amber-400 font-semibold">
              {' · '}
              {isAr ? 'مسترجعة بالكامل' : 'Fully refunded'}
            </span>
          )}
        </span>
        {inv.currentBalance > 0 ? (
          <span className="font-bold text-red-600 dark:text-red-400 m3-num">
            {isAr ? 'متبقي:' : 'Due:'} {formatEgp(inv.currentBalance, locale)}
          </span>
        ) : (
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
            {isAr ? 'مسددة بالكامل' : 'Settled'}
          </span>
        )}
      </button>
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
  onSelectInvoice: (inv: InvoiceRecord) => void;
  onLoadMore: () => void;
}) {
  const hasDateFilter = Boolean(startDate || endDate);
  const visible = useMemo(
    () => sliceVisibleItems(filteredInvoices, visibleCount),
    [filteredInvoices, visibleCount],
  );

  return (
    <>
      {showDateFilter && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="inv-from" className="text-[11px] font-bold text-neutral-500">
                {isAr ? 'من تاريخ' : 'From'}
              </label>
              <input
                id="inv-from"
                type="date"
                value={startDate}
                onChange={(e) => onStartDateChange(e.target.value)}
                className="w-full h-10 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="inv-to" className="text-[11px] font-bold text-neutral-500">
                {isAr ? 'إلى تاريخ' : 'To'}
              </label>
              <input
                id="inv-to"
                type="date"
                value={endDate}
                onChange={(e) => onEndDateChange(e.target.value)}
                className="w-full h-10 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
              />
            </div>
          </div>
          {hasDateFilter && (
            <button
              type="button"
              onClick={onClearDates}
              className="text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-1"
            >
              <X size={13} />
              <span>{isAr ? 'مسح فلتر التاريخ' : 'Clear date filter'}</span>
            </button>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {(['ALL', 'CASH', 'INSTAPAY', 'CREDIT'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onMethodChange(m)}
              className={clsx(
                'min-h-[40px] px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors',
                methodFilter === m
                  ? 'bg-[#EA580C] text-white'
                  : 'bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300',
              )}
            >
              {m === 'ALL' ? (isAr ? 'الكل' : 'All') : getPaymentLabel(m, isAr)}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onPrintReport}
          disabled={filteredInvoices.length === 0}
          aria-label={isAr ? 'طباعة تقرير الفواتير' : 'Print invoices report'}
          className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-40"
        >
          <Printer size={14} />
          <span className="hidden sm:inline">{isAr ? 'طباعة التقرير' : 'Report'}</span>
        </button>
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
      ) : filteredInvoices.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 p-10 text-center text-sm text-neutral-500">
          {isAr ? 'لا توجد فواتير مطابقة.' : 'No invoices found.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.items.map((inv) => (
            <InvoiceCard
              key={inv.id}
              inv={inv}
              isAr={isAr}
              locale={locale}
              onSelect={onSelectInvoice}
            />
          ))}
          {visible.hasMore && (
            <button
              type="button"
              onClick={onLoadMore}
              className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-[#EA580C] dark:text-[#FB923C]"
            >
              {isAr
                ? `عرض المزيد (${visible.remainingCount} فاتورة متبقية)`
                : `Load more (${visible.remainingCount} remaining)`}
            </button>
          )}
        </div>
      )}
    </>
  );
}

function RefundsTabView({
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
  visibleCount: number;
  isAr: boolean;
  locale: string;
  onOpenStandalone: () => void;
  onLoadMore: () => void;
}) {
  const visible = useMemo(
    () => sliceVisibleItems(filteredRefunds, visibleCount),
    [filteredRefunds, visibleCount],
  );

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onOpenStandalone}
          className="min-h-[44px] px-4 rounded-2xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold flex items-center gap-2"
        >
          <RefreshCcw size={16} />
          <span>{isAr ? 'مرتجع مباشر جديد' : 'New Direct Refund'}</span>
        </button>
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
      ) : filteredRefunds.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 p-10 text-center text-sm text-neutral-500">
          {isAr ? 'لا توجد مرتجعات مسجلة.' : 'No refunds recorded.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.items.map((ref) => (
            <div
              key={ref.id}
              className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-neutral-900 dark:text-neutral-50">
                    {ref.invoiceId
                      ? `${isAr ? 'مرتجع فاتورة' : 'Invoice Refund'} #${ref.invoiceId.slice(0, 8)}`
                      : isAr
                        ? 'مرتجع مباشر'
                        : 'Direct Refund'}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {formatShortDate(ref.createdAt, locale)}
                    {' · '}
                    {ref.user?.name || ref.user?.username || '—'}
                  </p>
                </div>
                <span className="text-base font-extrabold text-red-600 dark:text-red-400 m3-num shrink-0">
                  - {formatEgp(ref.totalAmount, locale)}
                </span>
              </div>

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
                          : 'text-red-600 dark:text-red-400',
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
          ))}
          {visible.hasMore && (
            <button
              type="button"
              onClick={onLoadMore}
              className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-[#EA580C] dark:text-[#FB923C]"
            >
              {isAr
                ? `عرض المزيد (${visible.remainingCount} مرتجع متبقي)`
                : `Load more (${visible.remainingCount} remaining)`}
            </button>
          )}
        </div>
      )}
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
}: {
  invoice: InvoiceRecord | null;
  isAr: boolean;
  locale: string;
  onClose: () => void;
  onOpenRefund: (inv: InvoiceRecord) => void;
  onOpenEdit: (inv: InvoiceRecord) => void;
}) {
  return (
    <BottomSheet
      open={!!invoice}
      onClose={onClose}
      title={invoice ? `${isAr ? 'فاتورة' : 'Invoice'} #${invoice.id.slice(0, 8).toUpperCase()}` : ''}
      subtitle={
        invoice
          ? `${invoice.customerName || (isAr ? 'عميل نقدي' : 'Walk-in')} · ${formatShortDate(invoice.date, locale)}`
          : undefined
      }
      footer={
        invoice && (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={invoice.items.every((i) => i.refundableQuantity <= 0)}
              onClick={() => onOpenRefund(invoice)}
              className="min-h-[48px] rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45"
            >
              <RefreshCcw size={16} />
              <span>{isAr ? 'إجراء مرتجع' : 'Process Refund'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenEdit(invoice)}
              className="min-h-[48px] rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 font-bold text-xs flex items-center justify-center gap-1.5"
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
            <Link
              href={`/invoices/${invoice.id}/print` as any}
              className="min-h-[44px] rounded-xl border border-neutral-200 dark:border-neutral-700 flex items-center justify-center gap-1.5 text-xs font-bold"
            >
              <Printer size={15} />
              <span>{isAr ? 'طباعة' : 'Print'}</span>
            </Link>
            <a
              href={`/api/invoices/${invoice.id}/pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] rounded-xl border border-neutral-200 dark:border-neutral-700 flex items-center justify-center gap-1.5 text-xs font-bold"
            >
              <FileDown size={15} />
              <span>{isAr ? 'تحميل PDF' : 'PDF'}</span>
            </a>
          </div>

          <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
            {invoice.items.map((it) => (
              <div key={it.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-neutral-900 dark:text-neutral-100 truncate">
                    {it.product?.name || it.productId}
                  </p>
                  <p className="text-neutral-500 m3-num mt-0.5">
                    {it.quantity} × {formatEgp(it.unitPrice, locale)}
                    {it.refundableQuantity < it.quantity && (
                      <span className="text-amber-600 dark:text-amber-400">
                        {' · '}
                        {isAr
                          ? `قابل للاسترجاع: ${it.refundableQuantity}`
                          : `Refundable: ${it.refundableQuantity}`}
                      </span>
                    )}
                  </p>
                </div>
                <span className="font-extrabold m3-num shrink-0">
                  {formatEgp(it.subtotal, locale)}
                </span>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-2xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-neutral-500">{isAr ? 'إجمالي الفاتورة' : 'Invoice Total'}</span>
              <span className="font-bold m3-num">{formatEgp(invoice.totalAmount, locale)}</span>
            </div>
            {invoice.previousBalance > 0 && (
              <div className="flex justify-between">
                <span className="text-neutral-500">{isAr ? 'رصيد سابق' : 'Previous Balance'}</span>
                <span className="font-bold m3-num">{formatEgp(invoice.previousBalance, locale)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-neutral-500">{isAr ? 'المدفوع' : 'Paid'}</span>
              <span className="font-bold m3-num">{formatEgp(invoice.amountPaid, locale)}</span>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-neutral-200 dark:border-neutral-800">
              <span className="font-bold">{isAr ? 'الرصيد المتبقي' : 'Balance Due'}</span>
              <span
                className={clsx(
                  'font-extrabold m3-num',
                  invoice.currentBalance > 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-600 dark:text-emerald-400',
                )}
              >
                {formatEgp(invoice.currentBalance, locale)}
              </span>
            </div>
          </div>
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
  return (
    <div className="flex gap-2">
      {loadingCatalog ? (
        <div className="flex-1 h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800" />
      ) : (
        <select
          value={standaloneProductId}
          onChange={(e) => onSelectStandalone(e.target.value)}
          aria-label={isAr ? 'اختر الصنف' : 'Select product'}
          className="flex-1 h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs font-medium"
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
        className="min-h-[44px] px-4 rounded-xl bg-[#EA580C] text-white text-xs font-bold shrink-0"
      >
        {isAr ? 'إضافة' : 'Add'}
      </button>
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
  const maxText = refundInvoiceId ? ` · ${isAr ? 'الحد الأقصى' : 'Max'} ${line.maxQuantity}` : '';
  return (
    <div className="p-3.5 rounded-2xl border border-neutral-200 dark:border-neutral-800 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold truncate">{line.productName}</p>
          <p className="text-xs text-neutral-500 m3-num">
            {formatEgp(line.unitPrice, locale)}
            {maxText}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              onUpdateLine(line.productId, (l) => ({ ...l, quantity: Math.max(0, l.quantity - 1) }))
            }
            aria-label={`Decrease refund for ${line.productName}`}
            className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center"
          >
            <Minus size={15} />
          </button>
          <span className="w-8 text-center text-sm font-extrabold m3-num">{line.quantity}</span>
          <button
            type="button"
            onClick={() =>
              onUpdateLine(line.productId, (l) => ({
                ...l,
                quantity: Math.min(l.maxQuantity, l.quantity + 1),
              }))
            }
            aria-label={`Increase refund for ${line.productName}`}
            className="w-10 h-10 rounded-xl bg-[#EA580C] text-white flex items-center justify-center"
          >
            <Plus size={15} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onUpdateLine(line.productId, (l) => ({ ...l, condition: 'NEW' }))}
          className={clsx(
            'min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border',
            line.condition === 'NEW'
              ? 'bg-emerald-600 border-emerald-600 text-white'
              : 'bg-[#F8F9FA] dark:bg-[#0F1115] border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300',
          )}
        >
          <PackageCheck size={14} />
          <span>{isAr ? 'جديد (يعود للمخزن)' : 'New (Restock)'}</span>
        </button>
        <button
          type="button"
          onClick={() => onUpdateLine(line.productId, (l) => ({ ...l, condition: 'DEFECTIVE' }))}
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
  const subtitle = refundInvoiceId
    ? `${isAr ? 'مرتبط بالفاتورة' : 'Linked to'} #${refundInvoiceId.slice(0, 8)}`
    : isAr
      ? 'مرتجع مباشر للمخزون أو التالف'
      : 'Direct return to stock or defective';
  const summaryCounts = isAr
    ? `سليم: ${refundValidation.restockCount} · تالف: ${refundValidation.defectiveCount}`
    : `Restock: ${refundValidation.restockCount} · Defective: ${refundValidation.defectiveCount}`;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isAr ? 'تنفيذ مرتجع أصناف' : 'Process Item Refund'}
      subtitle={subtitle}
      footer={
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-neutral-500">{summaryCounts}</span>
            <span className="text-base font-extrabold text-red-600 dark:text-red-400 m3-num">
              {formatEgp(refundValidation.totalAmount, locale)}
            </span>
          </div>
          <button
            type="button"
            disabled={!refundValidation.valid || submittingRefund}
            onClick={onSubmit}
            className="w-full h-12 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {submittingRefund ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <>
                <CheckCircle2 size={18} />
                <span>{isAr ? 'تأكيد المرتجع وتحديث المخزون' : 'Confirm Refund & Update Stock'}</span>
              </>
            )}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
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
          <div className="p-6 text-center text-xs text-neutral-500 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl">
            {getRefundEmptyMessage(refundInvoiceId, isAr)}
          </div>
        ) : (
          <div className="space-y-3">
            {refundLines.map((line) => (
              <RefundLineCard
                key={line.productId}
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
          <label htmlFor="m-refund-reason" className="text-xs font-bold text-neutral-500">
            {isAr ? 'سبب المرتجع (اختياري)' : 'Refund Reason (Optional)'}
          </label>
          <input
            id="m-refund-reason"
            type="text"
            value={refundReason}
            onChange={(e) => onReasonChange(e.target.value)}
            placeholder={isAr ? 'مثال: تبديل صنف أو عبوة تالفة' : 'e.g. Damaged packaging or exchange'}
            className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          />
        </div>
      </div>
    </BottomSheet>
  );
}

function EditInvoiceMetaFields({
  fields,
  isAr,
  onFieldChange,
}: {
  fields: {
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    date: string;
    paymentMethod: PaymentMethodType;
    previousBalance: string;
    amountPaid: string;
  };
  isAr: boolean;
  onFieldChange: (k: string, v: string) => void;
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label htmlFor="edit-inv-name" className="text-xs font-bold text-neutral-500">
            {isAr ? 'اسم العميل' : 'Customer Name'}
          </label>
          <input
            id="edit-inv-name"
            type="text"
            value={fields.customerName}
            onChange={(e) => onFieldChange('customerName', e.target.value)}
            className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="edit-inv-date" className="text-xs font-bold text-neutral-500">
            {isAr ? 'تاريخ الفاتورة' : 'Invoice Date'}
          </label>
          <input
            id="edit-inv-date"
            type="date"
            value={fields.date}
            onChange={(e) => onFieldChange('date', e.target.value)}
            className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label htmlFor="edit-inv-phone" className="text-xs font-bold text-neutral-500">
            {isAr ? 'الهاتف' : 'Phone'}
          </label>
          <input
            id="edit-inv-phone"
            type="tel"
            dir="ltr"
            value={fields.customerPhone}
            onChange={(e) => onFieldChange('customerPhone', e.target.value)}
            className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="edit-inv-method" className="text-xs font-bold text-neutral-500">
            {isAr ? 'طريقة الدفع' : 'Payment Method'}
          </label>
          <select
            id="edit-inv-method"
            value={fields.paymentMethod}
            onChange={(e) => onFieldChange('paymentMethod', e.target.value)}
            className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          >
            <option value="CASH">{isAr ? 'كاش' : 'Cash'}</option>
            <option value="INSTAPAY">{isAr ? 'إنستاباي' : 'InstaPay'}</option>
            <option value="CREDIT">{isAr ? 'آجل' : 'Credit'}</option>
          </select>
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="edit-inv-addr" className="text-xs font-bold text-neutral-500">
          {isAr ? 'العنوان' : 'Address'}
        </label>
        <input
          id="edit-inv-addr"
          type="text"
          value={fields.customerAddress}
          onChange={(e) => onFieldChange('customerAddress', e.target.value)}
          className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
        />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label htmlFor="edit-inv-prev" className="text-xs font-bold text-neutral-500">
            {isAr ? 'الرصيد السابق' : 'Previous Balance'}
          </label>
          <input
            id="edit-inv-prev"
            type="number"
            value={fields.previousBalance}
            onChange={(e) => onFieldChange('previousBalance', e.target.value)}
            className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm font-bold m3-num"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="edit-inv-paid" className="text-xs font-bold text-neutral-500">
            {isAr ? 'المبلغ المدفوع' : 'Amount Paid'}
          </label>
          <input
            id="edit-inv-paid"
            type="number"
            min={0}
            value={fields.amountPaid}
            onChange={(e) => onFieldChange('amountPaid', e.target.value)}
            className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm font-bold m3-num"
          />
        </div>
      </div>
    </>
  );
}

function EditInvoiceItemsSection({
  editItems,
  catalog,
  loadingCatalog,
  editAddProductId,
  isAr,
  locale,
  onSelectAddProduct,
  onAddEditItem,
  onUpdateItem,
  onRemoveItem,
}: {
  editItems: EditInvoiceLine[];
  catalog: CatalogProduct[];
  loadingCatalog: boolean;
  editAddProductId: string;
  isAr: boolean;
  locale: string;
  onSelectAddProduct: (id: string) => void;
  onAddEditItem: () => void;
  onUpdateItem: (id: string, updater: (x: EditInvoiceLine) => EditInvoiceLine) => void;
  onRemoveItem: (id: string) => void;
}) {
  return (
    <div className="space-y-2.5 pt-2 border-t border-neutral-200 dark:border-neutral-800">
      <h3 className="text-xs font-bold text-neutral-500">
        {isAr ? 'أصناف الفاتورة' : 'Invoice Line Items'} ({editItems.length})
      </h3>

      <div className="flex gap-2">
        {loadingCatalog ? (
          <div className="flex-1 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800" />
        ) : (
          <select
            value={editAddProductId}
            onChange={(e) => onSelectAddProduct(e.target.value)}
            aria-label={isAr ? 'إضافة صنف للفاتورة' : 'Add product to invoice'}
            className="flex-1 h-10 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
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
          onClick={onAddEditItem}
          className="min-h-[40px] px-3.5 rounded-xl bg-[#EA580C] text-white text-xs font-bold flex items-center gap-1 shrink-0"
        >
          <Plus size={14} />
          <span>{isAr ? 'إضافة صنف' : 'Add'}</span>
        </button>
      </div>

      <div className="space-y-2">
        {editItems.map((line) => (
          <div
            key={line.id}
            className="p-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold truncate">{line.name}</p>
              <button
                type="button"
                onClick={() => onRemoveItem(line.id)}
                aria-label={`Remove ${line.name}`}
                className="w-8 h-8 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center justify-center shrink-0"
              >
                <Trash2 size={14} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateItem(line.id, (x) => ({ ...x, quantity: Math.max(1, x.quantity - 1) }))
                  }
                  className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center"
                >
                  <Minus size={14} />
                </button>
                <span className="w-8 text-center text-xs font-extrabold m3-num">
                  {line.quantity}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateItem(line.id, (x) => ({ ...x, quantity: x.quantity + 1 }))
                  }
                  className="w-9 h-9 rounded-xl bg-[#EA580C] text-white flex items-center justify-center"
                >
                  <Plus size={14} />
                </button>
              </div>
              <input
                type="number"
                min={0}
                step="0.5"
                aria-label={isAr ? `سعر ${line.name}` : `Price for ${line.name}`}
                value={line.unitPrice}
                onChange={(e) =>
                  onUpdateItem(line.id, (x) => ({
                    ...x,
                    unitPrice: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="h-9 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs font-bold text-center m3-num"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function EditInvoiceSheet({
  open,
  invoiceId,
  fields,
  editItems,
  catalog,
  loadingCatalog,
  editAddProductId,
  editComputedTotal,
  editComputedBalance,
  savingEdit,
  isAr,
  locale,
  onClose,
  onFieldChange,
  onSelectAddProduct,
  onAddEditItem,
  onUpdateItem,
  onRemoveItem,
  onSave,
}: {
  open: boolean;
  invoiceId: string | undefined;
  fields: {
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    date: string;
    paymentMethod: PaymentMethodType;
    previousBalance: string;
    amountPaid: string;
  };
  editItems: EditInvoiceLine[];
  catalog: CatalogProduct[];
  loadingCatalog: boolean;
  editAddProductId: string;
  editComputedTotal: number;
  editComputedBalance: number;
  savingEdit: boolean;
  isAr: boolean;
  locale: string;
  onClose: () => void;
  onFieldChange: (k: string, v: string) => void;
  onSelectAddProduct: (id: string) => void;
  onAddEditItem: () => void;
  onUpdateItem: (id: string, updater: (x: EditInvoiceLine) => EditInvoiceLine) => void;
  onRemoveItem: (id: string) => void;
  onSave: () => void;
}) {
  const saveLabel = isAr ? 'حفظ تعديلات الفاتورة والمخزون' : 'Save Invoice & Stock Changes';
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isAr ? 'تعديل الفاتورة بالكامل' : 'Full Invoice Editor'}
      subtitle={invoiceId ? `#${invoiceId.slice(0, 8).toUpperCase()}` : undefined}
      footer={
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-neutral-500">
              {isAr ? 'الإجمالي الجديد:' : 'New Total:'}{' '}
              <strong className="text-neutral-900 dark:text-neutral-100 m3-num">
                {formatEgp(editComputedTotal, locale)}
              </strong>
            </span>
            <span className="font-extrabold text-red-600 dark:text-red-400 m3-num">
              {isAr ? 'المتبقي:' : 'Due:'} {formatEgp(editComputedBalance, locale)}
            </span>
          </div>
          <button
            type="button"
            disabled={savingEdit || editItems.length === 0}
            onClick={onSave}
            className="w-full h-12 rounded-2xl bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {savingEdit ? <Loader2 size={18} className="animate-spin" /> : saveLabel}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <EditInvoiceMetaFields fields={fields} isAr={isAr} onFieldChange={onFieldChange} />
        <EditInvoiceItemsSection
          editItems={editItems}
          catalog={catalog}
          loadingCatalog={loadingCatalog}
          editAddProductId={editAddProductId}
          isAr={isAr}
          locale={locale}
          onSelectAddProduct={onSelectAddProduct}
          onAddEditItem={onAddEditItem}
          onUpdateItem={onUpdateItem}
          onRemoveItem={onRemoveItem}
        />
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
  return (
    <div className="grid grid-cols-2 p-1 rounded-2xl bg-neutral-200/75 dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800">
      <button
        type="button"
        onClick={() => onSelect('invoices')}
        className={clsx(
          'min-h-[44px] rounded-xl text-sm font-bold transition-colors',
          activeTab === 'invoices'
            ? 'bg-white dark:bg-[#EA580C] text-neutral-900 dark:text-white shadow-xs'
            : 'text-neutral-600 dark:text-neutral-400',
        )}
      >
        {isAr ? 'الفواتير' : 'Invoices'} ({invoicesCount})
      </button>
      <button
        type="button"
        onClick={() => onSelect('refunds')}
        className={clsx(
          'min-h-[44px] rounded-xl text-sm font-bold transition-colors',
          activeTab === 'refunds'
            ? 'bg-white dark:bg-[#EA580C] text-neutral-900 dark:text-white shadow-xs'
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
              ? 'bg-[#EA580C] border-[#EA580C] text-white'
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

const INITIAL_EDIT_FIELDS = {
  customerName: '',
  customerPhone: '',
  customerAddress: '',
  date: '',
  paymentMethod: 'CASH' as PaymentMethodType,
  previousBalance: '0',
  amountPaid: '0',
};

export default function MobileInvoicesAndRefundsPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const searchParams = useSearchParams();
  const { user } = useMobileSession();
  const { showToast } = useMobileToast();

  const initialTab = searchParams.get('tab') === 'refunds' ? 'refunds' : 'invoices';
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
  const [editOpen, setEditOpen] = useState(false);
  const [editFields, setEditFields] = useState(INITIAL_EDIT_FIELDS);
  const [editItems, setEditItems] = useState<EditInvoiceLine[]>([]);
  const [editAddProductId, setEditAddProductId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [refundOpen, setRefundOpen] = useState(false);
  const [refundInvoiceId, setRefundInvoiceId] = useState<string | undefined>(undefined);
  const [refundLines, setRefundLines] = useState<RefundDraftLine[]>([]);
  const [refundReason, setRefundReason] = useState('');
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
    fetchInvoicesBundle(false)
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

  const openInvoiceRefundSheet = (inv: InvoiceRecord) => {
    const lines: RefundDraftLine[] = inv.items
      .filter((it) => it.refundableQuantity > 0)
      .map((it) => ({
        productId: it.productId,
        productName: it.product?.name || it.productId,
        maxQuantity: it.refundableQuantity,
        quantity: 0,
        unitPrice: it.unitPrice,
        condition: 'NEW',
      }));
    setRefundInvoiceId(inv.id);
    setRefundLines(lines);
    setRefundReason('');
    setRefundOpen(true);
  };

  const openStandaloneRefundSheet = async () => {
    setRefundInvoiceId(undefined);
    setRefundLines([]);
    setRefundReason('');
    setRefundOpen(true);
    const list = await ensureCatalogLoaded();
    if (list[0]) setStandaloneProductId(list[0].id);
  };

  const addStandaloneRefundProduct = () => {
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
  };

  const refundValidation = useMemo(() => validateRefundDraft(refundLines), [refundLines]);

  const handleSubmitRefund = async () => {
    if (!refundValidation.valid || submittingRefund) return;
    if (!user?.id) {
      showToast(isAr ? 'يرجى تسجيل الدخول أولاً.' : 'User session required.', 'error');
      return;
    }
    setSubmittingRefund(true);
    try {
      const res = await createRefund({
        invoiceId: refundInvoiceId,
        userId: user.id,
        items: refundValidation.selectedItems,
        reason: refundReason.trim() || undefined,
      });

      if (!res.success) {
        showToast(res.error || (isAr ? 'تعذر تنفيذ المرتجع.' : 'Refund failed.'), 'error');
        return;
      }

      mobileCache.invalidateTags([
        MOBILE_CACHE_TAGS.INVOICES,
        MOBILE_CACHE_TAGS.REFUNDS,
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
          ? 'تم تسجيل المرتجع وتحديث المخزون والحركات بنجاح.'
          : 'Refund processed and inventory updated.',
        'success',
      );
      await refreshData();
    } catch {
      showToast(isAr ? 'حدث خطأ أثناء تنفيذ المرتجع.' : 'Unexpected refund error.', 'error');
    } finally {
      setSubmittingRefund(false);
    }
  };

  const openEditSheet = async (inv: InvoiceRecord) => {
    const d = new Date(inv.date);
    setEditFields({
      customerName: inv.customerName || '',
      customerPhone: inv.customerPhone || '',
      customerAddress: inv.customerAddress || '',
      date: Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0],
      paymentMethod: inv.paymentMethod,
      previousBalance: String(inv.previousBalance || 0),
      amountPaid: String(inv.amountPaid || 0),
    });
    setEditItems(
      inv.items.map((it) => ({
        id: it.id,
        productId: it.productId,
        name: it.product?.name || it.productId,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
      })),
    );
    setEditOpen(true);
    const list = await ensureCatalogLoaded();
    if (list[0]) setEditAddProductId(list[0].id);
  };

  const editComputedTotal = useMemo(
    () => editItems.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0),
    [editItems],
  );
  const editComputedBalance = useMemo(
    () =>
      (Number(editFields.previousBalance) || 0) +
      editComputedTotal -
      (Number(editFields.amountPaid) || 0),
    [editFields.previousBalance, editComputedTotal, editFields.amountPaid],
  );

  const handleAddEditItem = () => {
    const prod = catalog.find((p) => p.id === editAddProductId);
    if (!prod) return;
    setEditItems((prev) => [
      ...prev,
      {
        id: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: prod.id,
        name: prod.name,
        quantity: 1,
        unitPrice: prod.baseSellingPrice,
      },
    ]);
  };

  const handleSaveEdit = async () => {
    if (!selectedInvoice || savingEdit) return;
    if (editItems.length === 0) {
      showToast(
        isAr ? 'يجب أن تحتوي الفاتورة على صنف واحد على الأقل.' : 'Invoice needs at least one item.',
        'error',
      );
      return;
    }
    setSavingEdit(true);
    try {
      const res = await updateInvoice(selectedInvoice.id, {
        customerName: editFields.customerName.trim(),
        customerPhone: editFields.customerPhone.trim(),
        customerAddress: editFields.customerAddress.trim(),
        date: editFields.date || undefined,
        paymentMethod: editFields.paymentMethod,
        previousBalance: Number(editFields.previousBalance) || 0,
        amountPaid: Number(editFields.amountPaid) || 0,
        items: editItems.map((it) => ({
          id: it.id,
          productId: it.productId,
          quantity: Math.max(1, it.quantity),
          unitPrice: Math.max(0, it.unitPrice),
        })),
      });
      if (!res.success) {
        showToast(res.error || (isAr ? 'تعذر تحديث الفاتورة.' : 'Update failed.'), 'error');
        return;
      }

      mobileCache.invalidateTags([
        MOBILE_CACHE_TAGS.INVOICES,
        MOBILE_CACHE_TAGS.INVENTORY,
        MOBILE_CACHE_TAGS.PRODUCTS,
        MOBILE_CACHE_TAGS.SALES,
        MOBILE_CACHE_TAGS.CUSTOMERS,
        MOBILE_CACHE_TAGS.DEBTS,
        MOBILE_CACHE_TAGS.DASHBOARD,
        MOBILE_CACHE_TAGS.ANALYTICS,
        MOBILE_CACHE_TAGS.PROFITS,
      ]);

      setEditOpen(false);
      setSelectedInvoice(null);
      showToast(isAr ? 'تم تحديث الفاتورة والأصناف بنجاح.' : 'Invoice & items updated.', 'success');
      await refreshData();
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-4">
      <InvoicesRefundsTabSwitch
        activeTab={activeTab}
        invoicesCount={invoices.length}
        refundsCount={refunds.length}
        isAr={isAr}
        onSelect={(tab) => {
          setActiveTab(tab);
          setVisibleCount(40);
        }}
      />

      <InvoicesSearchHeader
        activeTab={activeTab}
        search={search}
        dateFiltered={showDateFilter || Boolean(startDate) || Boolean(endDate)}
        refreshing={refreshing}
        isAr={isAr}
        onSearchChange={handleSearchChange}
        onToggleDateFilter={() => setShowDateFilter((v) => !v)}
        onRefresh={() => void refreshData()}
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
          onStartDateChange={(v) => {
            setStartDate(v);
            setVisibleCount(40);
          }}
          onEndDateChange={(v) => {
            setEndDate(v);
            setVisibleCount(40);
          }}
          onClearDates={() => {
            setStartDate('');
            setEndDate('');
            setVisibleCount(40);
          }}
          onMethodChange={(m) => {
            setMethodFilter(m);
            setVisibleCount(40);
          }}
          onPrintReport={() => printHtmlDocument(buildInvoicesReportHtml(filteredInvoices, isAr, locale))}
          onSelectInvoice={setSelectedInvoice}
          onLoadMore={() => setVisibleCount((prev) => prev + 40)}
        />
      ) : (
        <RefundsTabView
          loading={loading}
          filteredRefunds={filteredRefunds}
          visibleCount={visibleCount}
          isAr={isAr}
          locale={locale}
          onOpenStandalone={() => void openStandaloneRefundSheet()}
          onLoadMore={() => setVisibleCount((prev) => prev + 40)}
        />
      )}

      <InvoiceDetailsSheet
        invoice={selectedInvoice}
        isAr={isAr}
        locale={locale}
        onClose={() => setSelectedInvoice(null)}
        onOpenRefund={openInvoiceRefundSheet}
        onOpenEdit={(inv) => void openEditSheet(inv)}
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
        submittingRefund={submittingRefund}
        isAr={isAr}
        locale={locale}
        onClose={() => setRefundOpen(false)}
        onSelectStandalone={setStandaloneProductId}
        onAddStandalone={addStandaloneRefundProduct}
        onUpdateLine={(productId, updater) =>
          setRefundLines((prev) => prev.map((l) => (l.productId === productId ? updater(l) : l)))
        }
        onReasonChange={setRefundReason}
        onSubmit={() => void handleSubmitRefund()}
      />

      <EditInvoiceSheet
        open={editOpen}
        invoiceId={selectedInvoice?.id}
        fields={editFields}
        editItems={editItems}
        catalog={catalog}
        loadingCatalog={loadingCatalog}
        editAddProductId={editAddProductId}
        editComputedTotal={editComputedTotal}
        editComputedBalance={editComputedBalance}
        savingEdit={savingEdit}
        isAr={isAr}
        locale={locale}
        onClose={() => setEditOpen(false)}
        onFieldChange={(k, v) => setEditFields((prev) => ({ ...prev, [k]: v }))}
        onSelectAddProduct={setEditAddProductId}
        onAddEditItem={handleAddEditItem}
        onUpdateItem={(id, updater) =>
          setEditItems((prev) => prev.map((x) => (x.id === id ? updater(x) : x)))
        }
        onRemoveItem={(id) => setEditItems((prev) => prev.filter((x) => x.id !== id))}
        onSave={() => void handleSaveEdit()}
      />
    </div>
  );
}
