'use client';

import { localizedText } from '@/lib/localized-text';
import { useState, useCallback, useMemo } from 'react';
import { useLocale } from 'next-intl';
import {
  Truck,
  Plus,
  Search,
  UserPlus,
  ChevronLeft,
  ChevronRight,
  Phone,
  CheckCircle2,
  Wallet,
  Calendar,
} from 'lucide-react';
import clsx from 'clsx';
import {
  getSuppliersOverview,
  type SupplierOverviewItem,
  type SuppliersDashboardPayload,
} from '@/app/actions/suppliers';
import { RecordSupplyModal, PaySupplierModal, NewSupplierModal } from '@/components/suppliers/SupplierModals';
import { Link } from '@/i18n/routing';
import { useSupplierResource } from '@/components/suppliers/useSupplierResource';
import { SupplierPayablesLink, SupplierPaymentButton } from '@/components/suppliers/SupplierPaymentActions';

function formatShortDate(iso: string | null, locale: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(locale, { day: '2-digit', month: 'short' });
}

function SupplierRowCard({
  supplier,
  isAr,
  locale,
  currency,
  onQuickPay,
  onQuickSupply,
}: {
  supplier: SupplierOverviewItem;
  isAr: boolean;
  locale: string;
  currency: string;
  onQuickPay: (s: SupplierOverviewItem) => void;
  onQuickSupply: (s: SupplierOverviewItem) => void;
}) {
  const hasDebt = supplier.balance > 0;
  const ArrowIcon = isAr ? ChevronLeft : ChevronRight;
  const owedLabel = isAr ? 'عليا له' : 'Owed';
  const settledLabel = isAr ? 'خالص' : 'Settled';
  const badgeLabel = hasDebt ? owedLabel : settledLabel;

  function handleOnQuickPay() {
    return onQuickPay(supplier);
  }
  function handleOnQuickSupply() {
    return onQuickSupply(supplier);
  }
  return (
    <div
      data-testid={`supplier-card-${supplier.id}`}
      className="group rounded-2xl border border-border bg-card hover:border-primary/40 transition-colors p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs"
    >
      <Link
        href={`/suppliers/${encodeURIComponent(supplier.id)}`}
        data-testid={`supplier-open-detail-${supplier.id}`}
        className="flex-1 min-w-0 text-start flex items-center justify-between sm:justify-start gap-3 cursor-pointer"
      >
        <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary font-black text-sm flex items-center justify-center shrink-0">
          {supplier.name.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm sm:text-[15px] font-black text-foreground truncate">{supplier.name}</h3>
            <span
              className={clsx(
                'px-2 py-0.5 rounded-full text-[10px] font-black',
                hasDebt
                  ? 'bg-red-500/12 text-red-700 dark:text-red-400'
                  : 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-400',
              )}
            >
              {badgeLabel}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground mt-1">
            {supplier.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone size={11} />
                {supplier.phone}
              </span>
            )}
            <span>
              {isAr ? 'إجمالي التوريدات:' : 'Billed:'}{' '}
              <strong className="text-foreground/85 tabular-nums">
                {supplier.totalBilled.toLocaleString(locale)} {currency}
              </strong>
            </span>
            <span>
              {isAr ? 'المدفوع:' : 'Paid:'}{' '}
              <strong className="text-emerald-800 dark:text-emerald-400 tabular-nums">
                {supplier.totalPaid.toLocaleString(locale)} {currency}
              </strong>
            </span>
            {supplier.lastActivityAt && (
              <span className="inline-flex items-center gap-1">
                <Calendar size={11} />
                {formatShortDate(supplier.lastActivityAt, locale)}
              </span>
            )}
          </div>
        </div>
      </Link>

      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/60 shrink-0">
        <div className="text-start sm:text-end pe-1">
          <div className="text-[10px] font-bold text-muted-foreground">
            {isAr ? 'المتبقي عليّ له' : 'Remaining Owed'}
          </div>
          <div
            data-testid={`supplier-balance-${supplier.id}`}
            className={clsx(
              'text-sm sm:text-base font-black tabular-nums',
              hasDebt ? 'text-red-700 dark:text-red-400' : 'text-emerald-800 dark:text-emerald-400',
            )}
          >
            {supplier.balance.toLocaleString(locale)} {currency}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {hasDebt && (
            <SupplierPaymentButton
              isAr={isAr}
              supplierName={supplier.name}
              testId={`supplier-quick-pay-${supplier.id}`}
              onClick={handleOnQuickPay}
            />
          )}
          <button
            type="button"
            data-testid={`supplier-quick-supply-${supplier.id}`}
            onClick={handleOnQuickSupply}
            className="min-h-11 min-w-11 justify-center px-2.5 rounded-xl border border-border bg-secondary/40 hover:bg-secondary text-xs font-bold transition-colors inline-flex items-center gap-1"
            title={isAr ? 'استلام بضاعة' : 'Receive Goods'}
          >
            <Plus size={14} />
            <span className="hidden sm:inline">{isAr ? 'استلام بضاعة' : 'Receive goods'}</span>
          </button>
          <Link
            href={`/suppliers/${encodeURIComponent(supplier.id)}`}
            aria-label={isAr ? 'عرض التفاصيل' : 'View details'}
            className="size-11 rounded-xl border border-border/70 hover:bg-secondary flex items-center justify-center text-muted-foreground"
          >
            <ArrowIcon size={16} />
          </Link>
        </div>
      </div>
    </div>
  );
}

