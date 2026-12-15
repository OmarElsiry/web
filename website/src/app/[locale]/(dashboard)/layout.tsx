'use client';

import { FontSizeControls } from '@/components/FontSizeControls';
import { localizedText } from '@/lib/localized-text';
import Image from 'next/image';
import { RouteAccess } from '@/components/RouteAccess';
import { DraftGuard } from '@/components/DraftGuard';
import { useState, useEffect, useCallback, useMemo, useRef, memo, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { Link, usePathname, useRouter } from '@/i18n/routing';
import { useTranslations, useLocale } from 'next-intl';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  FileText,
  LogOut,
  Menu,
  X,
  ArrowLeftRight,
  ClipboardCheck,
  TrendingUp,
  UserCheck,
  BarChart3,
  ScrollText,
  DollarSign,
  RefreshCcw,
  Globe,
  Download,
  Tags,
  ChevronDown,
  ChevronRight,
  Smartphone,
  Sun,
  Moon,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  FileDown,
  FileSpreadsheet,
  Plus,
  HelpCircle,
  Truck,
  Wallet,
} from 'lucide-react';
import clsx from 'clsx';
import { canViewInventoryReport } from '@/lib/permissions';
import { getMenuItemsForUser, getCurrentUser } from '@/app/actions/permissions';
import { getProducts } from '@/app/actions/sales';
import { getInvoices } from '@/app/actions/invoices';
import { useMobileTheme } from '@/components/ThemeProvider';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { buildWebsiteMobileTabs } from '@/lib/mobile-erp';
import { useViewportLock } from '@/hooks/useViewportLock';
import { ApkDownloadButton } from '@/components/ApkDownloadButton';
import { AppUpdateSidebarButton } from '@/components/AppUpdateManager';
import { ReportDownloadButton } from '@/components/ui/ReportDownloadButton';

const CommandPalette = dynamic(() => import('@/components/desktop/CommandPalette').then((m) => m.CommandPalette), {
  ssr: false,
});

const iconMap: Record<string, React.ElementType> = {
  '/dashboard': LayoutDashboard,
  '/sales': ShoppingCart,
  '/stocktake': ClipboardCheck,
  '/movements': ArrowLeftRight,
  '/incoming': Download,
  '/suppliers': Truck,
  '/suppliers/incoming': Download,
  '/suppliers/payables': Wallet,
  '/pricing': Tags,
  '/products': Package,
  '/invoices': FileText,
  '/customers': Users,
  '/analytics': BarChart3,
  '/profits': TrendingUp,
  '/staff-sales': UserCheck,
  '/logs': ScrollText,
  '/users': Users,
  '/expenses': DollarSign,
  '/refunds': RefreshCcw,
};

interface MenuItem {
  to: string;
  translationKey: string;
  permission: string;
}

interface CurrentUser {
  id: string;
  username: string;
  name: string | null;
  role: string;
  permissions?: string[];
}

const OVERVIEW_ROUTES = new Set(['/dashboard', '/analytics']);
const SALES_ROUTES = new Set([
  '/sales',
  '/invoices',
  '/refunds',
  '/customers',
  '/profits',
  '/expenses',
  '/staff-sales',
]);
const INVENTORY_ROUTES = new Set(['/products', '/pricing', '/stocktake', '/movements']);
const SUPPLIER_ROUTES = new Set(['/incoming', '/suppliers', '/suppliers/incoming', '/suppliers/payables']);
const MANAGEMENT_ROUTES = new Set(['/logs', '/users']);

function isNavItemActive(pathname: string, route: string) {
  if (route === '/suppliers' && (pathname === '/suppliers/payables' || pathname === '/suppliers/incoming'))
    return false;
  return pathname === route || pathname.startsWith(`${route}/`);
}

const SidebarItem = memo(function SidebarItem({
  to,
  icon: Icon,
  label,
  active,
  collapsed,
  onNavigate,
}: {
  to: string;
  icon: React.ElementType;
  label: string;
  active: boolean;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const node = link.current;
    const menu = node?.closest('nav');
    if (!active || !node || !menu) return;
    const reveal = () => {
      const viewport = menu.getBoundingClientRect();
      const item = node.getBoundingClientRect();
      if (!item.height) return;
      if (item.top < viewport.top || item.bottom > viewport.bottom) {
        menu.scrollTop += item.top - viewport.top - (viewport.height - item.height) / 2;
      }
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(menu);
    observer.observe(node);
    reveal();
    return () => observer.disconnect();
  }, [active, collapsed]);

  return (
    <Link
      ref={link}
      aria-current={active ? 'page' : undefined}
      href={to}
      onClick={onNavigate}
      aria-label={label}
      title={collapsed ? label : undefined}
      className={clsx(
        'flex items-center gap-2 rounded-xl transition-colors mx-2 min-h-[44px] scroll-my-4',
        collapsed ? 'justify-center px-2' : 'px-3 py-2',
        active
          ? 'bg-primary/10 text-primary font-bold'
          : 'text-muted-foreground hover:bg-secondary hover:text-foreground font-medium',
      )}
    >
      <Icon size={18} className="shrink-0" />
      {!collapsed && <span className="min-w-0 text-sm leading-relaxed wrap-anywhere">{label}</span>}
    </Link>
  );
});

