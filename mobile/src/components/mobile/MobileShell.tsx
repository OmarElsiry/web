'use client';

import { localizedText } from '@/lib/localized-text';
import Image from 'next/image';
import { RouteAccess } from '@/components/RouteAccess';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Link, usePathname, useRouter } from '@/i18n/routing';
import { useLocale } from 'next-intl';
import { House, ShoppingBag, FileText, Package, LayoutGrid, Sun, Moon, ArrowRight, ArrowLeft } from 'lucide-react';
import clsx from 'clsx';
import { DEFAULT_PERMISSIONS } from '@/lib/permissions';
import { buildMobileNavModel, type MobileNavTab } from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { useMobileTheme } from './ThemeProvider';
import { useMobileToast } from './ToastProvider';
import { OfflineIndicator } from './PWAControls';
import { useViewportLock } from '@/hooks/useViewportLock';

export interface MobileUser {
  id: string;
  username: string;
  name: string | null;
  role: string;
  permissions: string[];
}

interface MobileSessionContextValue {
  user: MobileUser | null;
  loadingUser: boolean;
  permissions: string[];
  navModel: ReturnType<typeof buildMobileNavModel>;
  signOut: () => Promise<void>;
}

const MobileSessionContext = createContext<MobileSessionContextValue>({
  user: null,
  loadingUser: true,
  permissions: [],
  navModel: buildMobileNavModel(DEFAULT_PERMISSIONS.ROOT, 'ROOT'),
  signOut: async () => {},
});

export function useMobileSession() {
  return useContext(MobileSessionContext);
}

const TAB_ICONS: Record<MobileNavTab['id'], React.ElementType> = {
  home: House,
  sales: ShoppingBag,
  invoices: FileText,
  inventory: Package,
  more: LayoutGrid,
};

const ROUTE_TITLES: Record<string, { ar: string; en: string; isRootTab?: boolean }> = {
  '/m': { ar: 'ZONE ERP', en: 'ZONE ERP', isRootTab: true },
  '/m/sales': { ar: 'نقطة البيع', en: 'POS Sales', isRootTab: true },
  '/m/invoices': { ar: 'الفواتير والمرتجعات', en: 'Invoices & Refunds', isRootTab: true },
  '/m/inventory': { ar: 'المخزون والأصناف', en: 'Inventory Hub', isRootTab: true },
  '/m/more': { ar: 'المزيد والإدارة', en: 'More & Admin', isRootTab: true },
  '/m/help': { ar: 'المساعدة', en: 'Help' },
  '/m/suppliers': { ar: 'الموردون', en: 'Suppliers' },
  '/m/suppliers/debts': { ar: 'مستحقات الموردين', en: 'Supplier Payables' },
  '/m/suppliers/incoming': { ar: 'البضاعة الواردة', en: 'Incoming Stock' },
  '/m/customers': { ar: 'العملاء والمديونيات', en: 'Customers & Debts' },
  '/m/analytics': { ar: 'التحليلات', en: 'Analytics' },
  '/m/profits': { ar: 'الأرباح والهوامش', en: 'Profits & Margins' },
  '/m/expenses': { ar: 'المصروفات والمرتبات', en: 'Expenses & Payroll' },
  '/m/staff-sales': { ar: 'مبيعات الموظفين', en: 'Staff Sales' },
  '/m/users': { ar: 'فريق العمل والصلاحيات', en: 'Team & Roles' },
  '/m/logs': { ar: 'سجل نشاط النظام', en: 'Audit Logs' },
};

const TAB_COLS_CLASS: Record<number, string> = {
  5: 'grid-cols-5',
  4: 'grid-cols-4',
  3: 'grid-cols-3',
};