function SuppliersSummaryBanner({
  overview,
  isAr,
  locale,
  currency,
}: {
  overview: SuppliersDashboardPayload;
  isAr: boolean;
  locale: string;
  currency: string;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
      <div className="rounded-2xl border border-red-500/25 bg-red-500/6 px-4 py-3 flex items-center justify-between gap-2">
        <div className="grid min-w-0 flex-1 items-center gap-1 sm:grid-cols-[1fr_auto] lg:grid-cols-1">
          <p className="text-base font-semibold text-red-700 dark:text-red-300">
            {isAr ? 'المستحق للموردين' : 'Total Owed to Suppliers'}
          </p>
          <p
            data-testid="total-owed-to-suppliers"
            className="sm:row-span-2 lg:row-auto text-xl font-bold wrap-anywhere text-red-700 dark:text-red-400 tabular-nums mt-0.5"
          >
            {overview.totalOwedToSuppliers.toLocaleString(locale)} {currency}
          </p>
          <p className="text-sm text-muted-foreground">
            {isAr
              ? `${overview.suppliersWithDebtCount} مورد له مستحقات`
              : `${overview.suppliersWithDebtCount} suppliers with open balance`}
          </p>
        </div>
        <div className="order-first h-10 w-10 rounded-xl bg-red-500/15 text-red-700 dark:text-red-400 flex items-center justify-center shrink-0">
          <Wallet size={20} />
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card px-4 py-3 flex items-center justify-between gap-2">
        <div className="grid min-w-0 flex-1 items-center gap-1 sm:grid-cols-[1fr_auto] lg:grid-cols-1">
          <p className="text-base font-semibold text-muted-foreground">
            {isAr ? 'قيمة البضاعة المستلمة' : 'Total Goods Received'}
          </p>
          <p
            data-testid="total-billed-all-suppliers"
            className="sm:row-span-2 lg:row-auto text-xl font-bold wrap-anywhere text-foreground tabular-nums mt-0.5"
          >
            {overview.totalBilledAllSuppliers.toLocaleString(locale)} {currency}
          </p>
          <p className="text-sm text-muted-foreground">
            {isAr
              ? `إجمالي الموردين: ${overview.suppliers.length}`
              : `Total suppliers: ${overview.suppliers.length}`}
          </p>
        </div>
        <div className="order-first h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <Truck size={20} />
        </div>
      </div>

      <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/6 px-4 py-3 flex items-center justify-between gap-2">
        <div className="grid min-w-0 flex-1 items-center gap-1 sm:grid-cols-[1fr_auto] lg:grid-cols-1">
          <p className="text-base font-semibold text-emerald-700 dark:text-emerald-300">
            {isAr ? 'إجمالي المدفوع' : 'Total Paid to Suppliers'}
          </p>
          <p
            data-testid="total-paid-all-suppliers"
            className="sm:row-span-2 lg:row-auto text-xl font-bold wrap-anywhere text-emerald-800 dark:text-emerald-400 tabular-nums mt-0.5"
          >
            {overview.totalPaidAllSuppliers.toLocaleString(locale)} {currency}
          </p>
          <p className="text-sm text-muted-foreground">
            {isAr ? 'مدفوعات نقدية وتحويلات' : 'Cash & transfer payments'}
          </p>
        </div>
        <div className="order-first h-10 w-10 rounded-xl bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <CheckCircle2 size={20} />
        </div>
      </div>
    </div>
  );
}

type SupplierFilter = 'all' | 'owed' | 'settled';

