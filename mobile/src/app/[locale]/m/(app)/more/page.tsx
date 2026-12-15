'use client';

import { FontSizeControls } from '@/components/FontSizeControls';
import { localizedText } from '@/lib/localized-text';
import React from 'react';
import { Link, useRouter, usePathname } from '@/i18n/routing';
import { useLocale } from 'next-intl';
import {
  Users,
  BarChart3,
  TrendingUp,
  DollarSign,
  UserCheck,
  ShieldCheck,
  ScrollText,
  Sun,
  Moon,
  Globe,
  Monitor,
  LogOut,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  FileSpreadsheet,
  Download,
  PackagePlus,
  Truck,
  Wallet,
  BookOpen,
} from 'lucide-react';
import { canViewInventoryReport } from '@/lib/permissions';
import { useMobileSession } from '@/components/mobile/MobileShell';
import { useMobileTheme } from '@/components/mobile/ThemeProvider';
import { PWAInstallCard } from '@/components/mobile/PWAControls';

const MODULE_ICONS: Record<string, React.ElementType> = {
  customers: Users,
  incoming: PackagePlus,
  suppliers: Truck,
  'supplier-debts': Wallet,
  analytics: BarChart3,
  profits: TrendingUp,
  expenses: DollarSign,
  'staff-sales': UserCheck,
  users: ShieldCheck,
  logs: ScrollText,
};