async function loadMobileResource<T>(resource?: 'products' | 'categories' | 'invoices'): Promise<T> {
  const query = resource ? `?resource=${resource}` : '';
  const response = await fetch(`/api/mobile/bootstrap${query}`, {
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error('Unable to load mobile data.');
  return response.json();
}

function warmupMobileCaches(permissions: string[], role?: string) {
  const isRoot = role === 'ROOT';
  if ((isRoot || permissions.includes('sales')) && !mobileCache.isFresh('pos:products')) {
    void mobileCache
      .getOrFetch('pos:products', () => loadMobileResource('products'), {
        ttlMs: 30_000,
        tags: [MOBILE_CACHE_TAGS.SALES, MOBILE_CACHE_TAGS.PRODUCTS, MOBILE_CACHE_TAGS.INVENTORY],
      })
      .catch(() => {});
    void mobileCache
      .getOrFetch('pos:categories', () => loadMobileResource('categories'), {
        ttlMs: 60_000,
        tags: [MOBILE_CACHE_TAGS.CATEGORIES],
      })
      .catch(() => {});
  }
  if ((isRoot || permissions.includes('invoices')) && !mobileCache.isFresh('invoices:list')) {
    void mobileCache
      .getOrFetch('invoices:list', () => loadMobileResource('invoices'), {
        ttlMs: 25_000,
        tags: [MOBILE_CACHE_TAGS.INVOICES, MOBILE_CACHE_TAGS.REFUNDS],
      })
      .catch(() => {});
  }
}

function resolveActiveTabId(pathname: string): MobileNavTab['id'] {
  if (pathname === '/m') return 'home';
  if (pathname.startsWith('/m/sales')) return 'sales';
  if (pathname.startsWith('/m/invoices')) return 'invoices';
  if (pathname.startsWith('/m/inventory')) return 'inventory';
  return 'more';
}

export function MobileShell({ children }: { children: React.ReactNode }) {
  useViewportLock();
  const locale = useLocale();
  const isAr = locale === 'ar';
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useMobileTheme();
  const { showToast } = useMobileToast();

  const cachedUser = mobileCache.peek<MobileUser>('shell:user');
  const [user, setUser] = useState<MobileUser | null>(cachedUser ?? null);
  const [loadingUser, setLoadingUser] = useState(!cachedUser);

  useEffect(() => {
    let cancelled = false;
    mobileCache
      .getOrFetch<MobileUser | null>('shell:user', () => loadMobileResource<MobileUser | null>(), {
        ttlMs: 120_000,
        tags: [MOBILE_CACHE_TAGS.USER_SESSION],
      })
      .then((u) => {
        if (!cancelled && u) {
          setUser(u);
        }
      })
      .catch(() => {
        // handled gracefully
      })
      .finally(() => {
        if (!cancelled) setLoadingUser(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const permissions = useMemo(() => {
    if (!user) return [];
    if (user.role === 'ROOT') return DEFAULT_PERMISSIONS.ROOT;
    if (user.permissions && user.permissions.length > 0) return user.permissions;
    return DEFAULT_PERMISSIONS[user.role] || [];
  }, [user]);

  const navModel = useMemo(() => buildMobileNavModel(permissions, user?.role), [permissions, user?.role]);

  // Silent idle cache warmup so switching to POS or Invoices renders in 0ms
  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => warmupMobileCaches(permissions, user.role), 450);
    return () => window.clearTimeout(timer);
  }, [user, permissions]);

  const signOut = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'same-origin',
      });
      if (!response.ok) throw new Error('Sign out failed');

      mobileCache.clear();
      window.location.assign(`/${locale}/m/login`);
    } catch {
      showToast(isAr ? 'تعذّر تسجيل الخروج. حاول مرة أخرى.' : 'Unable to sign out. Please try again.', 'error');
    }
  }, [isAr, locale, showToast]);

  const handleToggleLocale = useCallback(() => {
    const nextLocale = locale === 'ar' ? 'en' : 'ar';
    router.replace(pathname, { locale: nextLocale });
  }, [locale, pathname, router]);

  const routeMeta =
    ROUTE_TITLES[pathname] ||
    (pathname.startsWith('/m/suppliers/')
      ? { ar: 'حساب المورد', en: 'Supplier Account', isRootTab: false }
      : { ar: 'ZONE ERP', en: 'ZONE ERP', isRootTab: false });
  const pageTitle = isAr ? routeMeta.ar : routeMeta.en;
  const isSubScreen = !routeMeta.isRootTab;
  const activeTabId = resolveActiveTabId(pathname);

  const tabColsClass = TAB_COLS_CLASS[navModel.bottomTabs.length] ?? 'grid-cols-2';
  const themeToggleLabel =
    theme === 'dark'
      ? localizedText(isAr, 'الوضع الفاتح', 'Light mode')
      : localizedText(isAr, 'الوضع الليلي', 'Dark mode');

  const sessionValue = useMemo(
    () => ({ user, loadingUser, permissions, navModel, signOut }),
    [user, loadingUser, permissions, navModel, signOut],
  );

  return (
    <MobileSessionContext.Provider value={sessionValue}>
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        data-testid="mobile-app-shell"
        className="m3-app fixed inset-0 h-dvh w-full flex flex-col bg-[#F8F9FA] dark:bg-[#0F1115] text-neutral-900 dark:text-neutral-100 overflow-hidden"
      >
        <MobileTopAppBar
          isAr={isAr}
          isSubScreen={isSubScreen}
          supplierAccount={pathname.startsWith('/m/suppliers/') && !ROUTE_TITLES[pathname]}
          pageTitle={pageTitle}
          theme={theme}
          themeToggleLabel={themeToggleLabel}
          onToggleTheme={toggleTheme}
          onToggleLocale={handleToggleLocale}
        />

        <OfflineIndicator />

        <main
          data-testid="mobile-app-main"
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain touch-scroll w-full"
        >
          <div className="max-w-5xl mx-auto px-3 sm:px-5 pt-4 pb-5">
            <RouteAccess path={pathname} user={user} loading={loadingUser} ar={isAr}>
              {children}
            </RouteAccess>
          </div>
        </main>

        <MobileBottomNavBar
          isAr={isAr}
          activeTabId={activeTabId}
          tabColsClass={tabColsClass}
          bottomTabs={navModel.bottomTabs}
        />
      </div>
    </MobileSessionContext.Provider>
  );
}

