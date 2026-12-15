'use client';

import clsx from 'clsx';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from '@/i18n/routing';
import { useLocale } from 'next-intl';
import {
  ShoppingBag,
  RefreshCcw,
  ClipboardCheck,
  Download,
  TrendingUp,
  Package,
  Truck,
  Wallet,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  ArrowUpRight,
  ScrollText,
  FileDown,
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { getDashboardStats } from '@/app/actions/dashboard';
import { getDebts } from '@/app/actions/debts';
import { getAuditLogs } from '@/app/actions/audit';
import { formatEgp, formatShortDate } from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { canViewInventoryReport } from '@/lib/permissions';
import { useMobileSession } from '@/components/mobile/MobileShell';

interface DashboardData {
  revenue: number;
  activeInventory: number;
  salesToday: number;
  activeVehicles: number;
  weeklyData: { day: string; amount: number }[];
  recentSales: {
    id: string;
    date: string | Date;
    totalAmount: number;
    paymentMethod: string;
    customerName?: string | null;
    user?: { name: string | null; username: string } | null;
    items: { id: string; quantity: number }[];
  }[];
}

interface DebtSummaryCache {
  totalClientDebt: number;
  debtorCount: number;
}

interface RecentAuditLog {
  id: string;
  action: string;
  details?: string | null;
  status: boolean;
  timestamp: string | Date;
  user?: { name: string | null; username: string; role: string } | null;
}

const EMPTY_WEEKLY_DATA: DashboardData['weeklyData'] = [];
const EMPTY_RECENT_SALES: DashboardData['recentSales'] = [];

const AR_DAY_MAP: Record<string, string> = {
  Mon: 'الاثنين',
  Tue: 'الثلاثاء',
  Wed: 'الأربعاء',
  Thu: 'الخميس',
  Fri: 'الجمعة',
  Sat: 'السبت',
  Sun: 'الأحد',
};

async function fetchDashboardBundle(canViewLogs: boolean, force: boolean) {
  const [dash, debtSummary, logsList] = await Promise.all([
    mobileCache.getOrFetch<DashboardData>(
      'dashboard:stats',
      async () => (await getDashboardStats()) as DashboardData,
      { ttlMs: 25_000, tags: [MOBILE_CACHE_TAGS.DASHBOARD], force },
    ),
    mobileCache.getOrFetch<DebtSummaryCache>(
      'dashboard:debts',
      async () => {
        const debts = await getDebts().catch(() => ({ success: false as const }));
        if (debts && debts.success && 'clientDebts' in debts) {
          return {
            totalClientDebt: debts.clientDebts.reduce((acc, c) => acc + c.balance, 0),
            debtorCount: debts.clientDebts.length,
          };
        }
        return { totalClientDebt: 0, debtorCount: 0 };
      },
      { ttlMs: 30_000, tags: [MOBILE_CACHE_TAGS.DEBTS, MOBILE_CACHE_TAGS.CUSTOMERS], force },
    ),
    canViewLogs
      ? mobileCache.getOrFetch<RecentAuditLog[]>(
          'dashboard:logs',
          async () => {
            const res = await getAuditLogs(1, 4).catch(() => ({ success: false as const }));
            if (res && res.success && 'logs' in res && res.logs) {
              return res.logs as RecentAuditLog[];
            }
            return [];
          },
          { ttlMs: 20_000, tags: [MOBILE_CACHE_TAGS.LOGS], force },
        )
      : Promise.resolve([] as RecentAuditLog[]),
  ]);
  return { dash, debtSummary, logsList };
}

export default function MobileDashboardPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const { user, permissions } = useMobileSession();

  const cachedDash = mobileCache.peek<DashboardData>('dashboard:stats');
  const cachedDebts = mobileCache.peek<DebtSummaryCache>('dashboard:debts');
  const cachedLogs = mobileCache.peek<RecentAuditLog[]>('dashboard:logs');

  const [stats, setStats] = useState<DashboardData | null>(cachedDash ?? null);
  const [totalClientDebt, setTotalClientDebt] = useState<number>(cachedDebts?.totalClientDebt ?? 0);
  const [debtorCount, setDebtorCount] = useState<number>(cachedDebts?.debtorCount ?? 0);
  const [recentLogs, setRecentLogs] = useState<RecentAuditLog[]>(cachedLogs ?? []);
  const [loading, setLoading] = useState(!cachedDash);
  const [refreshing, setRefreshing] = useState(false);

  const canPerm = useCallback(
    (p: string) => user?.role === 'ROOT' || permissions.includes(p),
    [user?.role, permissions],
  );
  const canViewLogs = canPerm('logs');

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const { dash, debtSummary, logsList } = await fetchDashboardBundle(canViewLogs, true);
      setStats(dash);
      setTotalClientDebt(debtSummary.totalClientDebt);
      setDebtorCount(debtSummary.debtorCount);
      setRecentLogs(logsList);
    } catch {
      // Keep graceful state
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canViewLogs]);

  useEffect(() => {
    let cancelled = false;
    fetchDashboardBundle(canViewLogs, true)
      .then(({ dash, debtSummary, logsList }) => {
        if (cancelled) return;
        setStats(dash);
        setTotalClientDebt(debtSummary.totalClientDebt);
        setDebtorCount(debtSummary.debtorCount);
        setRecentLogs(logsList);
      })
      .catch(() => {
        // Keep graceful empty state
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canViewLogs]);

  const quickActions = useMemo(
    () =>
      [
        {
          href: '/m/invoices?tab=refunds',
          icon: RefreshCcw,
          labelAr: 'مرتجع',
          labelEn: 'Refund',
          allowed: canPerm('invoices'),
        },
        {
          href: '/m/inventory?tab=stocktake',
          icon: ClipboardCheck,
          labelAr: 'جرد سريع',
          labelEn: 'Stocktake',
          allowed: canPerm('stocktake'),
        },
        {
          href: '/m/inventory?tab=movements&sub=incoming',
          icon: Download,
          labelAr: 'وارد مخزن',
          labelEn: 'Incoming',
          allowed: canPerm('movements'),
        },
      ].filter((a) => a.allowed),
    [canPerm],
  );

  function triggerRefresh() {
    return void handleRefresh();
  }
  return (
    <div className="workspace-content space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground dark:text-neutral-400">
            {isAr ? 'مرحباً بعودتك' : 'Welcome back'}
            {user?.role ? ` · ${user.role}` : ''}
          </p>
          <h2 className="text-lg font-extrabold text-neutral-900 dark:text-neutral-50 truncate">
            {user?.name || user?.username || (isAr ? 'فريق ZONE' : 'ZONE Team')}
          </h2>
        </div>
        <button
          type="button"
          onClick={triggerRefresh}
          disabled={refreshing}
          aria-label={isAr ? 'تحديث البيانات' : 'Refresh data'}
          className="min-h-[44px] min-w-[44px] flex items-center gap-2 px-3 text-sm font-semibold justify-center rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors shrink-0"
        >
          <RotateCw size={16} className={refreshing ? 'animate-spin' : ''} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      <section className="rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-muted-foreground dark:text-neutral-400">
              {isAr ? 'صافي مبيعات اليوم' : "Today's Net Sales"}
            </p>
            {loading ? (
              <div className="h-8 w-36 rounded-xl bg-neutral-200 dark:bg-neutral-800 mt-1.5" />
            ) : (
              <p className="text-2xl font-extrabold text-neutral-900 dark:text-neutral-50 m3-num mt-1">
                {formatEgp(stats?.salesToday || 0, locale)}
              </p>
            )}
            <p className="text-xs text-muted-foreground dark:text-neutral-400 mt-1">
              {isAr ? 'إجمالي الإيرادات:' : 'Cumulative net revenue:'}{' '}
              <span className="whitespace-nowrap font-bold text-neutral-800 dark:text-neutral-200 m3-num">
                {formatEgp(stats?.revenue || 0, locale)}
              </span>
            </p>
          </div>
          {canPerm('sales') && (
            <Link
              href={'/m/sales'}
              className="min-h-[44px] px-3.5 rounded-xl bg-brand hover:bg-brand-hover text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98] transition-transform"
            >
              <ShoppingBag size={16} />
              <span>{isAr ? 'بيع جديد' : 'New sale'}</span>
            </Link>
          )}
        </div>
      </section>

      {quickActions.length > 0 && (
        <section aria-label={isAr ? 'إجراءات سريعة' : 'Quick actions'}>
          <div className="grid grid-cols-3 gap-2">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  className="min-h-[64px] p-2 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex flex-col items-center justify-center gap-1 text-center active:scale-[0.97] transition-transform"
                >
                  <span className="w-8 h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 flex items-center justify-center">
                    <Icon size={16} />
                  </span>
                  <span className="text-[11px] font-bold text-neutral-800 dark:text-neutral-200 leading-tight">
                    {isAr ? action.labelAr : action.labelEn}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <DashboardWeeklyChart loading={loading} isAr={isAr} weeklyData={stats?.weeklyData ?? EMPTY_WEEKLY_DATA} />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {user && canPerm('movements') && (
          <Link
            href="/m/suppliers/debts"
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 justify-center text-center rounded-xl border border-orange-200 bg-orange-50 px-2 text-xs font-bold text-orange-900 dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-100"
          >
            <Wallet aria-hidden size={14} />
            {isAr ? 'مستحقات الموردين' : 'Supplier Payables'}
          </Link>
        )}
        <Link
          href={'/m/customers?tab=debts'}
          className="min-h-[44px] px-2 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-200 flex items-center gap-1.5 justify-center text-center shrink-0"
        >
          <Wallet size={14} className="text-red-500" />
          <span>{isAr ? 'مديونيات العملاء' : 'Customer Debts'}</span>
        </Link>
        {canViewInventoryReport(user) && (
          <a
            href="/api/reports/inventory/pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-2 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-200 flex items-center gap-1.5 justify-center text-center shrink-0"
          >
            <FileDown size={14} className="text-primary" />
            <span>{isAr ? 'تقرير المخزون PDF' : 'Inventory PDF'}</span>
          </a>
        )}
        <a
          href="/api/exports?type=daily"
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] px-2 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-200 flex items-center gap-1.5 justify-center text-center shrink-0"
        >
          <FileSpreadsheet size={14} className="text-emerald-800" />
          <span>{isAr ? 'مبيعات اليوم CSV' : 'Daily Sales CSV'}</span>
        </a>
      </div>

      <DashboardKpiGrid
        loading={loading}
        isAr={isAr}
        locale={locale}
        activeInventory={stats?.activeInventory || 0}
        totalClientDebt={totalClientDebt}
        debtorCount={debtorCount}
        activeVehicles={stats?.activeVehicles ?? 0}
      />

      <RecentInvoicesSection
        loading={loading}
        isAr={isAr}
        locale={locale}
        canCreateSale={canPerm('sales')}
        recentSales={stats?.recentSales ?? EMPTY_RECENT_SALES}
      />

      {canViewLogs && (
        <RecentAuditFeedSection loading={loading} isAr={isAr} locale={locale} recentLogs={recentLogs} />
      )}
    </div>
  );
}

function DashboardKpiGrid({
  loading,
  isAr,
  locale,
  activeInventory,
  totalClientDebt,
  debtorCount,
  activeVehicles,
}: {
  loading: boolean;
  isAr: boolean;
  locale: string;
  activeInventory: number;
  totalClientDebt: number;
  debtorCount: number;
  activeVehicles: number;
}) {
  return (
    <section className="grid grid-cols-3 gap-2">
      <Link
        href={'/m/inventory'}
        className="p-2.5 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between gap-1 min-w-0"
      >
        <div className="flex items-center justify-between gap-1 text-muted-foreground dark:text-neutral-400">
          <span className="text-sm font-semibold text-foreground wrap-anywhere">
            {isAr ? 'وحدات المخزون' : 'Stock Units'}
          </span>
          <Package size={15} className="hidden sm:block shrink-0" />
        </div>
        {loading ? (
          <div className="h-5 w-14 rounded-lg bg-neutral-200 dark:bg-neutral-800" />
        ) : (
          <p className="text-base font-extrabold text-neutral-900 dark:text-neutral-50 m3-num wrap-anywhere">
            {activeInventory.toLocaleString(isAr ? 'ar-EG' : 'en-EG')}
          </p>
        )}
      </Link>

      <Link
        href={'/m/customers?tab=debts'}
        className="p-2.5 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between gap-1 min-w-0"
      >
        <div className="flex items-center justify-between gap-1 text-muted-foreground dark:text-neutral-400">
          <span className="text-sm font-semibold text-foreground wrap-anywhere">
            {isAr ? 'مديونيات العملاء' : 'Client Debts'}
          </span>
          <Wallet size={15} className="hidden sm:block shrink-0" />
        </div>
        {loading ? (
          <div className="h-5 w-16 rounded-lg bg-neutral-200 dark:bg-neutral-800" />
        ) : (
          <div className="min-w-0">
            <p className="text-base font-extrabold text-red-700 dark:text-red-400 m3-num wrap-anywhere">
              {formatEgp(totalClientDebt, locale)}
            </p>
            <p className="text-[10px] text-muted-foreground dark:text-neutral-400 truncate">
              {isAr ? `${debtorCount} عميل` : `${debtorCount} clients`}
            </p>
          </div>
        )}
      </Link>

      <div className="p-2.5 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between gap-1 min-w-0">
        <div className="flex items-center justify-between gap-1 text-muted-foreground dark:text-neutral-400">
          <span className="text-sm font-semibold text-foreground wrap-anywhere">
            {isAr ? 'سيارات التوزيع' : 'Vehicles'}
          </span>
          <Truck size={15} className="hidden sm:block shrink-0" />
        </div>
        {loading ? (
          <div className="h-5 w-10 rounded-lg bg-neutral-200 dark:bg-neutral-800" />
        ) : (
          <p className="text-base font-extrabold text-neutral-900 dark:text-neutral-50 m3-num wrap-anywhere">
            {activeVehicles}
          </p>
        )}
      </div>
    </section>
  );
}

function DashboardWeeklyChart({
  loading,
  isAr,
  weeklyData,
}: {
  loading: boolean;
  isAr: boolean;
  weeklyData: { day: string; amount: number }[];
}) {
  const maxWeekly = useMemo(
    () => Math.max(1, ...(weeklyData.map((d) => Math.abs(d.amount)) || [1])),
    [weeklyData],
  );

  const hasNegative = weeklyData.some(({ amount }) => amount < 0);
  const locale = isAr ? 'ar-EG' : 'en-EG';
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const selectedPoint = weeklyData.find((point) => point.day === selectedDay);

  return (
    <section className="rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 p-3.5 space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
            {isAr ? 'مبيعات آخر 7 أيام (ج.م)' : 'Last 7 days (EGP)'}
          </h3>
          <p className="text-xs text-muted-foreground dark:text-neutral-400">
            {isAr ? 'صافي الفواتير بعد خصم المرتجعات' : 'Net sales after refunds'}
          </p>
        </div>
        <TrendingUp size={16} className="text-primary dark:text-[#FB923C]" />
      </div>

      {loading ? (
        <div className="h-32 rounded-2xl bg-neutral-100 dark:bg-neutral-800/60" />
      ) : (
        <div className="divide-y divide-border">
          {weeklyData.map((point) => {
            const width = (Math.abs(point.amount) / maxWeekly) * (hasNegative ? 50 : 100);
            const dayLabel = isAr ? AR_DAY_MAP[point.day] || point.day : point.day;
            const selected = selectedDay === point.day;
            function handleSetSelectedDay() {
              return setSelectedDay(selected ? null : point.day);
            }
            function getStyle() {
              return { width: `${width}%` };
            }
            return (
              <button
                key={point.day}
                type="button"
                aria-label={`${dayLabel}, ${formatEgp(point.amount, locale)}`}
                aria-pressed={selected}
                onClick={handleSetSelectedDay}
                className="grid min-h-[44px] w-full grid-cols-[5rem_minmax(0,1fr)_5.5rem] items-center gap-2 rounded-lg px-1 text-start text-sm hover:bg-secondary aria-pressed:bg-primary/10"
              >
                <span className="font-semibold">{dayLabel}</span>
                <span aria-hidden className="relative h-2.5 rounded-full bg-neutral-100 dark:bg-neutral-700">
                  {hasNegative && <span className="absolute -inset-y-1 start-1/2 border-s border-neutral-400" />}
                  <span
                    className={clsx(
                      'absolute inset-y-0 rounded-full',
                      point.amount < 0 ? 'end-1/2 bg-red-700 dark:bg-red-400' : 'bg-orange-700 dark:bg-orange-400',
                      point.amount >= 0 && (hasNegative ? 'start-1/2' : 'start-0'),
                    )}
                    style={getStyle()}
                  />
                </span>
                <bdi
                  dir="ltr"
                  className={clsx(
                    'm3-num text-right font-bold wrap-anywhere',
                    isAr && 'text-left',
                    point.amount < 0 && 'text-red-700 dark:text-red-400',
                  )}
                >
                  {point.amount.toLocaleString(locale, {
                    numberingSystem: 'latn',
                    maximumFractionDigits: 2,
                    ...(Math.abs(point.amount) >= 100000 ? { notation: 'compact', maximumFractionDigits: 1 } : {}),
                  })}
                </bdi>
              </button>
            );
          })}
        </div>
      )}
      {selectedPoint && (
        <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200" role="status">
          {isAr ? AR_DAY_MAP[selectedPoint.day] || selectedPoint.day : selectedPoint.day}
          {' · '}
          {formatEgp(selectedPoint.amount, locale)}
        </p>
      )}
    </section>
  );
}

function getPaymentLabel(method: string, isAr: boolean): string {
  if (method === 'CASH') return isAr ? 'كاش' : 'Cash';
  if (method === 'INSTAPAY') return isAr ? 'إنستاباي' : 'InstaPay';
  if (method === 'CREDIT') return isAr ? 'آجل' : 'Credit';
  return method;
}

function RecentInvoicesSection({
  loading,
  isAr,
  locale,
  canCreateSale,
  recentSales,
}: {
  loading: boolean;
  isAr: boolean;
  locale: string;
  canCreateSale: boolean;
  recentSales: DashboardData['recentSales'];
}) {
  function resolveRecentSales() {
    if (recentSales.length === 0)
      return (
        <div className="p-6 text-center space-y-2">
          <p className="text-sm font-medium text-neutral-600 dark:text-neutral-400">
            {isAr ? 'لا توجد فواتير مسجلة بعد.' : 'No invoices recorded yet.'}
          </p>
          {canCreateSale && (
            <Link
              href={'/m/sales'}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-primary dark:text-[#FB923C]"
            >
              {isAr ? 'ابدأ أول أوردر الآن' : 'Create your first order'}
            </Link>
          )}
        </div>
      );
    return (
      <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
        {recentSales.map((inv) => (
          <Link
            key={inv.id}
            href={`/m/invoices?open=${inv.id}`}
            className="min-h-[54px] px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100 truncate">
                {inv.customerName || (isAr ? 'عميل نقدي' : 'Walk-in Customer')}
              </p>
              <p className="text-xs text-muted-foreground dark:text-neutral-400 truncate mt-0.5">
                {getPaymentLabel(inv.paymentMethod, isAr)} · {inv.items.length} {isAr ? 'أصناف' : 'items'} ·{' '}
                {formatShortDate(inv.date, locale)}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-sm font-extrabold text-neutral-900 dark:text-neutral-50 m3-num">
                {formatEgp(inv.totalAmount, locale)}
              </span>
              {isAr ? (
                <ChevronLeft size={16} className="text-muted-foreground" />
              ) : (
                <ChevronRight size={16} className="text-muted-foreground" />
              )}
            </div>
          </Link>
        ))}
      </div>
    );
  }
  return (
    <section className="rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 overflow-hidden">
      <div className="px-4 py-3 flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800">
        <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
          {isAr ? 'أحدث الفواتير' : 'Recent Invoices'}
        </h3>
        <Link
          href={'/m/invoices'}
          className="text-xs font-bold text-primary dark:text-[#FB923C] flex items-center gap-1"
        >
          <span>{isAr ? 'عرض الكل' : 'View all'}</span>
          <ArrowUpRight size={14} />
        </Link>
      </div>

      {loading ? (
        <div className="p-3.5 space-y-2.5">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-12 rounded-xl bg-neutral-100 dark:bg-neutral-800/60" />
          ))}
        </div>
      ) : (
        resolveRecentSales()
      )}
    </section>
  );
}

