'use client';

import { localizedText } from '@/lib/localized-text';
import React, { useMemo, useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import {
  BarChart3,
  Users,
  Package,
  Loader2,
  RefreshCw,
  Printer,
  X,
  ChevronDown,
  ChevronUp,
  MapPin,
  ShoppingBag,
} from 'lucide-react';
import clsx from 'clsx';
import { formatEgp, formatShortDate, sliceVisibleItems } from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { printHtmlDocument } from '@/components/ui/PrintExport';

interface ProductStat {
  id: string;
  name: string;
  sku: string;
  quantitySold: number;
  revenue: number;
}

interface BuyerStat {
  name: string;
  phone: string;
  address?: string;
  totalSpent: number;
  visitCount: number;
  lastVisit: string | Date;
  purchaseHistory?: { name: string; quantity: number }[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface AnalyticsReports {
  products: ProductStat[];
  buyers: BuyerStat[];
}

const emptyReports: AnalyticsReports = { products: [], buyers: [] };

function fetchAnalyticsReports(startDate: string, endDate: string) {
  const range = startDate && endDate ? new URLSearchParams({ startDate, endDate }).toString() : '';
  return mobileCache.getOrFetch<AnalyticsReports>(
    `analytics:reports:${range}`,
    async () => {
      const query = range ? `?${range}` : '';
      const response = await fetch(`/api/reports/analytics${query}`, {
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) throw new Error('Analytics reports could not be loaded.');
      return response.json();
    },
    { ttlMs: 30_000, tags: [MOBILE_CACHE_TAGS.ANALYTICS, MOBILE_CACHE_TAGS.INVOICES] },
  );
}

function buildProductRowsHtml(products: ProductStat[], locale: string): string {
  return products
    .map(
      (p) => `<tr>
        <td>${escapeHtml(p.name)}</td>
        <td>${escapeHtml(p.sku || '-')}</td>
        <td>${p.quantitySold}</td>
        <td>${escapeHtml(formatEgp(p.revenue, locale))}</td>
      </tr>`,
    )
    .join('');
}

function buildBuyerRowsHtml(buyers: BuyerStat[], locale: string): string {
  return buyers
    .map(
      (b) => `<tr>
        <td>${escapeHtml(b.name)}</td>
        <td>${escapeHtml(b.phone || '-')}</td>
        <td>${b.visitCount}</td>
        <td>${escapeHtml(formatShortDate(b.lastVisit, locale))}</td>
        <td>${escapeHtml(formatEgp(b.totalSpent, locale))}</td>
      </tr>`,
    )
    .join('');
}

function getAnalyticsPrintMeta(tab: 'products' | 'buyers', isAr: boolean) {
  if (tab === 'products') {
    return {
      title: isAr ? 'تقرير أداء الأصناف' : 'Product Sales Analytics',
      headers: `<th>${isAr ? 'الصنف' : 'Product'}</th><th>SKU</th><th>${isAr ? 'الكمية المباعة' : 'Qty Sold'}</th><th>${isAr ? 'صافي الإيراد' : 'Net Revenue'}</th>`,
    };
  }
  return {
    title: isAr ? 'تقرير أكبر المشترين' : 'Top Buyers Analytics',
    headers: `<th>${isAr ? 'العميل' : 'Buyer'}</th><th>${isAr ? 'الهاتف' : 'Phone'}</th><th>${isAr ? 'الطلبات' : 'Orders'}</th><th>${isAr ? 'آخر زيارة' : 'Last Visit'}</th><th>${isAr ? 'إجمالي الإنفاق' : 'Total Spent'}</th>`,
  };
}

function buildAnalyticsPrintHtml(params: {
  tab: 'products' | 'buyers';
  products: ProductStat[];
  buyers: BuyerStat[];
  startDate: string;
  endDate: string;
  isAr: boolean;
  locale: string;
}): string {
  const { tab, products, buyers, startDate, endDate, isAr, locale } = params;
  const dir = isAr ? 'rtl' : 'ltr';
  const align = isAr ? 'right' : 'left';
  const rangeLabel =
    startDate && endDate ? `${startDate} → ${endDate}` : localizedText(isAr, 'كل الفترات', 'All Time');
  const { title, headers } = getAnalyticsPrintMeta(tab, isAr);
  const tableRows =
    tab === 'products' ? buildProductRowsHtml(products, locale) : buildBuyerRowsHtml(buyers, locale);
  const periodLbl = isAr ? 'الفترة:' : 'Period:';

  return `<html dir="${dir}">
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(title)}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; padding: 28px; color: #111; direction: ${dir}; }
        h1 { margin: 0 0 6px; font-size: 20px; border-bottom: 2px solid #EA580C; padding-bottom: 8px; }
        .meta { color: #555; font-size: 12px; margin-bottom: 18px; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: ${align}; }
        th { background: #f4f4f5; font-weight: 700; }
      </style>
    </head>
    <body>
      <h1>ZONE ERP — ${escapeHtml(title)}</h1>
      <div class="meta">${periodLbl} ${escapeHtml(rangeLabel)} · ${escapeHtml(new Date().toLocaleString(locale))}</div>
      <table>
        <thead><tr>${headers}</tr></thead>
        <tbody>${tableRows}</tbody>
      </table>
    </body>
  </html>`;
}

function AnalyticsDateFilters({
  startDate,
  endDate,
  isAr,
  onStartChange,
  onEndChange,
  onClear,
}: {
  startDate: string;
  endDate: string;
  isAr: boolean;
  onStartChange: (v: string) => void;
  onEndChange: (v: string) => void;
  onClear: () => void;
}) {
  const hasDateFilter = Boolean(startDate || endDate);

  function handleOnStartChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onStartChange(e.target.value);
  }
  function handleOnEndChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onEndChange(e.target.value);
  }
  return (
    <div className="p-3.5 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2.5">
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label htmlFor="an-start" className="text-sm font-bold text-muted-foreground">
            {isAr ? 'من تاريخ' : 'From'}
          </label>
          <div className="relative">
            <input
              id="an-start"
              type="date"
              value={startDate}
              onChange={handleOnStartChange}
              dir="ltr"
              className="peer w-full h-12 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
            />
            {isAr && !startDate && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-1 left-1 right-8 flex items-center justify-center rounded-lg bg-[#F8F9FA] text-sm text-muted-foreground peer-focus:hidden dark:bg-[#0F1115]"
              >
                اختر التاريخ
              </span>
            )}
          </div>
        </div>
        <div className="space-y-1">
          <label htmlFor="an-end" className="text-sm font-bold text-muted-foreground">
            {isAr ? 'إلى تاريخ' : 'To'}
          </label>
          <div className="relative">
            <input
              id="an-end"
              type="date"
              value={endDate}
              onChange={handleOnEndChange}
              dir="ltr"
              className="peer w-full h-12 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
            />
            {isAr && !endDate && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-1 left-1 right-8 flex items-center justify-center rounded-lg bg-[#F8F9FA] text-sm text-muted-foreground peer-focus:hidden dark:bg-[#0F1115]"
              >
                اختر التاريخ
              </span>
            )}
          </div>
        </div>
      </div>
      {hasDateFilter && (
        <button
          type="button"
          onClick={onClear}
          className="w-full h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-sm font-bold text-neutral-600 dark:text-neutral-300 flex items-center justify-center gap-1"
        >
          <X size={13} />
          <span>{isAr ? 'مسح فلتر التاريخ' : 'Clear Dates'}</span>
        </button>
      )}
    </div>
  );
}

function AnalyticsProductsList({
  products,
  visibleCount,
  maxRevenue,
  totalProductRevenue,
  isAr,
  locale,
  onLoadMore,
}: {
  products: ProductStat[];
  visibleCount: number;
  maxRevenue: number;
  totalProductRevenue: number;
  isAr: boolean;
  locale: string;
  onLoadMore: () => void;
}) {
  const visible = useMemo(() => sliceVisibleItems(products, visibleCount), [products, visibleCount]);

  if (products.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground bg-white dark:bg-[#181B21] rounded-2xl border border-neutral-200 dark:border-neutral-800">
        {isAr ? 'لا توجد مبيعات في هذه الفترة.' : 'No product sales in this period.'}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
        <span className="text-sm font-bold text-muted-foreground">
          {isAr ? 'صافي مبيعات الأصناف' : 'Net Product Revenue'}
        </span>
        <span className="text-base font-extrabold text-primary dark:text-[#FB923C] m3-num">
          {formatEgp(totalProductRevenue, locale)}
        </span>
      </div>

      {visible.items.map((p) => {
        const barWidth = Math.max(4, Math.round((Math.max(0, p.revenue) / maxRevenue) * 100));
        const sharePct = totalProductRevenue > 0 ? ((p.revenue / totalProductRevenue) * 100).toFixed(1) : '0.0';
        function getStyle() {
          return { width: `${barWidth}%` };
        }
        return (
          <div
            key={p.id}
            className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2"
          >
            <div className="space-y-1 border-b border-border pb-3">
              <p className="text-base font-bold wrap-anywhere">
                <bdi>{p.name}</bdi>
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                {p.sku && <bdi className="font-mono wrap-anywhere">{p.sku}</bdi>}
                <span>
                  {isAr ? 'الكمية' : 'Quantity'} · {p.quantitySold.toLocaleString(locale)}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <bdi className="m3-num text-lg font-bold">{formatEgp(p.revenue, locale)}</bdi>
              <span className="text-sm text-muted-foreground">
                {isAr ? 'من الإجمالي' : 'Share'}{' '}
                <bdi dir="ltr" className="font-bold text-foreground">
                  {sharePct}%
                </bdi>
              </span>
            </div>
            <div className="h-2 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
              <div style={getStyle()} className="h-full rounded-full bg-brand" />
            </div>
          </div>
        );
      })}

      {visible.hasMore && (
        <button
          type="button"
          onClick={onLoadMore}
          className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-sm font-bold text-primary dark:text-[#FB923C]"
        >
          {isAr
            ? `عرض المزيد (${visible.remainingCount} صنف متبقي)`
            : `Load more (${visible.remainingCount} remaining)`}
        </button>
      )}
    </div>
  );
}

function BuyerHistoryCard({
  buyer,
  itemKey,
  isOpen,
  isAr,
  locale,
  onToggle,
}: {
  buyer: BuyerStat;
  itemKey: string;
  isOpen: boolean;
  isAr: boolean;
  locale: string;
  onToggle: (k: string) => void;
}) {
  const history = buyer.purchaseHistory || [];

  function handleOnToggle() {
    return onToggle(itemKey);
  }
  return (
    <div className="cv-auto rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 overflow-hidden">
      <button
        type="button"
        onClick={handleOnToggle}
        className="w-full p-4 flex items-center justify-between gap-3 text-start"
      >
        <div className="min-w-0">
          <p className="text-sm font-bold truncate">{buyer.name}</p>
          <p className="text-sm text-muted-foreground mt-0.5">
            {buyer.visitCount} {isAr ? 'فواتير' : 'orders'} · {formatShortDate(buyer.lastVisit, locale)}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="text-end">
            <p className="text-sm font-extrabold m3-num">{formatEgp(buyer.totalSpent, locale)}</p>
            <p className="text-sm text-muted-foreground m3-mono">{buyer.phone || '—'}</p>
          </div>
          {isOpen ? (
            <ChevronUp size={16} className="text-muted-foreground" />
          ) : (
            <ChevronDown size={16} className="text-muted-foreground" />
          )}
        </div>
      </button>

      {isOpen && (
        <div className="px-4 pb-4 pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-2.5 bg-neutral-50/70 dark:bg-[#0F1115]/50">
          {buyer.address && (
            <div className="flex items-center gap-1.5 text-sm text-neutral-600 dark:text-neutral-300">
              <MapPin size={13} className="text-primary shrink-0" />
              <span>{buyer.address}</span>
            </div>
          )}
          <div className="space-y-1.5">
            <p className="text-sm font-bold text-muted-foreground flex items-center gap-1">
              <ShoppingBag size={12} />
              <span>{isAr ? 'سجل الأصناف المشتراة' : 'Purchased Items History'}</span>
            </p>
            {history.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {isAr ? 'لا توجد تفاصيل أصناف.' : 'No itemized purchases recorded.'}
              </p>
            ) : (
              <div className="space-y-1">
                {history.map((item, i) => (
                  <div
                    key={`${item.name}-${i}`}
                    className="flex items-center justify-between text-sm py-1 px-2.5 rounded-lg bg-white dark:bg-[#181B21] border border-neutral-100 dark:border-neutral-800"
                  >
                    <span className="truncate font-medium">{item.name}</span>
                    <span className="font-bold text-primary m3-num shrink-0 ms-2">×{item.quantity}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AnalyticsBuyersList({
  buyers,
  visibleCount,
  expandedBuyer,
  isAr,
  locale,
  onToggleBuyer,
  onLoadMore,
}: {
  buyers: BuyerStat[];
  visibleCount: number;
  expandedBuyer: string | null;
  isAr: boolean;
  locale: string;
  onToggleBuyer: (k: string) => void;
  onLoadMore: () => void;
}) {
  const visible = useMemo(() => sliceVisibleItems(buyers, visibleCount), [buyers, visibleCount]);

  if (buyers.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground bg-white dark:bg-[#181B21] rounded-2xl border border-neutral-200 dark:border-neutral-800">
        {isAr ? 'لا توجد بيانات عملاء في هذه الفترة.' : 'No buyer activity in this period.'}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {visible.items.map((b, idx) => {
        const key = `${b.name}-${idx}`;
        return (
          <BuyerHistoryCard
            key={key}
            buyer={b}
            itemKey={key}
            isOpen={expandedBuyer === key}
            isAr={isAr}
            locale={locale}
            onToggle={onToggleBuyer}
          />
        );
      })}
      {visible.hasMore && (
        <button
          type="button"
          onClick={onLoadMore}
          className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-sm font-bold text-primary dark:text-[#FB923C]"
        >
          {isAr
            ? `عرض المزيد (${visible.remainingCount} عميل متبقي)`
            : `Load more (${visible.remainingCount} remaining)`}
        </button>
      )}
    </div>
  );
}

function getAnalyticsSummaryText(params: {
  tab: 'products' | 'buyers';
  productsCount: number;
  totalUnitsSold: number;
  buyersCount: number;
  isAr: boolean;
}): string {
  const { tab, productsCount, totalUnitsSold, buyersCount, isAr } = params;
  if (tab === 'products') {
    return `${productsCount} ${isAr ? 'صنف' : 'products'} · ${totalUnitsSold} ${isAr ? 'وحدة' : 'units'}`;
  }
  return `${buyersCount} ${isAr ? 'عميل' : 'buyers'}`;
}

function AnalyticsTabSwitch({
  tab,
  isAr,
  onSelect,
}: {
  tab: 'products' | 'buyers';
  isAr: boolean;
  onSelect: (t: 'products' | 'buyers') => void;
}) {
  function handleProductsChange() {
    return onSelect('products');
  }
  function handleBuyersChange() {
    return onSelect('buyers');
  }
  return (
    <div className="grid grid-cols-2 p-1 rounded-2xl bg-neutral-200/75 dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800">
      <button
        type="button"
        onClick={handleProductsChange}
        className={clsx(
          'min-h-[44px] rounded-xl text-sm font-bold flex items-center justify-center gap-1.5',
          tab === 'products'
            ? 'bg-white dark:bg-brand text-neutral-900 dark:text-white shadow-xs'
            : 'text-neutral-600 dark:text-neutral-300',
        )}
      >
        <Package size={15} />
        <span>{isAr ? 'أداء الأصناف' : 'Top Products'}</span>
      </button>
      <button
        type="button"
        onClick={handleBuyersChange}
        className={clsx(
          'min-h-[44px] rounded-xl text-sm font-bold flex items-center justify-center gap-1.5',
          tab === 'buyers'
            ? 'bg-white dark:bg-brand text-neutral-900 dark:text-white shadow-xs'
            : 'text-neutral-600 dark:text-neutral-300',
        )}
      >
        <Users size={15} />
        <span>{isAr ? 'أكبر المشترين' : 'Top Buyers'}</span>
      </button>
    </div>
  );
}

export default function MobileAnalyticsPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';

  const [tab, setTab] = useState<'products' | 'buyers'>('products');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const queryKey = `${startDate}:${endDate}`;

  const [attempt, setAttempt] = useState(0);
  const loadKey = `${queryKey}:${attempt}`;
  const [results, setResults] = useState<{ key: string; reports: AnalyticsReports | null }>();
  const [expandedBuyer, setExpandedBuyer] = useState<string | null>(null);
  const [visibleProductsCount, setVisibleProductsCount] = useState(40);
  const [visibleBuyersCount, setVisibleBuyersCount] = useState(40);

  useEffect(() => {
    let cancelled = false;
    fetchAnalyticsReports(startDate, endDate).then(
      (reports) => {
        if (!cancelled) setResults({ key: loadKey, reports });
      },
      () => {
        if (!cancelled) setResults({ key: loadKey, reports: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [startDate, endDate, loadKey]);

  const loading = results?.key !== loadKey;
  const loadFailed = !loading && results.reports === null;
  const { products, buyers } = (!loading && results.reports) || emptyReports;

  function handleRefresh() {
    mobileCache.invalidateTags([MOBILE_CACHE_TAGS.ANALYTICS]);
    setAttempt((count) => count + 1);
  }

  const maxRevenue = useMemo(() => Math.max(1, ...products.map((p) => Math.max(0, p.revenue))), [products]);
  const totalProductRevenue = useMemo(() => products.reduce((s, p) => s + Number(p.revenue || 0), 0), [products]);
  const totalUnitsSold = useMemo(() => products.reduce((s, p) => s + Number(p.quantitySold || 0), 0), [products]);

  function handlePrintReport() {
    printHtmlDocument(buildAnalyticsPrintHtml({ tab, products, buyers, startDate, endDate, isAr, locale }));
  }

  const summaryText = getAnalyticsSummaryText({
    tab,
    productsCount: products.length,
    totalUnitsSold,
    buyersCount: buyers.length,
    isAr,
  });

  function handleAnalyticsDateFiltersClear() {
    setStartDate('');
    setEndDate('');
  }
  function handleSetVisibleProductsCount() {
    return setVisibleProductsCount((prev) => prev + 40);
  }
  function handleSetExpandedBuyer(k: string) {
    return setExpandedBuyer((prev) => (prev === k ? null : k));
  }
  function handleSetVisibleBuyersCount() {
    return setVisibleBuyersCount((prev) => prev + 40);
  }
  function resolveTab() {
    if (tab === 'products')
      return (
        <AnalyticsProductsList
          products={products}
          visibleCount={visibleProductsCount}
          maxRevenue={maxRevenue}
          totalProductRevenue={totalProductRevenue}
          isAr={isAr}
          locale={locale}
          onLoadMore={handleSetVisibleProductsCount}
        />
      );
    return (
      <AnalyticsBuyersList
        buyers={buyers}
        visibleCount={visibleBuyersCount}
        expandedBuyer={expandedBuyer}
        isAr={isAr}
        locale={locale}
        onToggleBuyer={handleSetExpandedBuyer}
        onLoadMore={handleSetVisibleBuyersCount}
      />
    );
  }
  function resolveLoadFailed() {
    if (loadFailed)
      return (
        <div className="rounded-2xl border border-neutral-300 bg-white p-4 dark:border-neutral-700 dark:bg-[#181B21]">
          <p role="alert">{isAr ? 'تعذر تحميل التحليلات.' : 'Analytics could not be loaded.'}</p>
          <button type="button" onClick={handleRefresh} className="mt-2 min-h-11 font-semibold underline">
            {isAr ? 'إعادة المحاولة' : 'Try again'}
          </button>
        </div>
      );
    return resolveTab();
  }
  return (
    <div className="workspace-content space-y-4">
      <AnalyticsToolbar
        summaryText={summaryText}
        loading={loading}
        loadFailed={loadFailed}
        isAr={isAr}
        handlePrintReport={handlePrintReport}
        handleRefresh={handleRefresh}
      />

      <AnalyticsDateFilters
        startDate={startDate}
        endDate={endDate}
        isAr={isAr}
        onStartChange={setStartDate}
        onEndChange={setEndDate}
        onClear={handleAnalyticsDateFiltersClear}
      />

      <AnalyticsTabSwitch tab={tab} isAr={isAr} onSelect={setTab} />

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 size={24} className="animate-spin text-primary" />
        </div>
      ) : (
        resolveLoadFailed()
      )}

      {!loading && !loadFailed && (
        <p className="text-center text-base font-medium text-foreground flex items-center justify-center gap-2">
          <BarChart3 size={18} className="text-primary dark:text-orange-400" />
          <span>{isAr ? 'الأرقام صافية بعد خصم المرتجعات' : 'Figures reflect net sales after refunds'}</span>
        </p>
      )}
    </div>
  );
}

function AnalyticsToolbar({
  summaryText,
  loading,
  loadFailed,
  isAr,
  handlePrintReport,
  handleRefresh,
}: {
  summaryText: string;
  loading: boolean;
  loadFailed: boolean;
  isAr: boolean;
  handlePrintReport: () => void;
  handleRefresh: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="text-sm font-bold text-foreground">{summaryText}</div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handlePrintReport}
          disabled={loading || loadFailed}
          className="min-h-[44px] px-3 rounded-xl bg-brand text-white text-sm font-bold flex items-center gap-1.5 disabled:opacity-60"
        >
          <Printer size={17} aria-hidden />
          <span>{isAr ? 'طباعة التقرير' : 'Print'}</span>
        </button>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
          aria-label={isAr ? 'تحديث التحليلات' : 'Refresh analytics'}
          className="min-h-[44px] px-2.5 rounded-xl hover:bg-secondary flex items-center justify-center gap-1.5 text-sm font-semibold"
        >
          <RefreshCw size={16} className={clsx(loading && 'animate-spin text-primary')} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>
    </div>
  );
}
