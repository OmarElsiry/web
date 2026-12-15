'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import { Link } from '@/i18n/routing';
import { Loader2, UserCheck, RefreshCw, Printer, ExternalLink } from 'lucide-react';
import clsx from 'clsx';
import { getStaffList, getStaffSalesDetail } from '@/app/actions/staff';
import { formatEgp, formatShortDate, sliceVisibleItems } from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { printHtmlDocument } from '@/components/ui/PrintExport';

type PeriodKey = 'day' | 'week' | 'month' | '2months' | '6months' | 'all';

interface StaffRow {
  id: string;
  name: string | null;
  username: string;
  role: string;
}

interface StaffDetail {
  totalSales: number;
  totalTransactions: number;
  invoices: {
    id: string;
    date: string | Date;
    totalAmount: number | string;
    customerName?: string | null;
    paymentMethod: string;
  }[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STAFF_PERIODS: { id: PeriodKey; ar: string; en: string }[] = [
  { id: 'day', ar: 'اليوم', en: 'Today' },
  { id: 'week', ar: 'أسبوع', en: 'Week' },
  { id: 'month', ar: 'شهر', en: 'Month' },
  { id: '2months', ar: 'شهرين', en: '2M' },
  { id: '6months', ar: '6 شهور', en: '6M' },
  { id: 'all', ar: 'الكل', en: 'All' },
];

async function fetchStaffSalesDetailCached(
  userId: string,
  activePeriod: PeriodKey,
  force: boolean,
): Promise<StaffDetail> {
  const key = `staff:sales:${userId}:${activePeriod}`;
  return mobileCache.getOrFetch(
    key,
    async () => {
      const raw = await getStaffSalesDetail(userId, activePeriod);
      return {
        totalSales: Number(raw.totalSales),
        totalTransactions: raw.totalTransactions,
        invoices: raw.invoices.map((inv) => ({
          id: inv.id,
          date: inv.date,
          totalAmount: Number(inv.totalAmount),
          customerName: inv.customerName,
          paymentMethod: inv.paymentMethod,
        })),
      } as StaffDetail;
    },
    { ttlMs: 25_000, tags: [MOBILE_CACHE_TAGS.STAFF, MOBILE_CACHE_TAGS.INVOICES], force },
  );
}

function buildStaffReportHtml({
  detail,
  memberName,
  periodLabel,
  isAr,
  locale,
}: {
  detail: StaffDetail;
  memberName: string;
  periodLabel: string;
  isAr: boolean;
  locale: string;
}): string {
  const dir = isAr ? 'rtl' : 'ltr';
  const walkInLabel = isAr ? 'عميل نقدي' : 'Walk-in';
  const rows = detail.invoices
    .map(
      (inv) => `<tr>
        <td>#${escapeHtml(inv.id.slice(0, 8))}</td>
        <td>${escapeHtml(formatShortDate(inv.date, locale))}</td>
        <td>${escapeHtml(inv.customerName || walkInLabel)}</td>
        <td>${escapeHtml(inv.paymentMethod)}</td>
        <td>${escapeHtml(formatEgp(Number(inv.totalAmount), locale))}</td>
      </tr>`,
    )
    .join('');

  return `<html dir="${dir}">
    <head>
      <meta charset="utf-8" />
      <title>${isAr ? 'تقرير مبيعات الموظف' : 'Staff Sales Report'}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; padding: 28px; color: #111; direction: ${dir}; }
        h1 { margin: 0 0 6px; font-size: 20px; border-bottom: 2px solid #EA580C; padding-bottom: 8px; }
        .meta { color: #555; font-size: 12px; margin-bottom: 16px; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: ${isAr ? 'right' : 'left'}; }
        th { background: #f4f4f5; font-weight: 700; }
      </style>
    </head>
    <body>
      <h1>ZONE ERP — ${escapeHtml(memberName)}</h1>
      <div class="meta">
        ${isAr ? 'الفترة:' : 'Period:'} ${escapeHtml(periodLabel)} ·
        ${isAr ? 'الإجمالي:' : 'Total:'} ${escapeHtml(formatEgp(detail.totalSales, locale))} (${detail.totalTransactions} ${isAr ? 'فاتورة' : 'invoices'})
      </div>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>${isAr ? 'التاريخ' : 'Date'}</th>
            <th>${isAr ? 'العميل' : 'Customer'}</th>
            <th>${isAr ? 'الدفع' : 'Payment'}</th>
            <th>${isAr ? 'الإجمالي' : 'Total'}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </body>
  </html>`;
}

function StaffSalesDetailSection({
  loading,
  detail,
  visibleInvoices,
  isAr,
  locale,
  onLoadMore,
}: {
  loading: boolean;
  detail: StaffDetail | null;
  visibleInvoices: { items: StaffDetail['invoices']; hasMore: boolean; remainingCount: number };
  isAr: boolean;
  locale: string;
  onLoadMore: () => void;
}) {
  if (loading) {
    return (
      <div className="py-12 flex justify-center">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    );
  }
  if (!detail) return null;

  return (
    <>
      <section className="p-5 rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
        <div>
          <p className="text-xs text-muted-foreground">{isAr ? 'إجمالي المبيعات' : 'Total Sales'}</p>
          <p className="text-2xl font-extrabold m3-num mt-1">{formatEgp(detail.totalSales, locale)}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {detail.totalTransactions} {isAr ? 'فاتورة' : 'invoices'}
          </p>
        </div>
        <UserCheck size={24} className="text-primary" />
      </section>

      <div className="space-y-2">
        {detail.invoices.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground bg-white dark:bg-[#181B21] rounded-2xl border border-neutral-200 dark:border-neutral-800">
            {isAr ? 'لا توجد فواتير لهذا الموظف في هذه الفترة.' : 'No invoices in this period.'}
          </div>
        ) : (
          <>
            {visibleInvoices.items.map((inv) => (
              <div
                key={inv.id}
                className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">
                    {inv.customerName || (isAr ? 'عميل نقدي' : 'Walk-in')}
                  </p>
                  <p className="text-muted-foreground mt-0.5">
                    <span className="m3-mono">#{inv.id.slice(0, 8)}</span> · {inv.paymentMethod} ·{' '}
                    {formatShortDate(inv.date, locale)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-extrabold m3-num">
                    {formatEgp(Number(inv.totalAmount), locale)}
                  </span>
                  <Link
                    href={`/invoices/${inv.id}/print`}
                    aria-label={isAr ? 'طباعة الفاتورة' : 'Print invoice'}
                    className="size-11 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-600 dark:text-neutral-300"
                  >
                    <ExternalLink size={14} />
                  </Link>
                </div>
              </div>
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
          </>
        )}
      </div>
    </>
  );
}

export default function MobileStaffSalesPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';

  const [staff, setStaff] = useState<StaffRow[]>(() => mobileCache.peek<StaffRow[]>('staff:list') ?? []);
  const [selectedId, setSelectedId] = useState<string>(() => {
    const cached = mobileCache.peek<StaffRow[]>('staff:list');
    return cached?.[0]?.id ?? '';
  });
  const [period, setPeriod] = useState<PeriodKey>('month');
  const detailKey = selectedId ? `staff:sales:${selectedId}:${period}` : '';
  const [detail, setDetail] = useState<StaffDetail | null>(() => {
    const cached = mobileCache.peek<StaffRow[]>('staff:list');
    const firstId = cached?.[0]?.id;
    return firstId ? (mobileCache.peek<StaffDetail>(`staff:sales:${firstId}:month`) ?? null) : null;
  });
  const [loadedKey, setLoadedKey] = useState<string | null>(() => {
    const cached = mobileCache.peek<StaffRow[]>('staff:list');
    const firstId = cached?.[0]?.id;
    if (!firstId) return null;
    const firstKey = `staff:sales:${firstId}:month`;
    return mobileCache.peek<StaffDetail>(firstKey) ? firstKey : null;
  });
  const [staffLoaded, setStaffLoaded] = useState(() => Boolean(mobileCache.peek<StaffRow[]>('staff:list')));
  const [refreshing, setRefreshing] = useState(false);
  const [visibleCount, setVisibleCount] = useState(40);

  useEffect(() => {
    let cancelled = false;
    mobileCache
      .getOrFetch('staff:list', async () => (await getStaffList()) as StaffRow[], {
        ttlMs: 45_000,
        tags: [MOBILE_CACHE_TAGS.STAFF, MOBILE_CACHE_TAGS.USERS],
      })
      .then((rows) => {
        if (cancelled) return;
        setStaff(rows);
        setSelectedId((prev) => prev || rows[0]?.id || '');
        setStaffLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setStaffLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    fetchStaffSalesDetailCached(selectedId, period, false)
      .then((res) => {
        if (cancelled) return;
        setDetail(res);
        setLoadedKey(detailKey);
      })
      .catch(() => {
        if (!cancelled) setLoadedKey(detailKey);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, period, detailKey]);

  const handleForceRefresh = useCallback(async () => {
    if (!selectedId) return;
    setRefreshing(true);
    try {
      const res = await fetchStaffSalesDetailCached(selectedId, period, true);
      setDetail(res);
      setLoadedKey(detailKey);
    } finally {
      setRefreshing(false);
    }
  }, [selectedId, period, detailKey]);

  const loading = !staffLoaded || (Boolean(selectedId) && loadedKey !== detailKey && !mobileCache.peek(detailKey));

  const activeStaff = useMemo(() => staff.find((s) => s.id === selectedId), [staff, selectedId]);
  const activePeriodLabel = STAFF_PERIODS.find((p) => p.id === period);

  const visibleInvoices = useMemo(
    () => sliceVisibleItems(detail?.invoices || [], visibleCount),
    [detail?.invoices, visibleCount],
  );

  function handlePrintStaffReport() {
    if (!detail) return;
    const html = buildStaffReportHtml({
      detail,
      memberName: activeStaff?.name || activeStaff?.username || '-',
      periodLabel: isAr ? activePeriodLabel?.ar || '' : activePeriodLabel?.en || '',
      isAr,
      locale,
    });
    printHtmlDocument(html);
  }

  function triggerForceRefresh() {
    return void handleForceRefresh();
  }
  function handleSelectChange(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    setSelectedId(e.target.value);
    setVisibleCount(40);
  }
  function handleSetVisibleCount() {
    return setVisibleCount((prev) => prev + 40);
  }
  return (
    <div className="workspace-content space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="m-staff-select" className="text-xs font-bold text-muted-foreground">
            {isAr ? 'اختر الموظف / المندوب' : 'Select Staff Member'}
          </label>
          <div className="flex items-center gap-1.5">
            {detail && (
              <button
                type="button"
                onClick={handlePrintStaffReport}
                className="min-h-11 px-3 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold flex items-center gap-1.5"
              >
                <Printer size={17} className="text-primary" />
                <span>{isAr ? 'طباعة' : 'Print'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={triggerForceRefresh}
              aria-label={isAr ? 'تحديث مبيعات الموظف' : 'Refresh staff sales'}
              className="size-11 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center"
            >
              <RefreshCw size={18} className={clsx(refreshing && 'animate-spin text-primary')} />
            </button>
          </div>
        </div>
        <select
          id="m-staff-select"
          value={selectedId}
          onChange={handleSelectChange}
          className="w-full h-12 px-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-sm font-bold"
        >
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name || s.username} ({s.role})
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {STAFF_PERIODS.map((p) => {
          function selectPeriod() {
            setPeriod(p.id);
            setVisibleCount(40);
          }
          return (
            <button
              key={p.id}
              type="button"
              onClick={selectPeriod}
              className={clsx(
                'min-h-[44px] px-2 rounded-xl text-sm font-bold whitespace-nowrap shrink-0',
                period === p.id
                  ? 'bg-brand text-white'
                  : 'bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300',
              )}
            >
              {isAr ? p.ar : p.en}
            </button>
          );
        })}
      </div>

      <StaffSalesDetailSection
        loading={loading}
        detail={detail}
        visibleInvoices={visibleInvoices}
        isAr={isAr}
        locale={locale}
        onLoadMore={handleSetVisibleCount}
      />
    </div>
  );
}
