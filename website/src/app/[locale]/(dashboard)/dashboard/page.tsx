import { getCurrentUser } from '@/app/actions/permissions';
import { canViewInventoryReport, hasBusinessPermission } from '@/lib/permissions';
import { getDashboardStats } from '@/app/actions/dashboard';
import { getAuditLogs } from '@/app/actions/audit';
import { getDebts } from '@/app/actions/debts';
import {
  ShoppingCart,
  Download,
  ClipboardCheck,
  RefreshCcw,
  Activity,
  Wallet,
  Package,
  TrendingUp,
  Truck,
  ArrowUpRight,
  FileDown,
  FileText,
  FileSpreadsheet,
} from 'lucide-react';
import { Link } from '@/i18n/routing';
import { getTranslations } from 'next-intl/server';
import { ReportDownloadButton } from '@/components/ui/ReportDownloadButton';

export const revalidate = 30;

const EMPTY_STATS = {
  revenue: 0,
  activeInventory: 0,
  salesToday: 0,
  activeVehicles: 0,
  weeklyData: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => ({
    day,
    amount: 0,
  })),
  recentSales: [] as Array<{
    id: string;
    date: string | Date;
    totalAmount: number;
    customerName?: string | null;
    user?: { name: string | null; username: string } | null;
  }>,
};

const DAY_LABELS_AR: Record<string, string> = {
  Mon: 'إثنين',
  Tue: 'ثلاثاء',
  Wed: 'أربعاء',
  Thu: 'خميس',
  Fri: 'جمعة',
  Sat: 'سبت',
  Sun: 'أحد',
};

async function fetchDashboardOverview() {
  let stats = EMPTY_STATS;
  let recentLogs: Array<{
    id: string;
    action: string;
    details: string | null;
    timestamp: string | Date;
    user?: { name: string | null; username: string } | null;
  }> = [];
  let totalDebts = 0;
  let debtorCount = 0;

  try {
    const [loadedStats, auditRes, debtsRes] = await Promise.all([
      getDashboardStats(),
      getAuditLogs(1, 4).catch(() => ({ logs: [] })),
      getDebts().catch(() => ({ success: false as const, error: 'failed' })),
    ]);
    stats = loadedStats;
    recentLogs = auditRes.logs ?? [];
    if (debtsRes.success && Array.isArray(debtsRes.clientDebts)) {
      debtorCount = debtsRes.clientDebts.length;
      totalDebts = debtsRes.clientDebts.reduce((sum, c) => sum + Number(c.balance || 0), 0);
    }
  } catch {
    // Keep dashboard shell resilient if DB permissions are pending
  }

  return { stats, recentLogs, totalDebts, debtorCount };
}

function DashboardQuickOps({
  user,
  isAr,
  t,
}: {
  user: Awaited<ReturnType<typeof getCurrentUser>>;
  isAr: boolean;
  t: Awaited<ReturnType<typeof getTranslations>>;
}) {
  const sales = hasBusinessPermission(user, 'sales');
  const incoming = hasBusinessPermission(user, 'movements');
  const stocktake = hasBusinessPermission(user, 'stocktake');
  const refunds = hasBusinessPermission(user, 'invoices');
  if (!sales && !incoming && !stocktake && !refunds) return null;

  return (
    <section aria-label={isAr ? 'إجراءات سريعة' : 'Quick actions'} className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
      {sales && (
        <Link
          href="/sales"
          className="p-2 sm:p-2.5 rounded-xl bg-primary text-primary-foreground border border-primary hover:border-primary/40 transition-colors flex flex-col items-center justify-center gap-1 text-center min-w-0 group"
        >
          <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-white/20 text-primary-foreground flex items-center justify-center shrink-0">
            <ShoppingCart size={14} />
          </span>
          <span className="text-[clamp(10px,1.1cqw+6px,12.5px)] font-bold text-primary-foreground leading-tight truncate max-w-full">
            {t('actions.newSale')}
          </span>
        </Link>
      )}

      {incoming && (
        <Link
          href="/incoming"
          className="p-2 sm:p-2.5 rounded-xl bg-card border border-border hover:border-primary/40 transition-colors flex flex-col items-center justify-center gap-1 text-center min-w-0 group"
        >
          <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-secondary text-foreground flex items-center justify-center shrink-0">
            <Download size={14} />
          </span>
          <span className="text-[clamp(10px,1.1cqw+6px,12.5px)] font-bold text-foreground leading-tight truncate max-w-full">
            {t('actions.addStock')}
          </span>
        </Link>
      )}

      {stocktake && (
        <Link
          href="/stocktake"
          className="p-2 sm:p-2.5 rounded-xl bg-card border border-border hover:border-primary/40 transition-colors flex flex-col items-center justify-center gap-1 text-center min-w-0 group"
        >
          <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-secondary text-foreground flex items-center justify-center shrink-0">
            <ClipboardCheck size={14} />
          </span>
          <span className="text-[clamp(10px,1.1cqw+6px,12.5px)] font-bold text-foreground leading-tight truncate max-w-full">
            {isAr ? 'جرد المخزون' : 'Stocktake'}
          </span>
        </Link>
      )}

      {refunds && (
        <Link
          href="/refunds"
          className="p-2 sm:p-2.5 rounded-xl bg-card border border-border hover:border-primary/40 transition-colors flex flex-col items-center justify-center gap-1 text-center min-w-0 group"
        >
          <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-secondary text-foreground flex items-center justify-center shrink-0">
            <RefreshCcw size={14} />
          </span>
          <span className="text-[clamp(10px,1.1cqw+6px,12.5px)] font-bold text-foreground leading-tight truncate max-w-full">
            {isAr ? 'المرتجعات' : 'Refunds'}
          </span>
        </Link>
      )}
    </section>
  );
}