export default function MobileMoreHubPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const router = useRouter();
  const pathname = usePathname();
  const { user, navModel, signOut } = useMobileSession();
  const { theme, toggleTheme } = useMobileTheme();

  const groups: Array<{
    key: 'customers' | 'procurement' | 'finance' | 'management';
    titleAr: string;
    titleEn: string;
  }> = [
    { key: 'procurement', titleAr: 'الوارد والموردون', titleEn: 'Purchasing & Suppliers' },
    { key: 'customers', titleAr: 'العملاء والحسابات', titleEn: 'Customers & AR' },
    { key: 'finance', titleAr: 'المالية والتقارير', titleEn: 'Finance & Reports' },
    { key: 'management', titleAr: 'الإدارة والرقابة', titleEn: 'Administration' },
  ];

  const ArrowIcon = isAr ? ChevronLeft : ChevronRight;
  const rawWebsiteUrl = (process.env.NEXT_PUBLIC_WEBSITE_URL || '').trim();
  const websiteUrl = rawWebsiteUrl.endsWith('/') ? rawWebsiteUrl.slice(0, -1) : rawWebsiteUrl;

  function handleRouterReplace() {
    return router.replace(pathname, { locale: isAr ? 'en' : 'ar' });
  }
  function handleSignOut() {
    return void signOut();
  }
  return (
    <div className="workspace-content space-y-5">
      {/* User Identity Card */}
      <section className="p-4 rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-2xl bg-brand text-white font-extrabold text-lg flex items-center justify-center shrink-0">
          {(user?.name || user?.username || 'Z')[0].toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-base font-extrabold text-neutral-900 dark:text-neutral-50 truncate">
            {user?.name || user?.username || 'ZONE User'}
          </p>
          <p className="text-xs text-muted-foreground dark:text-neutral-400 truncate">
            {user?.username || '—'} · {user?.role || 'STAFF'}
          </p>
        </div>
      </section>

      <Link
        href="/m/help"
        className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 text-sm font-bold text-neutral-900 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-orange-700 dark:border-neutral-800 dark:bg-[#181B21] dark:text-neutral-50 dark:hover:bg-neutral-800/50"
      >
        <BookOpen aria-hidden size={18} className="text-orange-700 dark:text-orange-300" />
        <span className="flex-1">{isAr ? 'المساعدة ودليل الاستخدام' : 'Help & User Guide'}</span>
        <ArrowIcon aria-hidden size={16} className="text-muted-foreground" />
      </Link>

      {/* Grouped ERP Modules */}
      {groups.map((grp) => {
        const items = navModel.moreModules.filter((m) => m.group === grp.key);
        if (items.length === 0) return null;

        return (
          <details key={grp.key} open className="group space-y-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-1 text-neutral-600 focus-visible:outline-2 focus-visible:outline-orange-700 dark:text-neutral-300 [&::-webkit-details-marker]:hidden">
              <h2 className="text-xs font-bold">{isAr ? grp.titleAr : grp.titleEn}</h2>
              <ChevronDown aria-hidden size={16} className="shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <div className="rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-100 dark:divide-neutral-800 overflow-hidden">
              {items.map((mod) => {
                const Icon = MODULE_ICONS[mod.id] || BarChart3;
                return (
                  <Link
                    key={mod.id}
                    href={mod.href}
                    className="min-h-[64px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                        <Icon size={18} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-base font-bold text-neutral-900 dark:text-neutral-50 wrap-anywhere">
                          {isAr ? mod.labelAr : mod.labelEn}
                        </p>
                        <p className="text-sm text-muted-foreground leading-relaxed wrap-anywhere">
                          {isAr ? mod.subtitleAr : mod.subtitleEn}
                        </p>
                      </div>
                    </div>
                    <ArrowIcon size={17} className="text-muted-foreground shrink-0" />
                  </Link>
                );
              })}
            </div>
          </details>
        );
      })}

      {/* Reports & Exports Center */}
      <ReportsAndExportsSection isAr={isAr} ArrowIcon={ArrowIcon} showInventory={canViewInventoryReport(user)} />

      <PWAInstallCard />

      {/* App Preferences & Sign Out */}
      <AppPreferencesSection
        isAr={isAr}
        locale={locale}
        theme={theme}
        websiteUrl={websiteUrl}
        ArrowIcon={ArrowIcon}
        onToggleTheme={toggleTheme}
        onToggleLocale={handleRouterReplace}
        onSignOut={handleSignOut}
      />
    </div>
  );
}

function ReportsAndExportsSection({
  showInventory,
  isAr,
  ArrowIcon,
}: {
  showInventory: boolean;
  isAr: boolean;
  ArrowIcon: React.ElementType;
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-xs font-bold text-muted-foreground dark:text-neutral-400 px-1">
        {isAr ? 'مركز التقارير والتصدير' : 'Reports & Exports Center'}
      </h2>
      <div className="rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-100 dark:divide-neutral-800 overflow-hidden">
        {showInventory && (
          <a
            href="/api/reports/inventory/pdf"
            download
            className="min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-primary dark:text-[#FB923C] flex items-center justify-center shrink-0">
                <FileText size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">
                  {isAr ? 'تقرير المخزون الكامل (PDF)' : 'Full Inventory Stock Report (PDF)'}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {isAr ? 'تحميل كشف جرد المخازن جاهز للطباعة' : 'Download printable warehouse stock PDF'}
                </p>
              </div>
            </div>
            <Download size={16} className="text-muted-foreground shrink-0" />
          </a>
        )}

        <Link
          href={'/reports/debts'}
          className="min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
              <FileText size={18} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">
                {isAr ? 'كشف المديونيات للطباعة' : 'Printable Customer Debts Ledger'}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {isAr ? 'صفحة طباعة مخصصة للأرصدة المستحقة' : 'Formatted accounts receivable ledger'}
              </p>
            </div>
          </div>
          <ArrowIcon size={17} className="text-muted-foreground shrink-0" />
        </Link>

        <a
          href="/api/exports?type=daily"
          download
          className="min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <FileSpreadsheet size={18} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">
                {isAr ? 'مبيعات اليوم (CSV)' : 'Daily Sales Export (CSV)'}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {isAr ? 'تصدير فواتير اليوم لبرنامج Excel' : "Export today's invoices for Excel"}
              </p>
            </div>
          </div>
          <Download size={16} className="text-muted-foreground shrink-0" />
        </a>

        <a
          href="/api/exports?type=monthly"
          download
          className="min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
              <FileSpreadsheet size={18} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">
                {isAr ? 'المبيعات الشهرية (CSV)' : 'Monthly Sales Export (CSV)'}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {isAr ? 'تصدير فواتير الشهر الحالي لبرنامج Excel' : 'Export current month invoices for Excel'}
              </p>
            </div>
          </div>
          <Download size={16} className="text-muted-foreground shrink-0" />
        </a>
      </div>
    </section>
  );
}

function AppPreferencesSection({
  isAr,
  locale,
  theme,
  websiteUrl,
  ArrowIcon,
  onToggleTheme,
  onToggleLocale,
  onSignOut,
}: {
  isAr: boolean;
  locale: string;
  theme: string;
  websiteUrl: string;
  ArrowIcon: React.ElementType;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
  onSignOut: () => void;
}) {
  const themeLabel =
    theme === 'dark' ? localizedText(isAr, 'الوضع الليلي', 'Dark') : localizedText(isAr, 'الوضع الفاتح', 'Light');

  function handleButtonClick() {
    return window.location.assign(`${websiteUrl}/${locale}/dashboard`);
  }
  return (
    <section className="space-y-2">
      <h2 className="text-xs font-bold text-muted-foreground dark:text-neutral-400 px-1">
        {isAr ? 'إعدادات التطبيق' : 'App Preferences'}
      </h2>
      <div className="rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-100 dark:divide-neutral-800 overflow-hidden">
        <FontSizeControls isAr={isAr} />
        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between text-start hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
        >
          <div className="flex items-center gap-3">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            <span className="text-sm font-bold">{isAr ? 'مظهر التطبيق' : 'App Theme'}</span>
          </div>
          <span className="text-xs font-semibold text-muted-foreground dark:text-neutral-400">{themeLabel}</span>
        </button>

        <button
          type="button"
          data-leave
          onClick={onToggleLocale}
          className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between text-start hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Globe size={18} />
            <span className="text-sm font-bold">{isAr ? 'اللغة' : 'Language'}</span>
          </div>
          <span className="text-xs font-semibold text-muted-foreground dark:text-neutral-400">
            {isAr ? 'العربية (RTL)' : 'English (LTR)'}
          </span>
        </button>

        {websiteUrl && (
          <button
            type="button"
            onClick={handleButtonClick}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between text-start hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <Monitor size={18} />
              <span className="text-sm font-bold">{isAr ? 'فتح واجهة سطح المكتب' : 'Switch to Desktop Web'}</span>
            </div>
            <ArrowIcon size={17} className="text-muted-foreground" />
          </button>
        )}

        <button
          type="button"
          data-leave
          onClick={onSignOut}
          className="w-full min-h-[56px] px-4 py-3 flex items-center gap-3 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
        >
          <LogOut size={18} />
          <span className="text-sm font-bold">{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
        </button>
      </div>
    </section>
  );
}