function backLabel(supplierAccount: boolean, isAr: boolean) {
  if (supplierAccount) return isAr ? 'رجوع إلى الموردين' : 'Back to suppliers';
  return isAr ? 'رجوع' : 'Back';
}

function MobileTopAppBar({
  isAr,
  isSubScreen,
  supplierAccount,
  pageTitle,
  theme,
  themeToggleLabel,
  onToggleTheme,
  onToggleLocale,
}: {
  isAr: boolean;
  isSubScreen: boolean;
  supplierAccount: boolean;
  pageTitle: string;
  theme: string;
  themeToggleLabel: string;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
}) {
  return (
    <header className="shrink-0 z-30 min-h-[52px] bg-white dark:bg-[#14171D] border-b border-neutral-200 dark:border-neutral-800">
      <div className="max-w-5xl mx-auto min-h-[51px] px-3 sm:px-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isSubScreen ? (
            <Link
              href={supplierAccount ? '/m/suppliers' : '/m/more'}
              aria-label={backLabel(supplierAccount, isAr)}
              className="min-h-[44px] min-w-[44px] -ms-1.5 flex items-center justify-center rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-200 transition-colors shrink-0"
            >
              {isAr ? <ArrowRight size={20} /> : <ArrowLeft size={20} />}
            </Link>
          ) : (
            <Link href={'/m'} className="flex items-center gap-2 shrink-0">
              <Image
                unoptimized
                width={32}
                height={32}
                src="/zone-logo.png"
                alt="ZONE ERP"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-neutral-200 dark:border-neutral-700"
              />
            </Link>
          )}
          <h1 className="text-[16px] font-bold leading-snug text-neutral-900 dark:text-neutral-50 wrap-anywhere">
            {pageTitle}
          </h1>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={themeToggleLabel}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
          </button>

          <button
            type="button"
            data-leave
            onClick={onToggleLocale}
            aria-label={isAr ? 'EN – Switch to English' : 'عربي – التبديل للعربية'}
            className="min-h-[44px] min-w-[48px] px-3 flex items-center justify-center rounded-xl bg-secondary text-sm font-bold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
          >
            {isAr ? 'EN' : 'عربي'}
          </button>
        </div>
      </div>
    </header>
  );
}

function MobileBottomNavBar({
  isAr,
  activeTabId,
  tabColsClass,
  bottomTabs,
}: {
  isAr: boolean;
  activeTabId: MobileNavTab['id'];
  tabColsClass: string;
  bottomTabs: MobileNavTab[];
}) {
  return (
    <nav
      data-testid="mobile-app-bottom-nav"
      aria-label={isAr ? 'التنقل الرئيسي' : 'Primary navigation'}
      className="relative shrink-0 z-40 bg-white dark:bg-[#14171D] border-t border-neutral-200 dark:border-neutral-800 pb-safe shadow-sm"
    >
      <div className={clsx('max-w-5xl mx-auto grid min-h-[64px] items-center', tabColsClass)}>
        {bottomTabs.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          const isActive = activeTabId === tab.id;
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={isActive ? 'page' : undefined}
              className={clsx(
                'min-h-[52px] min-w-0 px-1 flex flex-col items-center justify-center gap-0.5 transition-colors select-none',
                isActive
                  ? 'text-primary dark:text-[#FB923C]'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-800 dark:hover:text-neutral-200',
              )}
            >
              <span
                className={clsx(
                  'w-12 h-7 rounded-full flex items-center justify-center transition-colors',
                  isActive && 'bg-orange-100 dark:bg-orange-500/20',
                )}
              >
                <Icon size={20} strokeWidth={isActive ? 2.4 : 1.9} />
              </span>
              <span className="text-[13px] font-semibold leading-snug text-center max-w-full wrap-anywhere">
                {isAr ? tab.labelAr : tab.labelEn}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