const SidebarGroup = memo(function SidebarGroup({
  id,
  items,
  pathname,
  collapsed,
  onNavigate,
}: {
  id: string;
  items: MenuItem[];
  pathname: string;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const t = useTranslations('Navigation');
  const current = items.some((item) => isNavItemActive(pathname, item.to));
  const [choice, setChoice] = useState<{ path: string; open: boolean }>();
  const isOpen = choice?.path === pathname ? choice.open : current || id === 'overview';
  const panelId = `sidebar-group-${id}`;

  if (items.length === 0) return null;

  const showItems = collapsed || isOpen;

  function handleSetChoice() {
    return setChoice({ path: pathname, open: !isOpen });
  }
  return (
    <div className="border-b border-border/60 pb-1 mb-1">
      {!collapsed ? (
        <button
          type="button"
          aria-expanded={showItems}
          aria-controls={panelId}
          onClick={handleSetChoice}
          className="w-full min-h-[44px] flex items-center justify-between gap-1 px-4 py-2 text-start text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
        >
          <span>{t(`groups.${id}`)}</span>
          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} className="rtl:rotate-180" />}
        </button>
      ) : (
        <div className="mx-4 my-2 border-t border-border/70" />
      )}

      <div id={panelId} hidden={!showItems} className="space-y-0.5">
        {items.map((item) => (
          <SidebarItem
            key={item.to}
            to={item.to}
            icon={iconMap[item.to] || LayoutDashboard}
            label={t(item.translationKey)}
            active={isNavItemActive(pathname, item.to)}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </div>
  );
});

function scheduleDashboardWarmup(items: MenuItem[], isCancelled: () => boolean): number | undefined {
  const canWarmProducts = items.some((i) => i.to === '/sales' || i.to === '/products');
  const canWarmInvoices = items.some((i) => i.to === '/invoices');
  if (!canWarmProducts && !canWarmInvoices) return undefined;

  return window.setTimeout(() => {
    if (isCancelled()) return;
    if (canWarmProducts) {
      void mobileCache
        .getOrFetch('pos:products', () => getProducts(), {
          ttlMs: 30_000,
          tags: [MOBILE_CACHE_TAGS.PRODUCTS, MOBILE_CACHE_TAGS.INVENTORY],
        })
        .catch(() => {});
    }
    if (canWarmInvoices) {
      void mobileCache
        .getOrFetch('invoices:list', () => getInvoices(), {
          ttlMs: 25_000,
          tags: [MOBILE_CACHE_TAGS.INVOICES],
        })
        .catch(() => {});
    }
  }, 700);
}

function SidebarBrandHeader({
  isCollapsed,
  isAr,
  onCloseSidebar,
  onToggleCollapse,
}: {
  isCollapsed: boolean;
  isAr: boolean;
  onCloseSidebar: () => void;
  onToggleCollapse: () => void;
}) {
  const RightIcon = isCollapsed ? PanelRightOpen : PanelRightClose;
  const LeftIcon = isCollapsed ? PanelLeftOpen : PanelLeftClose;
  const CollapseIcon = isAr ? RightIcon : LeftIcon;
  const collapseLabel = isCollapsed
    ? localizedText(isAr, 'توسيع القائمة الجانبية', 'Expand sidebar')
    : localizedText(isAr, 'طي القائمة الجانبية', 'Collapse sidebar');

  return (
    <div className="border-b border-border bg-white dark:bg-card pt-safe shrink-0">
      <div className={clsx('h-16 px-4 flex items-center gap-3', isCollapsed && 'md:justify-center md:px-2')}>
        <Link
          href="/dashboard"
          className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0"
          onClick={onCloseSidebar}
        >
          <div className="w-9 h-9 rounded-xl bg-secondary border border-border p-1 flex items-center justify-center shrink-0 overflow-hidden">
            <Image
              unoptimized
              src="/zone-logo.png"
              alt="ZONE ERP"
              width={36}
              height={36}
              loading="eager"
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
          {!isCollapsed && (
            <span className="text-lg font-extrabold tracking-tight text-foreground whitespace-nowrap">
              ZONE ERP
            </span>
          )}
        </Link>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapseLabel}
          className={clsx(
            'hidden md:flex w-8 h-8 rounded-lg hover:bg-secondary items-center justify-center text-muted-foreground transition-colors',
            !isCollapsed && 'ms-auto',
          )}
        >
          <CollapseIcon size={16} />
        </button>

        <button
          type="button"
          onClick={onCloseSidebar}
          aria-label={isAr ? 'إغلاق القائمة' : 'Close sidebar'}
          className="md:hidden ms-auto size-[44px] rounded-lg hover:bg-secondary flex items-center justify-center text-muted-foreground"
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
}

function QuickExportsPopover({
  showInventory,
  isAr,
  exportsOpen,
  exportsRef,
  onToggleExports,
  onCloseExports,
}: {
  showInventory: boolean;
  isAr: boolean;
  exportsOpen: boolean;
  exportsRef: React.RefObject<HTMLDivElement | null>;
  onToggleExports: () => void;
  onCloseExports: () => void;
}) {
  return (
    <div className="relative hidden sm:block" ref={exportsRef}>
      <button
        type="button"
        onClick={onToggleExports}
        aria-label={isAr ? 'التقارير والتصدير' : 'Reports & Exports'}
        className="min-h-[44px] px-3 rounded-xl bg-background border border-border hover:bg-secondary text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
      >
        <FileDown size={15} className="text-primary" />
        <span className="hidden sm:inline">{isAr ? 'التقارير' : 'Reports'}</span>
      </button>

      {exportsOpen && (
        <div className="absolute top-full mt-1 end-0 w-64 rounded-2xl bg-card border border-border shadow-md p-1.5 z-50 space-y-0.5">
          {showInventory && (
            <ReportDownloadButton
              url="/api/reports/inventory/pdf"
              fallbackFilename="inventory-valuation.pdf"
              label={isAr ? 'تقرير المخزون الكامل (PDF)' : 'Inventory Stock (PDF)'}
              icon={<FileDown size={15} className="text-primary shrink-0" />}
              onComplete={onCloseExports}
              className="w-full text-start flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-secondary text-xs font-semibold transition-colors disabled:opacity-60"
            />
          )}
          <Link
            href={'/reports/debts'}
            onClick={onCloseExports}
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-secondary text-xs font-semibold transition-colors"
          >
            <FileText size={15} className="text-amber-800 shrink-0" />
            <span>{isAr ? 'كشف المديونيات للطباعة' : 'Printable Debts Ledger'}</span>
          </Link>
          <ReportDownloadButton
            url="/api/exports?type=daily"
            fallbackFilename="sales_export_daily.csv"
            label={isAr ? 'مبيعات اليوم (CSV)' : 'Daily Sales (CSV)'}
            icon={<FileSpreadsheet size={15} className="text-emerald-800 shrink-0" />}
            onComplete={onCloseExports}
            className="w-full text-start flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-secondary text-xs font-semibold transition-colors disabled:opacity-60"
          />
          <ReportDownloadButton
            url="/api/exports?type=monthly"
            fallbackFilename="sales_export_monthly.csv"
            label={isAr ? 'المبيعات الشهرية (CSV)' : 'Monthly Sales (CSV)'}
            icon={<FileSpreadsheet size={15} className="text-sky-600 shrink-0" />}
            onComplete={onCloseExports}
            className="w-full text-start flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-secondary text-xs font-semibold transition-colors disabled:opacity-60"
          />
          <div className="my-1 border-t border-border" />
          <ApkDownloadButton isAr={isAr} variant="menu" onComplete={onCloseExports} />
        </div>
      )}
    </div>
  );
}

function MobileBottomNavItem({
  tab,
  isAr,
  pathname,
  isSidebarOpen,
  isMenuTabActive,
  onToggleSidebar,
  onCloseSidebar,
}: {
  tab: ReturnType<typeof buildWebsiteMobileTabs>[number];
  isAr: boolean;
  pathname: string;
  isSidebarOpen: boolean;
  isMenuTabActive: boolean;
  onToggleSidebar: () => void;
  onCloseSidebar: () => void;
}) {
  const label = isAr ? tab.labelAr : tab.labelEn;

  if (tab.id === 'menu') {
    return (
      <button
        type="button"
        onClick={onToggleSidebar}
        aria-expanded={isSidebarOpen}
        aria-label={isAr ? 'فتح القائمة الكاملة' : 'Open full menu'}
        className={clsx(
          'w-full h-full min-h-[64px] min-w-0 px-1.5 py-2 flex flex-col items-center justify-center gap-1 transition-colors select-none touch-manipulation cursor-pointer active:bg-secondary/70',
          isMenuTabActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <span
          className={clsx(
            'w-12 h-7 rounded-full flex items-center justify-center transition-colors pointer-events-none',
            isMenuTabActive && 'bg-primary/12',
          )}
        >
          <Menu size={20} strokeWidth={isMenuTabActive ? 2.4 : 1.9} />
        </span>
        <span className="text-[11px] font-bold leading-none whitespace-nowrap truncate max-w-full pointer-events-none">
          {label}
        </span>
      </button>
    );
  }

  const Icon = (tab.href && iconMap[tab.href]) || LayoutDashboard;
  const isActive = Boolean(tab.href && (pathname === tab.href || pathname.startsWith(tab.href + '/')));

  return (
    <Link
      href={tab.href || '/dashboard'}
      onClick={onCloseSidebar}
      aria-current={isActive ? 'page' : undefined}
      className={clsx(
        'w-full h-full min-h-[64px] min-w-0 px-1.5 py-2 flex flex-col items-center justify-center gap-1 transition-colors select-none touch-manipulation cursor-pointer active:bg-secondary/70',
        isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      <span
        className={clsx(
          'w-12 h-7 rounded-full flex items-center justify-center transition-colors pointer-events-none',
          isActive && 'bg-primary/12',
        )}
      >
        <Icon size={20} strokeWidth={isActive ? 2.4 : 1.9} />
      </span>
      <span className="text-[11px] font-bold leading-none whitespace-nowrap truncate max-w-full pointer-events-none">
        {label}
      </span>
    </Link>
  );
}

const MOBILE_TAB_COLS: Record<number, string> = {
  5: 'grid-cols-5',
  4: 'grid-cols-4',
  3: 'grid-cols-3',
};

function getSidebarTranslateClass(isSidebarOpen: boolean, isAr: boolean): string {
  if (isSidebarOpen) return 'translate-none';
  return isAr ? 'translate-x-full md:translate-none' : '-translate-x-full md:translate-none';
}

function SidebarFooterActions({
  isAr,
  isCollapsed,
  switchToMobile,
  logoutLabel,
  onCloseSidebar,
  onSignOut,
}: {
  isAr: boolean;
  isCollapsed: boolean;
  switchToMobile?: () => void;
  logoutLabel: string;
  onCloseSidebar: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className="p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] border-t border-border space-y-1 shrink-0">
      <Link
        href="/reports/debts"
        onClick={onCloseSidebar}
        className="md:hidden flex items-center gap-3 w-full min-h-[40px] px-3.5 py-2 rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
      >
        <FileDown size={18} className="shrink-0 text-primary" />
        <span className="font-semibold text-xs whitespace-nowrap">
          {isAr ? 'التقارير والمديونيات' : 'Reports & Debts'}
        </span>
      </Link>

      <ApkDownloadButton isAr={isAr} variant="sidebar" collapsed={isCollapsed} />
      <AppUpdateSidebarButton isAr={isAr} collapsed={isCollapsed} onAfterClick={onCloseSidebar} />

      {switchToMobile && (
        <button
          type="button"
          onClick={switchToMobile}
          title={isCollapsed ? localizedText(isAr, 'تطبيق الأندرويد', 'Android App') : undefined}
          className={clsx(
            'flex items-center gap-3 w-full min-h-[40px] rounded-xl text-primary bg-primary/10 hover:bg-primary/15 transition-colors',
            isCollapsed ? 'md:justify-center px-2' : 'px-3.5 py-2',
          )}
        >
          <Smartphone size={18} className="shrink-0" />
          {!isCollapsed && (
            <span className="font-bold text-xs whitespace-nowrap">{isAr ? 'تطبيق الأندرويد' : 'Android App'}</span>
          )}
        </button>
      )}

      <button
        type="button"
        data-leave
        onClick={onSignOut}
        title={isCollapsed ? logoutLabel : undefined}
        className={clsx(
          'flex items-center gap-3 w-full min-h-[44px] rounded-xl text-destructive hover:bg-destructive/10 transition-colors',
          isCollapsed ? 'md:justify-center px-2' : 'px-3.5 py-2',
        )}
      >
        <LogOut size={18} className="shrink-0" />
        {!isCollapsed && <span className="font-semibold text-xs whitespace-nowrap">{logoutLabel}</span>}
      </button>

      <div className="pt-1 mt-1 border-t border-border/50">
        <Link
          href={'/guide'}
          onClick={onCloseSidebar}
          aria-label={isAr ? 'دليل الاستخدام والأسئلة الشائعة' : 'System Guide & FAQ'}
          data-testid="sidebar-hidden-guide-link"
          title={isAr ? 'دليل الاستخدام والأسئلة الشائعة' : 'System Guide & FAQ'}
          className={clsx(
            'flex items-center gap-2 w-full rounded-lg min-h-[44px] text-[15px] font-semibold text-foreground hover:bg-secondary transition-colors',
            isCollapsed ? 'md:justify-center p-1.5' : 'px-3 py-1.5',
          )}
        >
          <HelpCircle size={18} className="shrink-0 text-primary" />
          {!isCollapsed && (
            <span className="min-w-0 leading-relaxed">
              {isAr ? 'دليل الاستخدام والأسئلة الشائعة' : 'System Guide & FAQ'}
            </span>
          )}
        </Link>
      </div>
    </div>
  );
}

function DashboardTopHeader({
  showInventory,
  isAr,
  activePageTitle,
  exportsOpen,
  exportsRef,
  canShowNewSale,
  theme,
  userDisplayName,
  userRoleLabel,
  onToggleSidebar,
  onOpenPalette,
  onToggleExports,
  onCloseExports,
  onToggleTheme,
  onToggleLocale,
}: {
  showInventory: boolean;
  isAr: boolean;
  activePageTitle: string;
  exportsOpen: boolean;
  exportsRef: React.RefObject<HTMLDivElement | null>;
  canShowNewSale: boolean;
  theme: string;
  userDisplayName: string;
  userRoleLabel: string;
  onToggleSidebar: () => void;
  onOpenPalette: () => void;
  onToggleExports: () => void;
  onCloseExports: () => void;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
}) {
  return (
    <header
      data-testid="dashboard-top-header"
      className="border-b border-border bg-white dark:bg-card pt-safe shrink-0 z-20"
    >
      <div className="min-h-[56px] sm:min-h-[64px] px-2 sm:px-4 lg:px-6 flex max-[410px]:flex-wrap max-[410px]:py-1 items-center justify-between gap-1.5 sm:gap-3">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink">
          <button
            type="button"
            onClick={onToggleSidebar}
            data-testid="header-menu-btn"
            aria-label={isAr ? 'فتح القائمة' : 'Open menu'}
            className="size-[44px] hover:bg-secondary rounded-xl flex items-center justify-center md:hidden shrink-0"
          >
            <Menu size={20} />
          </button>

          <div className="flex items-center gap-2 text-base min-w-0">
            <Link
              href="/dashboard"
              className="text-muted-foreground hover:text-foreground font-medium hidden xl:inline whitespace-nowrap shrink-0"
            >
              ZONE ERP
            </Link>
            <span className="text-muted-foreground/40 hidden xl:inline shrink-0">/</span>
            <span
              className="font-bold text-foreground leading-tight break-words line-clamp-2"
              title={activePageTitle}
            >
              {activePageTitle}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenPalette}
          className="hidden xl:flex items-center justify-between gap-3 flex-1 max-w-xs min-w-[200px] min-h-[44px] px-3.5 rounded-xl bg-background border border-border hover:border-primary/40 text-xs text-muted-foreground transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search size={14} className="shrink-0" />
            <span className="truncate">
              {isAr ? 'بحث سريع عن شاشة أو تقرير...' : 'Quick search screens & reports...'}
            </span>
          </span>
          <kbd className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-secondary text-muted-foreground shrink-0">
            Ctrl K
          </kbd>
        </button>

        <div className="flex items-center max-[410px]:w-full max-[410px]:justify-between gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenPalette}
            data-testid="header-search-btn"
            aria-label={isAr ? 'بحث سريع' : 'Quick search'}
            className="xl:hidden size-[44px] rounded-xl bg-background border border-border hover:bg-secondary flex items-center justify-center text-muted-foreground"
          >
            <Search size={19} />
          </button>

          <QuickExportsPopover
            showInventory={showInventory}
            isAr={isAr}
            exportsOpen={exportsOpen}
            exportsRef={exportsRef}
            onToggleExports={onToggleExports}
            onCloseExports={onCloseExports}
          />

          {canShowNewSale && (
            <Link
              href="/sales"
              className="hidden sm:flex min-h-[44px] px-3.5 rounded-xl border border-primary/45 text-accent-foreground hover:bg-accent text-xs font-bold items-center gap-1.5 transition-opacity whitespace-nowrap shrink-0"
            >
              <Plus size={15} />
              <span className="hidden sm:inline">{isAr ? 'أوردر جديد' : 'New Sale'}</span>
            </Link>
          )}

          <FontSizeControls isAr={isAr} />

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === 'dark'
                ? localizedText(isAr, 'التبديل إلى الوضع الفاتح', 'Switch to light mode')
                : localizedText(isAr, 'التبديل إلى الوضع الليلي', 'Switch to dark mode')
            }
            className="size-[44px] rounded-xl bg-background border border-border hover:bg-secondary flex items-center justify-center transition-colors shrink-0"
          >
            {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
          </button>

          <button
            type="button"
            data-leave
            onClick={onToggleLocale}
            aria-label={isAr ? 'EN – Switch to English' : 'عربي – التبديل للعربية'}
            className="min-h-[44px] min-w-[44px] justify-center px-2 sm:px-3 rounded-xl bg-background border border-border hover:bg-secondary text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
          >
            <Globe size={14} />
            <span>{isAr ? 'EN' : 'عربي'}</span>
          </button>

          <div className="hidden lg:flex items-center gap-2.5 ps-2 border-s border-border shrink-0">
            <div className="text-end leading-tight">
              <div className="text-xs font-bold text-foreground max-w-[120px] truncate">{userDisplayName}</div>
              <div className="text-[11px] text-muted-foreground">{userRoleLabel}</div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-extrabold text-sm shrink-0">
              {userDisplayName[0].toUpperCase()}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  useViewportLock();
  const t = useTranslations();
  const tNav = useTranslations('Navigation');
  const locale = useLocale();
  const isAr = locale === 'ar';
  const router = useRouter();
  const pathname = usePathname();
  const { theme, toggleTheme } = useMobileTheme();

  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)');
    const resetMenu = () => {
      setSidebarOpen(false);
      setIsCollapsed(false);
    };
    desktop.addEventListener('change', resetMenu);
    return () => desktop.removeEventListener('change', resetMenu);
  }, []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [exportsOpen, setExportsOpen] = useState(false);
  const exportsRef = useRef<HTMLDivElement>(null);

  const [menuItems, setMenuItems] = useState<MenuItem[]>(() => mobileCache.peek<MenuItem[]>('desktop:menu') ?? []);
  const [loadingAccess, setLoadingAccess] = useState(true);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(
    () => mobileCache.peek<CurrentUser>('shell:user') ?? null,
  );

  useEffect(() => {
    let cancelled = false;
    let warmupTimer: number | undefined;

    mobileCache
      .getOrFetch(
        'desktop:menu',
        async () => {
          const items = await getMenuItemsForUser();
          return Array.isArray(items) ? (items as MenuItem[]) : [];
        },
        { ttlMs: 120_000, tags: [MOBILE_CACHE_TAGS.USER_SESSION] },
      )
      .then((items) => {
        if (cancelled) return;
        setMenuItems(items);
        warmupTimer = scheduleDashboardWarmup(items, () => cancelled);
      })
      .catch(() => {});

    mobileCache
      .getOrFetch('shell:user', async () => (await getCurrentUser()) as CurrentUser | null, {
        ttlMs: 120_000,
        tags: [MOBILE_CACHE_TAGS.USER_SESSION],
      })
      .then((user) => {
        if (!cancelled) setCurrentUser(user);
      })
      .catch(() => {
        if (!cancelled) setCurrentUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingAccess(false);
      });

    return () => {
      cancelled = true;
      if (warmupTimer !== undefined) {
        window.clearTimeout(warmupTimer);
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!exportsOpen) return;
    const onClick = (e: MouseEvent) => {
      if (exportsRef.current && !exportsRef.current.contains(e.target as Node)) {
        setExportsOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [exportsOpen]);

  const handleCloseSidebar = useCallback(() => setSidebarOpen(false), []);
  const handleToggleSidebar = useCallback(() => setSidebarOpen((prev) => !prev), []);
  const handleToggleCollapse = useCallback(() => setIsCollapsed((c) => !c), []);
  const handleOpenPalette = useCallback(() => setPaletteOpen(true), []);
  const handleClosePalette = useCallback(() => setPaletteOpen(false), []);
  const handleToggleExports = useCallback(() => setExportsOpen((o) => !o), []);
  const handleCloseExports = useCallback(() => setExportsOpen(false), []);
  const handlePaletteNavigate = useCallback((to: string) => router.push(to), [router]);

  const handleSignOut = useCallback(async () => {
    mobileCache.clear();
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'same-origin',
      });
    } finally {
      window.location.assign(`/${locale}/login`);
    }
  }, [locale]);

  const toggleLocale = useCallback(() => {
    router.replace(pathname, { locale: locale === 'en' ? 'ar' : 'en' });
  }, [locale, pathname, router]);

  const rawMobileAppUrl = (process.env.NEXT_PUBLIC_MOBILE_APP_URL || '').trim();
  const mobileAppUrl = rawMobileAppUrl.endsWith('/') ? rawMobileAppUrl.slice(0, -1) : rawMobileAppUrl;

  const switchToMobile = useMemo(() => {
    if (!mobileAppUrl) return undefined;
    return () => {
      window.location.assign(`${mobileAppUrl}/${locale}/m`);
    };
  }, [locale, mobileAppUrl]);

  const { overviewItems, salesItems, inventoryItems, supplierItems, managementItems } = useMemo(
    () => ({
      overviewItems: menuItems.filter((i) => OVERVIEW_ROUTES.has(i.to)),
      salesItems: menuItems.filter((i) => SALES_ROUTES.has(i.to)),
      inventoryItems: menuItems.filter((i) => INVENTORY_ROUTES.has(i.to)),
      supplierItems: menuItems.filter((i) => SUPPLIER_ROUTES.has(i.to)),
      managementItems: menuItems.filter((i) => MANAGEMENT_ROUTES.has(i.to)),
    }),
    [menuItems],
  );

  const activeNavItem = useMemo(
    () => menuItems.find((item) => isNavItemActive(pathname, item.to)),
    [menuItems, pathname],
  );

  let fallbackTitle = isAr ? 'لوحة التحكم' : 'Dashboard';
  if (pathname === '/guide') {
    fallbackTitle = isAr ? 'دليل الاستخدام' : 'User Guide';
  }
  const activePageTitle = activeNavItem ? tNav(activeNavItem.translationKey) : fallbackTitle;

  const paletteNavItems = useMemo(
    () =>
      menuItems.map((item) => ({
        to: item.to,
        label: tNav(item.translationKey),
        group: item.permission,
        icon: iconMap[item.to] || LayoutDashboard,
      })),
    [menuItems, tNav],
  );

  const canAccessSales = useMemo(() => menuItems.some((m) => m.to === '/sales'), [menuItems]);
  const mobileBottomTabs = useMemo(() => buildWebsiteMobileTabs(menuItems.map((m) => m.to)), [menuItems]);
  const mobileTabColsClass = MOBILE_TAB_COLS[mobileBottomTabs.length] ?? 'grid-cols-2';
  const isMenuTabActive =
    isSidebarOpen ||
    !mobileBottomTabs.some((tab) => tab.href && (pathname === tab.href || pathname.startsWith(tab.href + '/')));

  const userDisplayName = currentUser?.name || currentUser?.username || t('Common.user');
  const userRoleLabel = currentUser?.role || t('Common.loading');
  const sidebarTranslateClass = getSidebarTranslateClass(isSidebarOpen, isAr);

  return (
    <div
      data-testid="website-dashboard-shell"
      className="fixed inset-0 h-dvh flex w-full bg-background text-foreground overflow-hidden print:static print:h-auto print:overflow-visible"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {isSidebarOpen && <div className="fixed inset-0 bg-black/50 z-40 md:hidden" onClick={handleCloseSidebar} />}

      <aside
        data-testid="website-sidebar"
        className={clsx(
          'fixed inset-y-0 md:relative md:inset-auto z-50 md:z-auto h-dvh md:h-full max-h-full min-h-0 overflow-hidden bg-card border-border flex flex-col transition-[width,translate,transform] duration-150 shrink-0 print:hidden',
          isCollapsed ? 'md:w-[68px] w-56' : 'w-56 xl:w-60',
          isAr ? 'right-0 border-l' : 'left-0 border-r',
          !isSidebarOpen && 'invisible md:visible',
          sidebarTranslateClass,
        )}
      >
        <SidebarBrandHeader
          isCollapsed={isCollapsed}
          isAr={isAr}
          onCloseSidebar={handleCloseSidebar}
          onToggleCollapse={handleToggleCollapse}
        />

        <nav
          data-testid="website-sidebar-nav"
          aria-label={isAr ? 'قائمة التنقل الجانبية' : 'Sidebar navigation'}
          className="flex-1 min-h-0 py-3 pb-4 overflow-y-auto overflow-x-hidden overscroll-y-contain touch-scroll sidebar-scroll [scrollbar-gutter:stable]"
        >
          <SidebarGroup
            id="overview"
            pathname={pathname}
            collapsed={isCollapsed}
            onNavigate={handleCloseSidebar}
            items={overviewItems}
          />
          <SidebarGroup
            id="suppliers"
            pathname={pathname}
            collapsed={isCollapsed}
            onNavigate={handleCloseSidebar}
            items={supplierItems}
          />
          <SidebarGroup
            id="sales"
            pathname={pathname}
            collapsed={isCollapsed}
            onNavigate={handleCloseSidebar}
            items={salesItems}
          />
          <SidebarGroup
            id="inventory"
            pathname={pathname}
            collapsed={isCollapsed}
            onNavigate={handleCloseSidebar}
            items={inventoryItems}
          />
          <SidebarGroup
            id="management"
            pathname={pathname}
            collapsed={isCollapsed}
            onNavigate={handleCloseSidebar}
            items={managementItems}
          />
        </nav>

        <SidebarFooterActions
          isAr={isAr}
          isCollapsed={isCollapsed}
          switchToMobile={switchToMobile}
          logoutLabel={t('Navigation.logout')}
          onCloseSidebar={handleCloseSidebar}
          onSignOut={handleSignOut}
        />
      </aside>

      <main className="flex-1 flex flex-col h-full overflow-hidden min-w-0">
        <DashboardTopHeader
          showInventory={canViewInventoryReport(currentUser)}
          isAr={isAr}
          activePageTitle={activePageTitle}
          exportsOpen={exportsOpen}
          exportsRef={exportsRef}
          canShowNewSale={canAccessSales && pathname !== '/sales' && pathname !== '/dashboard'}
          theme={theme}
          userDisplayName={userDisplayName}
          userRoleLabel={userRoleLabel}
          onToggleSidebar={handleToggleSidebar}
          onOpenPalette={handleOpenPalette}
          onToggleExports={handleToggleExports}
          onCloseExports={handleCloseExports}
          onToggleTheme={toggleTheme}
          onToggleLocale={toggleLocale}
        />

        <div
          data-testid="website-dashboard-scroll"
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain touch-scroll mb-[calc(64px+env(safe-area-inset-bottom))] p-3 sm:p-4 md:mb-0 lg:p-5 bg-background print:mb-0 print:overflow-visible print:p-0"
        >
          <div className="@container max-w-[1440px] mx-auto min-w-0">
            <Suspense
              fallback={
                <p role="status" className="p-4 text-sm text-muted-foreground">
                  {isAr ? 'جارٍ التحميل…' : 'Loading…'}
                </p>
              }
            >
              <DraftGuard />
              <RouteAccess path={pathname} user={currentUser} loading={loadingAccess} ar={isAr}>
                {children}
              </RouteAccess>
            </Suspense>
          </div>
        </div>
      </main>

      <nav
        data-testid="website-mobile-bottom-nav"
        aria-label={isAr ? 'التنقل السريع للموبايل' : 'Mobile quick navigation'}
        className="md:hidden print:hidden fixed bottom-0 inset-x-0 z-30 bg-card border-t border-border pb-safe shadow-sm"
      >
        <div className={clsx('max-w-3xl mx-auto grid min-h-[64px] items-stretch', mobileTabColsClass)}>
          {mobileBottomTabs.map((tab) => (
            <MobileBottomNavItem
              key={tab.id}
              tab={tab}
              isAr={isAr}
              pathname={pathname}
              isSidebarOpen={isSidebarOpen}
              isMenuTabActive={isMenuTabActive}
              onToggleSidebar={handleToggleSidebar}
              onCloseSidebar={handleCloseSidebar}
            />
          ))}
        </div>
      </nav>

      {paletteOpen && (
        <CommandPalette
          open={paletteOpen}
          onClose={handleClosePalette}
          locale={locale}
          navItems={paletteNavItems}
          showInventory={canViewInventoryReport(currentUser)}
          onNavigate={handlePaletteNavigate}
          onToggleTheme={toggleTheme}
          theme={theme}
          onToggleLocale={toggleLocale}
          onSwitchToMobile={switchToMobile}
        />
      )}
    </div>
  );
}

export type DashboardLayoutProps = {
  children: React.ReactNode;
};