function RecentAuditFeedSection({
  loading,
  isAr,
  locale,
  recentLogs,
}: {
  loading: boolean;
  isAr: boolean;
  locale: string;
  recentLogs: RecentAuditLog[];
}) {
  function resolveRecentLogs() {
    if (recentLogs.length === 0)
      return (
        <p className="p-5 text-center text-xs text-muted-foreground">
          {isAr ? 'لا يوجد نشاط مسجل مؤخراً.' : 'No recent activity logged.'}
        </p>
      );
    return (
      <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
        {recentLogs.map((log) => (
          <div key={log.id} className="px-4 py-2.5 flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                {log.status ? (
                  <CheckCircle2 size={13} className="text-emerald-800 shrink-0" />
                ) : (
                  <XCircle size={13} className="text-red-500 shrink-0" />
                )}
                <span className="truncate">{log.action}</span>
              </p>
              {log.details && (
                <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-1">{log.details}</p>
              )}
              <p className="text-[11px] text-muted-foreground">
                {log.user?.name || log.user?.username || 'System'} · {formatShortDate(log.timestamp, locale)}
              </p>
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <section className="rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 overflow-hidden">
      <div className="px-4 py-3 flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800">
        <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
          <ScrollText size={16} className="text-primary" />
          <span>{isAr ? 'سجل النشاط المباشر' : 'Live Activity Feed'}</span>
        </h3>
        <Link
          href={'/m/logs'}
          className="text-xs font-bold text-primary dark:text-[#FB923C] flex items-center gap-1"
        >
          <span>{isAr ? 'السجل الكامل' : 'Full logs'}</span>
          <ArrowUpRight size={14} />
        </Link>
      </div>

      {loading ? (
        <div className="p-3.5 space-y-2">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800/60" />
          ))}
        </div>
      ) : (
        resolveRecentLogs()
      )}
    </section>
  );
}