export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const isAr = locale === 'ar';
  const [{ stats, recentLogs, totalDebts, debtorCount }, t, ts, user] = await Promise.all([
    fetchDashboardOverview(),
    getTranslations({ locale, namespace: 'Home' }),
    getTranslations({ locale, namespace: 'Sales' }),
    getCurrentUser(),
  ]);
  const currency = ts('currency');
  const maxWeekly = Math.max(1, ...stats.weeklyData.map(({ amount }) => Math.abs(amount)));
  const hasNegative = stats.weeklyData.some(({ amount }) => amount < 0);

  return (
    <div className="space-y-3 sm:space-y-4" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Executive Header + Primary CTA */}
      <section className="flex flex-col @2xl:flex-row @2xl:items-end justify-between gap-2.5">
        <div className="space-y-0.5 min-w-0">
          <p className="text-[11px] font-semibold text-primary">{t('title')}</p>
          <h1 className="text-[clamp(1.1rem,1.4vw+0.5rem,1.55rem)] font-extrabold tracking-tight text-foreground leading-tight">
            {t('subtitle')}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          {canViewInventoryReport(user) && (
            <ReportDownloadButton
              url="/api/reports/inventory/pdf"
              fallbackFilename="inventory-valuation.pdf"
              label={isAr ? 'تقرير المخزون PDF' : 'Inventory PDF'}
              icon={<FileDown size={13} className="text-primary shrink-0" />}
              className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-card border border-border hover:bg-secondary text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            />
          )}
          <Link
            href={'/reports/debts'}
            className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-card border border-border hover:bg-secondary text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <FileText size={13} className="text-amber-800" />
            <span>{isAr ? 'كشف المديونيات' : 'Debts Ledger'}</span>
          </Link>
          <ReportDownloadButton
            url="/api/exports?type=daily"
            fallbackFilename="sales_export_daily.csv"
            label={isAr ? 'مبيعات اليوم CSV' : 'Daily Sales CSV'}
            icon={<FileSpreadsheet size={13} className="text-emerald-800 shrink-0" />}
            className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-card border border-border hover:bg-secondary text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          />
        </div>
      </section>

      {/* Compact 4-Column KPI Strip (Always 4 in 1 row) */}
      <section className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
        {/* Focal KPI: Today's Net Sales */}
        <div className="p-2 sm:p-3 rounded-xl bg-card border border-primary/30 shadow-xs space-y-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[clamp(9.5px,0.9cqw+6px,12px)] font-semibold text-muted-foreground truncate">
              {t('metrics.salesToday')}
            </span>
            <span className="w-5 h-5 sm:w-7 sm:h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <TrendingUp size={13} />
            </span>
          </div>
          <div className="text-[clamp(12px,1.2cqw+7px,20px)] font-extrabold text-foreground m3-num leading-tight truncate">
            {Number(stats.salesToday).toLocaleString(locale)}{' '}
            <span className="text-[10px] sm:text-xs font-semibold text-muted-foreground">{currency}</span>
          </div>
          <p className="hidden @[480px]:block text-[11px] text-muted-foreground truncate">
            {t('metrics.fromMidnight')}
          </p>
        </div>

        {/* Lifetime Revenue */}
        <div className="p-2 sm:p-3 rounded-xl bg-card border border-border shadow-xs space-y-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[clamp(9.5px,0.9cqw+6px,12px)] font-semibold text-muted-foreground truncate">
              {t('metrics.totalRevenue')}
            </span>
            <span className="w-5 h-5 sm:w-7 sm:h-7 rounded-lg bg-secondary text-foreground flex items-center justify-center shrink-0">
              <ShoppingCart size={13} />
            </span>
          </div>
          <div className="text-[clamp(12px,1.2cqw+7px,20px)] font-extrabold text-foreground m3-num leading-tight truncate">
            {Number(stats.revenue).toLocaleString(locale)}{' '}
            <span className="text-[10px] sm:text-xs font-semibold text-muted-foreground">{currency}</span>
          </div>
          <p className="hidden @[480px]:block text-[11px] text-muted-foreground truncate">
            {t('metrics.lifetime')}
          </p>
        </div>

        {/* Active Inventory + Vehicles */}
        <div className="p-2 sm:p-3 rounded-xl bg-card border border-border shadow-xs space-y-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[clamp(9.5px,0.9cqw+6px,12px)] font-semibold text-muted-foreground truncate">
              {t('metrics.inventoryValue')}
            </span>
            <span className="w-5 h-5 sm:w-7 sm:h-7 rounded-lg bg-secondary text-foreground flex items-center justify-center shrink-0">
              <Package size={13} />
            </span>
          </div>
          <div className="text-[clamp(12px,1.2cqw+7px,20px)] font-extrabold text-foreground m3-num leading-tight truncate">
            {stats.activeInventory.toLocaleString(locale)}{' '}
            <span className="text-[10px] sm:text-xs font-semibold text-muted-foreground">
              {isAr ? 'وحدة' : 'units'}
            </span>
          </div>
          <p className="hidden @[480px]:flex text-[11px] text-muted-foreground items-center gap-1 truncate">
            <Truck size={12} className="shrink-0" />
            <span className="truncate">
              {stats.activeVehicles.toLocaleString(locale)} {t('metrics.activeVehicles')}
            </span>
          </p>
        </div>

        {/* Customer Debts */}
        <Link
          href="/customers"
          className="p-2 sm:p-3 rounded-xl bg-card border border-border hover:border-primary/40 shadow-xs space-y-1 transition-colors block min-w-0"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[clamp(9.5px,0.9cqw+6px,12px)] font-semibold text-muted-foreground truncate">
              {isAr ? 'مديونيات العملاء' : 'Customer Debts'}
            </span>
            <span className="w-5 h-5 sm:w-7 sm:h-7 rounded-lg bg-red-500/10 text-red-700 dark:text-red-400 flex items-center justify-center shrink-0">
              <Wallet size={13} />
            </span>
          </div>
          <div className="text-[clamp(12px,1.2cqw+7px,20px)] font-extrabold text-red-700 dark:text-red-400 m3-num leading-tight truncate">
            {totalDebts.toLocaleString(locale)}{' '}
            <span className="text-[10px] sm:text-xs font-semibold">{currency}</span>
          </div>
          <p className="hidden @[480px]:block text-[11px] text-muted-foreground truncate">
            {debtorCount} {isAr ? 'عميل برصيد مستحق' : 'accounts with balance'}
          </p>
        </Link>
      </section>

      {/* Compact 4-Icon Quick Operations Row */}
      <DashboardQuickOps user={user} isAr={isAr} t={t} />

      {/* 12-Col Analytics + Recent Sales Row */}
      <section className="grid gap-3 @3xl:grid-cols-12">
        {/* 7-Day Net Sales Chart */}
        <div className="@3xl:col-span-7 rounded-xl border border-border bg-card p-3.5 sm:p-4 flex flex-col min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-foreground">{t('sections.salesRevenue')}</h2>
              <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5">
                {isAr ? 'صافي الفواتير بعد خصم المرتجعات لآخر 7 أيام' : '7-day net invoice revenue after refunds'}
              </p>
            </div>
            <div className="text-end shrink-0">
              <div className="text-sm sm:text-base font-extrabold text-primary m3-num">
                {stats.weeklyData.reduce((s, d) => s + Number(d.amount || 0), 0).toLocaleString(locale)}{' '}
                <span className="text-xs font-semibold text-muted-foreground">{currency}</span>
              </div>
              <div className="text-[11px] text-muted-foreground">{t('sections.salesLegend')}</div>
            </div>
          </div>

          <div className="flex-1 grid grid-cols-7 gap-1.5 sm:gap-2 items-end min-h-[150px] pt-2 border-b border-border pb-2">
            {stats.weeklyData.map((day, i) => {
              const amount = Number(day.amount || 0);
              const heightPercent = (Math.abs(amount) / maxWeekly) * (hasNegative ? 50 : 100);
              const label = isAr ? DAY_LABELS_AR[day.day] || day.day : day.day;
              function resolveHasNegative() {
                if (hasNegative) return '50%';
                return '0';
              }
              function getStyle() {
                return {
                  height: `${heightPercent}%`,
                  ...(amount < 0 ? { top: '50%' } : { bottom: resolveHasNegative() }),
                };
              }
              return (
                <div
                  key={`${day.day}-${i}`}
                  className="flex flex-col items-center gap-1 h-full justify-end group min-w-0"
                >
                  <span
                    dir="ltr"
                    className="max-w-full break-all text-center text-[10px] sm:text-[11px] font-semibold text-muted-foreground m3-num"
                  >
                    {amount.toLocaleString(locale)}
                  </span>
                  <div className="relative h-[108px] w-full" aria-hidden="true">
                    {hasNegative && <div className="absolute inset-x-0 top-1/2 border-t border-border" />}
                    <div
                      className={`absolute inset-x-0 mx-auto w-full max-w-[34px] ${amount < 0 ? 'rounded-b bg-red-700 dark:bg-red-400' : 'rounded-t bg-primary/85'}`}
                      style={getStyle()}
                    />
                  </div>
                  <span className="text-[10px] sm:text-[11px] font-semibold text-muted-foreground">{label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent Sales Feed */}
        <div className="@3xl:col-span-5 rounded-xl border border-border bg-card p-3.5 sm:p-4 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h2 className="text-sm sm:text-base font-bold text-foreground">{t('sections.recentSales')}</h2>
            <Link
              href="/invoices"
              className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0"
            >
              <span>{t('sections.viewAll')}</span>
              <ArrowUpRight size={13} />
            </Link>
          </div>

          <div className="divide-y divide-border flex-1">
            {stats.recentSales.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center py-8 text-xs sm:text-sm text-muted-foreground">
                {t('sections.noRecentSales')}
              </div>
            ) : (
              stats.recentSales.map((sale) => (
                <Link
                  key={sale.id}
                  href="/invoices"
                  className="py-2.5 flex items-center justify-between gap-2.5 hover:bg-secondary/40 px-2 -mx-2 rounded-lg transition-colors cv-row"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-foreground truncate">
                      {sale.customerName || `${isAr ? 'فاتورة' : 'Invoice'} #${sale.id.slice(0, 8).toUpperCase()}`}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                      <span className="m3-mono">#{sale.id.slice(0, 8).toUpperCase()}</span>
                      <span className="mx-1">·</span>
                      <span>{sale.user?.name || sale.user?.username || 'System'}</span>
                      <span className="mx-1">·</span>
                      <span>
                        {new Date(sale.date).toLocaleTimeString(locale, {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </p>
                  </div>
                  <span className="text-xs sm:text-sm font-extrabold text-primary m3-num shrink-0">
                    +{Number(sale.totalAmount).toLocaleString(locale)} {currency}
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>
      </section>

      <LiveAuditFeed isAr={isAr} locale={locale} recentLogs={recentLogs} t={t} />
    </div>
  );
}

function LiveAuditFeed({
  isAr,
  locale,
  recentLogs,
  t,
}: {
  isAr: boolean;
  locale: string;
  recentLogs: Array<{
    id: string;
    action: string;
    details: string | null;
    timestamp: string | Date;
    user?: { name: string | null; username: string } | null;
  }>;
  t: Awaited<ReturnType<typeof getTranslations>>;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Activity size={15} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-foreground truncate">
              {isAr ? 'سجل نشاط النظام المباشر' : 'Live Audit Feed'}
            </h2>
            <p className="text-[11px] text-muted-foreground truncate">{t('sections.systemActivity')}</p>
          </div>
        </div>
        <Link
          href="/logs"
          className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-secondary/80 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
        >
          <span>{t('sections.viewAll')}</span>
          <ArrowUpRight size={12} />
        </Link>
      </div>

      <div className="grid grid-cols-2 @[640px]:grid-cols-4 gap-2">
        {recentLogs.length === 0 ? (
          <div className="col-span-full py-6 text-center text-xs sm:text-sm text-muted-foreground border border-dashed border-border rounded-xl">
            {t('sections.noActivity')}
          </div>
        ) : (
          recentLogs.map((log) => (
            <div
              key={log.id}
              className="p-2.5 sm:p-3 rounded-xl bg-background border border-border flex flex-col gap-1.5 cv-row min-w-0"
            >
              <div className="flex items-center justify-between gap-1.5 text-[11px]">
                <span className="font-bold text-primary truncate">{log.action}</span>
                <span className="text-muted-foreground m3-num shrink-0">
                  {new Date(log.timestamp).toLocaleTimeString(locale, {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-foreground leading-snug line-clamp-2">
                {log.details || '—'}
              </p>
              <div className="mt-auto pt-1.5 border-t border-border/70 text-[11px] text-muted-foreground truncate">
                {log.user?.name || log.user?.username || 'System'}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
