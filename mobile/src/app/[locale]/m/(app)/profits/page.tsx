'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import {
  TrendingUp,
  Loader2,
  RefreshCw,
  Printer,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import clsx from 'clsx';
import { getInvoices } from '@/app/actions/invoices';
import { getInventory } from '@/app/actions/inventory';
import { formatEgp, formatShortDate, sliceVisibleItems } from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { printHtmlDocument } from '@/components/ui/PrintExport';

interface InvoiceProfitItem {
  productId: string;
  quantity: number;
  unitPrice?: number;
  subtotal?: number;
  product?: { name?: string; sku?: string } | null;
}

interface InvoiceLite {
  id: string;
  date: string | Date;
  customerName?: string | null;
  totalAmount: number;
  items?: InvoiceProfitItem[];
}

interface StockCostItem {
  product?: { id: string; costPrice?: number; name?: string };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function fetchProfitsBundle(force: boolean) {
  return Promise.all([
    mobileCache.getOrFetch(
      'invoices:list',
      async () => (await getInvoices()) as InvoiceLite[],
      { ttlMs: 25_000, tags: [MOBILE_CACHE_TAGS.INVOICES, MOBILE_CACHE_TAGS.PROFITS], force },
    ),
    mobileCache.getOrFetch(
      'profits:inventory',
      async () => (await getInventory()) as StockCostItem[],
      {
        ttlMs: 30_000,
        tags: [MOBILE_CACHE_TAGS.INVENTORY, MOBILE_CACHE_TAGS.PRODUCTS, MOBILE_CACHE_TAGS.PROFITS],
        force,
      },
    ),
  ]);
}

function buildProfitPrintRowHtml(
  inv: InvoiceLite,
  costMap: Map<string, number>,
  walkInLabel: string,
  locale: string,
): string {
  const invCost = (inv.items || []).reduce(
    (s, it) => s + (costMap.get(it.productId) || 0) * it.quantity,
    0,
  );
  const rev = Number(inv.totalAmount);
  const prof = rev - invCost;
  const marginPct = rev > 0 ? ((prof / rev) * 100).toFixed(1) : '0.0';
  return `<tr>
    <td>#${escapeHtml(inv.id.slice(0, 8))}</td>
    <td>${escapeHtml(formatShortDate(inv.date, locale))}</td>
    <td>${escapeHtml(inv.customerName || walkInLabel)}</td>
    <td>${escapeHtml(formatEgp(rev, locale))}</td>
    <td>${escapeHtml(formatEgp(invCost, locale))}</td>
    <td>${escapeHtml(formatEgp(prof, locale))} (${marginPct}%)</td>
  </tr>`;
}

function buildProfitsPrintHtml({
  filtered,
  costMap,
  metrics,
  startDate,
  endDate,
  isAr,
  locale,
}: {
  filtered: InvoiceLite[];
  costMap: Map<string, number>;
  metrics: { revenue: number; cost: number; profit: number; margin: number };
  startDate: string;
  endDate: string;
  isAr: boolean;
  locale: string;
}): string {
  const dir = isAr ? 'rtl' : 'ltr';
  const align = isAr ? 'right' : 'left';
  const rangeLabel = startDate || endDate ? `${startDate || '...'} → ${endDate || '...'}` : isAr ? 'كل الفترات' : 'All Time';
  const walkInLabel = isAr ? 'عميل نقدي' : 'Walk-in';
  const title = isAr ? 'تقرير الأرباح والهوامش' : 'Profits & Margins Report';

  const rows = filtered
    .map((inv) => buildProfitPrintRowHtml(inv, costMap, walkInLabel, locale))
    .join('');

  const periodLbl = isAr ? 'الفترة:' : 'Period:';
  const invLbl = isAr ? 'فاتورة' : 'invoices';
  const revLbl = isAr ? 'المبيعات' : 'Revenue';
  const costLbl = isAr ? 'التكلفة' : 'COGS';
  const profLbl = isAr ? 'صافي الربح:' : 'Net Profit:';
  const colDate = isAr ? 'التاريخ' : 'Date';
  const colCust = isAr ? 'العميل' : 'Customer';
  const colProf = isAr ? 'الربح' : 'Profit';

  return `<html dir="${dir}">
    <head>
      <meta charset="utf-8" />
      <title>${title}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; padding: 28px; color: #111; direction: ${dir}; }
        h1 { margin: 0 0 6px; font-size: 20px; border-bottom: 2px solid #EA580C; padding-bottom: 8px; }
        .meta { color: #555; font-size: 12px; margin-bottom: 14px; }
        .summary { display: flex; gap: 16px; margin-bottom: 18px; font-size: 13px; }
        .box { border: 1px solid #ddd; border-radius: 8px; padding: 10px 14px; flex: 1; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: ${align}; }
        th { background: #f4f4f5; font-weight: 700; }
      </style>
    </head>
    <body>
      <h1>ZONE ERP — ${title}</h1>
      <div class="meta">${periodLbl} ${escapeHtml(rangeLabel)} · ${filtered.length} ${invLbl}</div>
      <div class="summary">
        <div class="box"><strong>${revLbl}:</strong> ${escapeHtml(formatEgp(metrics.revenue, locale))}</div>
        <div class="box"><strong>${costLbl}:</strong> ${escapeHtml(formatEgp(metrics.cost, locale))}</div>
        <div class="box"><strong>${profLbl}</strong> ${escapeHtml(formatEgp(metrics.profit, locale))} (${metrics.margin.toFixed(1)}%)</div>
      </div>
      <table>
        <thead>
          <tr><th>#</th><th>${colDate}</th><th>${colCust}</th><th>${revLbl}</th><th>${costLbl}</th><th>${colProf}</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </body>
  </html>`;
}

function ProfitLineItemRow({
  item,
  costMap,
  isAr,
  locale,
}: {
  item: InvoiceProfitItem;
  costMap: Map<string, number>;
  isAr: boolean;
  locale: string;
}) {
  const unitCost = costMap.get(item.productId) || 0;
  const lineCost = unitCost * item.quantity;
  const lineRev =
    item.subtotal !== undefined ? Number(item.subtotal) : Number(item.unitPrice || 0) * item.quantity;
  const lineProfit = lineRev - lineCost;
  const lineMargin = lineRev > 0 ? (lineProfit / lineRev) * 100 : 0;
  const label = item.product?.name || item.product?.sku || item.productId.slice(0, 8);
  const profitClass =
    lineProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400';

  return (
    <div className="p-2.5 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="font-bold truncate">{label}</p>
        <p className="text-[11px] text-muted-foreground m3-num">
          ×{item.quantity} · {isAr ? 'إيراد' : 'Rev'} {formatEgp(lineRev, locale)} ·{' '}
          {isAr ? 'تكلفة' : 'Cost'} {formatEgp(lineCost, locale)}
        </p>
      </div>
      <div className="text-end shrink-0">
        <p className={clsx('font-extrabold m3-num', profitClass)}>
          {lineProfit >= 0 ? '+' : ''}
          {formatEgp(lineProfit, locale)}
        </p>
        <p className="text-[10px] text-muted-foreground m3-num">{lineMargin.toFixed(0)}%</p>
      </div>
    </div>
  );
}

function ProfitInvoiceCard({
  inv,
  costMap,
  isOpen,
  onToggle,
  isAr,
  locale,
}: {
  inv: InvoiceLite;
  costMap: Map<string, number>;
  isOpen: boolean;
  onToggle: () => void;
  isAr: boolean;
  locale: string;
}) {
  const items = inv.items || [];
  const invCost = items.reduce((s, it) => s + (costMap.get(it.productId) || 0) * it.quantity, 0);
  const invRevenue = Number(inv.totalAmount);
  const invProfit = invRevenue - invCost;
  const invMargin = invRevenue > 0 ? (invProfit / invRevenue) * 100 : 0;
  const profitColor =
    invProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400';

  return (
    <div className="cv-auto rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 overflow-hidden text-xs">
      <button
        type="button"
        onClick={onToggle}
        className="w-full p-4 flex items-center justify-between gap-2 text-start"
      >
        <div className="min-w-0">
          <p className="text-sm font-bold truncate">
            {inv.customerName || (isAr ? 'عميل نقدي' : 'Walk-in')}
          </p>
          <p className="text-muted-foreground mt-0.5">
            <span className="m3-mono">#{inv.id.slice(0, 8)}</span> ·{' '}
            {formatShortDate(inv.date, locale)} · {invMargin.toFixed(0)}%
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="text-end">
            <p className={clsx('text-sm font-extrabold m3-num', profitColor)}>
              {invProfit >= 0 ? '+' : ''}
              {formatEgp(invProfit, locale)}
            </p>
            <p className="text-muted-foreground m3-num">
              {isAr ? 'مبيعات:' : 'Rev:'} {formatEgp(invRevenue, locale)}
            </p>
          </div>
          {isOpen ? (
            <ChevronUp size={16} className="text-muted-foreground" />
          ) : (
            <ChevronDown size={16} className="text-muted-foreground" />
          )}
        </div>
      </button>

      {isOpen && (
        <div className="px-4 pb-4 pt-2 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0F1115]/50 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground">
            <span>{isAr ? 'تفصيل أرباح الأصناف' : 'Itemized Profit Breakdown'}</span>
            <span>
              {isAr ? 'التكلفة:' : 'COGS:'} {formatEgp(invCost, locale)}
            </span>
          </div>
          {items.map((it, idx) => (
            <ProfitLineItemRow
              key={`${it.productId}-${idx}`}
              item={it}
              costMap={costMap}
              isAr={isAr}
              locale={locale}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ProfitsInvoicesList({
  loading,
  filteredCount,
  visibleInvoices,
  costMap,
  expandedInvoiceId,
  onToggleInvoice,
  onLoadMore,
  isAr,
  locale,
}: {
  loading: boolean;
  filteredCount: number;
  visibleInvoices: { items: InvoiceLite[]; hasMore: boolean; remainingCount: number };
  costMap: Map<string, number>;
  expandedInvoiceId: string | null;
  onToggleInvoice: (id: string) => void;
  onLoadMore: () => void;
  isAr: boolean;
  locale: string;
}) {
  if (loading) {
    return (
      <div className="py-10 flex justify-center">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    );
  }
  if (filteredCount === 0) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground bg-white dark:bg-[#181B21] rounded-2xl border border-neutral-200 dark:border-neutral-800">
        {isAr ? 'لا توجد فواتير في هذه الفترة.' : 'No invoices in this date range.'}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {visibleInvoices.items.map((inv) => (
        <ProfitInvoiceCard
          key={inv.id}
          inv={inv}
          costMap={costMap}
          isOpen={expandedInvoiceId === inv.id}
          onToggle={() => onToggleInvoice(inv.id)}
          isAr={isAr}
          locale={locale}
        />
      ))}
      {visibleInvoices.hasMore && (
        <button
          type="button"
          onClick={onLoadMore}
          className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-primary dark:text-[#FB923C]"
        >
          {isAr
            ? `عرض المزيد (${visibleInvoices.remainingCount} فاتورة متبقية)`
            : `Load more (${visibleInvoices.remainingCount} remaining)`}
        </button>
      )}
    </div>
  );
}

export default function MobileProfitsPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';

  const [invoices, setInvoices] = useState<InvoiceLite[]>(
    () => mobileCache.peek<InvoiceLite[]>('invoices:list') ?? [],
  );
  const [inventory, setInventory] = useState<StockCostItem[]>(
    () => mobileCache.peek<StockCostItem[]>('profits:inventory') ?? [],
  );
  const [loading, setLoading] = useState(
    () =>
      !mobileCache.peek<InvoiceLite[]>('invoices:list') ||
      !mobileCache.peek<StockCostItem[]>('profits:inventory'),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(40);

  const handleForceRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [inv, stock] = await fetchProfitsBundle(true);
      setInvoices(inv);
      setInventory(stock);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchProfitsBundle(false)
      .then(([inv, stock]) => {
        if (cancelled) return;
        setInvoices(inv);
        setInventory(stock);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const costMap = useMemo(() => {
    const map = new Map<string, number>();
    inventory.forEach((row) => {
      if (row.product?.id) map.set(row.product.id, Number(row.product.costPrice || 0));
    });
    return map;
  }, [inventory]);

  const filtered = useMemo(() => {
    return invoices.filter((inv) => {
      const d = new Date(inv.date);
      if (startDate && d < new Date(startDate)) return false;
      if (endDate && d > new Date(new Date(endDate).setHours(23, 59, 59))) return false;
      return true;
    });
  }, [invoices, startDate, endDate]);

  const visibleInvoices = useMemo(
    () => sliceVisibleItems(filtered, visibleCount),
    [filtered, visibleCount],
  );

  const metrics = useMemo(() => {
    const revenue = filtered.reduce((s, inv) => s + Number(inv.totalAmount), 0);
    const cost = filtered.reduce((s, inv) => {
      return (
        s +
        (inv.items || []).reduce(
          (isum, it) => isum + (costMap.get(it.productId) || 0) * it.quantity,
          0,
        )
      );
    }, 0);
    const profit = revenue - cost;
    const margin = revenue > 0 ? (profit / revenue) * 100 : 0;
    return { revenue, cost, profit, margin };
  }, [filtered, costMap]);

  const handlePrintProfits = () => {
    const html = buildProfitsPrintHtml({
      filtered,
      costMap,
      metrics,
      startDate,
      endDate,
      isAr,
      locale,
    });
    printHtmlDocument(html);
  };

  const hasDateFilter = Boolean(startDate || endDate);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-muted-foreground">
          {filtered.length} {isAr ? 'فاتورة محتسبة' : 'invoices analyzed'}
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrintProfits}
            className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold flex items-center gap-1.5"
          >
            <Printer size={14} className="text-primary" />
            <span>{isAr ? 'طباعة الأرباح' : 'Print'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleForceRefresh()}
            aria-label={isAr ? 'تحديث الأرباح' : 'Refresh profits'}
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center"
          >
            <RefreshCw size={15} className={clsx(refreshing && 'animate-spin text-primary')} />
          </button>
        </div>
      </div>

      <div className="p-3.5 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2.5">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="pf-start" className="text-[11px] font-bold text-muted-foreground">
              {isAr ? 'من تاريخ' : 'From'}
            </label>
            <input
              id="pf-start"
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setVisibleCount(40);
              }}
              className="w-full h-10 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="pf-end" className="text-[11px] font-bold text-muted-foreground">
              {isAr ? 'إلى تاريخ' : 'To'}
            </label>
            <input
              id="pf-end"
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setVisibleCount(40);
              }}
              className="w-full h-10 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
            />
          </div>
        </div>
        {hasDateFilter && (
          <button
            type="button"
            onClick={() => {
              setStartDate('');
              setEndDate('');
              setVisibleCount(40);
            }}
            className="w-full h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-bold text-neutral-600 dark:text-neutral-300 flex items-center justify-center gap-1"
          >
            <X size={13} />
            <span>{isAr ? 'مسح فلتر التاريخ' : 'Clear Dates'}</span>
          </button>
        )}
      </div>

      <section className="p-5 rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-muted-foreground">
              {isAr ? 'صافي الربح التقديري' : 'Estimated Net Profit'}
            </p>
            <p className="text-3xl font-extrabold text-emerald-700 dark:text-emerald-400 m3-num mt-1">
              {formatEgp(metrics.profit, locale)}
            </p>
          </div>
          <span className="text-sm font-extrabold text-primary dark:text-[#FB923C] m3-num flex items-center gap-1">
            <TrendingUp size={16} />
            {metrics.margin.toFixed(1)}%
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-3 border-t border-neutral-100 dark:border-neutral-800 text-xs">
          <div>
            <p className="text-muted-foreground">{isAr ? 'إجمالي المبيعات' : 'Total Revenue'}</p>
            <p className="text-base font-extrabold m3-num mt-0.5">
              {formatEgp(metrics.revenue, locale)}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">{isAr ? 'تكلفة البضاعة' : 'Estimated COGS'}</p>
            <p className="text-base font-extrabold m3-num mt-0.5">
              {formatEgp(metrics.cost, locale)}
            </p>
          </div>
        </div>
      </section>

      <ProfitsInvoicesList
        loading={loading}
        filteredCount={filtered.length}
        visibleInvoices={visibleInvoices}
        costMap={costMap}
        expandedInvoiceId={expandedInvoiceId}
        onToggleInvoice={(id) => setExpandedInvoiceId((prev) => (prev === id ? null : id))}
        onLoadMore={() => setVisibleCount((prev) => prev + 40)}
        isAr={isAr}
        locale={locale}
      />
    </div>
  );
}