function filterSuppliersList(
  suppliers: SupplierOverviewItem[],
  search: string,
  filterMode: SupplierFilter,
): SupplierOverviewItem[] {
  const q = search.trim().toLowerCase();
  return suppliers.filter((s) => {
    if (filterMode === 'owed' && s.balance <= 0) return false;
    if (filterMode === 'settled' && s.balance > 0) return false;
    if (!q) return true;
    const matchesName = s.name.toLowerCase().includes(q);
    const matchesPhone = Boolean(s.phone && s.phone.toLowerCase().includes(q));
    const matchesAddr = Boolean(s.address && s.address.toLowerCase().includes(q));
    return matchesName || matchesPhone || matchesAddr;
  });
}

function SuppliersListSection({
  loading,
  filtered,
  suppliers,
  isAr,
  locale,
  currency,
  onQuickPay,
  onQuickSupply,
}: {
  loading: boolean;
  filtered: boolean;
  suppliers: SupplierOverviewItem[];
  isAr: boolean;
  locale: string;
  currency: string;
  onQuickPay: (supplier: SupplierOverviewItem) => void;
  onQuickSupply: (supplier: SupplierOverviewItem) => void;
}) {
  if (loading) {
    return (
      <div className="rounded-2xl border border-border bg-card py-12 text-center text-xs font-bold text-muted-foreground">
        {isAr ? 'جاري تحميل بيانات الموردين...' : 'Loading suppliers...'}
      </div>
    );
  }

  if (suppliers.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card py-12 px-4 text-center space-y-2.5">
        <Truck size={32} className="mx-auto text-muted-foreground/30" />
        <p className="text-sm font-black text-foreground">
          {filtered
            ? localizedText(isAr, 'لا توجد نتائج مطابقة', 'No matching suppliers')
            : localizedText(isAr, 'لا يوجد موردون حالياً', 'No suppliers yet')}
        </p>
        {!filtered && (
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            {isAr
              ? 'اضغط على "استلام بضاعة من مورد" لتسجيل أول توريدة وتحديد المبلغ المدفوع والمتبقي بكل سهولة.'
              : 'Use Receive Goods to record your first supplier shipment.'}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {suppliers.map((supplier) => (
        <SupplierRowCard
          key={supplier.id}
          supplier={supplier}
          isAr={isAr}
          locale={locale}
          currency={currency}
          onQuickPay={onQuickPay}
          onQuickSupply={onQuickSupply}
        />
      ))}
    </div>
  );
}

export default function SuppliersPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const currency = isAr ? 'ج.م' : 'EGP';

  const { data, loadError, refresh: refreshOverview } = useSupplierResource(getSuppliersOverview);
  const overview = data ?? EMPTY_OVERVIEW;
  const loading = !data && !loadError;
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<SupplierFilter>('all');

  const [supplyModalOpen, setSupplyModalOpen] = useState(false);
  const [supplyTargetSupplierId, setSupplyTargetSupplierId] = useState<string | null>(null);
  const [payTargetSupplier, setPayTargetSupplier] = useState<SupplierOverviewItem | null>(null);
  const [newSupplierModalOpen, setNewSupplierModalOpen] = useState(false);

  const handleOpenNewSupply = useCallback((supplier?: SupplierOverviewItem) => {
    setSupplyTargetSupplierId(supplier?.id ?? null);
    setSupplyModalOpen(true);
  }, []);

  const handleOpenPay = useCallback((supplier: SupplierOverviewItem) => {
    setPayTargetSupplier(supplier);
  }, []);

  const filteredSuppliers = useMemo(
    () => filterSuppliersList(overview.suppliers, search, filterMode),
    [overview.suppliers, search, filterMode],
  );

  function triggerOpenNewSupply() {
    return handleOpenNewSupply();
  }
  function handleSetNewSupplierModalOpen() {
    return setNewSupplierModalOpen(true);
  }
  function handleSetSupplyModalOpen() {
    return setSupplyModalOpen(false);
  }
  function handleRecordSupplyModalSuccess() {
    setSupplyModalOpen(false);
    refreshOverview();
  }
  function handleSetPayTargetSupplier() {
    return setPayTargetSupplier(null);
  }
  function handlePaySupplierModalSuccess() {
    setPayTargetSupplier(null);
    refreshOverview();
  }
  function handleSetNewSupplierModalOpen2() {
    return setNewSupplierModalOpen(false);
  }
  function handleNewSupplierModalSuccess() {
    setNewSupplierModalOpen(false);
    refreshOverview();
  }
  return (
    <div
      data-testid="suppliers-page"
      className="workspace-content max-w-4xl mx-auto space-y-4"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            {isAr ? 'الوارد والموردين' : 'Incoming & Suppliers'}
          </p>
          <h1 className="text-lg sm:text-xl font-black text-foreground">{isAr ? 'الموردون' : 'Suppliers'}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SupplierPayablesLink isAr={isAr} />
          <button
            type="button"
            data-testid="open-record-supply-btn"
            onClick={triggerOpenNewSupply}
            className="min-h-[44px] px-3 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-sm font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <Truck size={15} />
            <span>{isAr ? 'استلام بضاعة' : 'Receive goods'}</span>
          </button>
          <button
            type="button"
            data-testid="open-new-supplier-btn"
            onClick={handleSetNewSupplierModalOpen}
            className="min-h-11 px-3 rounded-xl border border-border bg-card hover:bg-secondary text-sm font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <UserPlus size={15} />
            <span>{isAr ? 'مورد جديد' : 'New supplier'}</span>
          </button>
        </div>
      </div>

      {loadError ? (
        <div role="alert" className="rounded-2xl border border-border bg-card p-4 text-sm">
          {isAr ? 'تعذر تحميل بيانات الموردين.' : 'Could not load supplier data.'}{' '}
          <button type="button" onClick={refreshOverview} className="font-bold text-primary underline">
            {isAr ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      ) : (
        !loading && <SuppliersSummaryBanner overview={overview} isAr={isAr} locale={locale} currency={currency} />
      )}

      <SupplierFilters
        isAr={isAr}
        search={search}
        filterMode={filterMode}
        setSearch={setSearch}
        setFilterMode={setFilterMode}
      />

      {!loadError && (
        <SuppliersListSection
          loading={loading}
          filtered={Boolean(search.trim()) || filterMode !== 'all'}
          suppliers={filteredSuppliers}
          isAr={isAr}
          locale={locale}
          currency={currency}
          onQuickPay={handleOpenPay}
          onQuickSupply={handleOpenNewSupply}
        />
      )}

      {supplyModalOpen && (
        <RecordSupplyModal
          isOpen={supplyModalOpen}
          isAr={isAr}
          locale={locale}
          currency={currency}
          suppliers={overview.suppliers}
          initialSupplierId={supplyTargetSupplierId}
          onClose={handleSetSupplyModalOpen}
          onSuccess={handleRecordSupplyModalSuccess}
        />
      )}

      {payTargetSupplier && (
        <PaySupplierModal
          supplier={payTargetSupplier}
          isAr={isAr}
          locale={locale}
          currency={currency}
          onClose={handleSetPayTargetSupplier}
          onSuccess={handlePaySupplierModalSuccess}
        />
      )}

      {newSupplierModalOpen && (
        <NewSupplierModal
          isOpen={newSupplierModalOpen}
          isAr={isAr}
          onClose={handleSetNewSupplierModalOpen2}
          onSuccess={handleNewSupplierModalSuccess}
        />
      )}
    </div>
  );
}

const EMPTY_OVERVIEW: SuppliersDashboardPayload = {
  suppliers: [],
  totalOwedToSuppliers: 0,
  totalBilledAllSuppliers: 0,
  totalPaidAllSuppliers: 0,
  suppliersWithDebtCount: 0,
};

function SupplierFilters({
  isAr,
  search,
  filterMode,
  setSearch,
  setFilterMode,
}: {
  isAr: boolean;
  search: string;
  filterMode: SupplierFilter;
  setSearch: (value: string) => void;
  setFilterMode: (value: SupplierFilter) => void;
}) {
  const filterTabs = [
    { id: 'all' as const, label: isAr ? 'الكل' : 'All' },
    { id: 'owed' as const, label: isAr ? 'عليّ لهم فلوس' : 'Owed' },
    { id: 'settled' as const, label: isAr ? 'خالص' : 'Settled' },
  ];
  function handleSetSearch(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setSearch(e.target.value);
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 bg-card p-2.5 rounded-2xl border border-border">
      <div className="relative flex-1 min-w-[190px]">
        <Search
          size={15}
          className="absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground pointer-events-none"
        />
        <input
          type="search"
          aria-label={isAr ? 'بحث عن مورد' : 'Search for a supplier'}
          value={search}
          onChange={handleSetSearch}
          placeholder={isAr ? 'اسم المورد أو الهاتف' : 'Supplier name or phone'}
          className="w-full h-9 ps-9 pe-3 rounded-xl bg-background border border-border text-xs font-semibold outline-none focus:border-primary"
        />
      </div>

      <div className="flex items-center gap-1">
        {filterTabs.map((tab) => {
          function handleSetFilterMode() {
            return setFilterMode(tab.id);
          }
          return (
            <button
              key={tab.id}
              type="button"
              onClick={handleSetFilterMode}
              aria-pressed={filterMode === tab.id}
              className={clsx(
                'h-8 px-3 rounded-xl text-xs font-bold transition-colors',
                filterMode === tab.id
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-secondary',
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
