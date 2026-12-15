'use client';

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { CheckCircle2, ChevronLeft, ChevronRight, CircleHelp, Wallet } from 'lucide-react';
import { getSuppliersOverview, type SupplierOverviewItem } from '@/app/actions/suppliers';
import { PaySupplierModal } from '@/components/suppliers/SupplierModals';
import { SupplierPaymentButton } from '@/components/suppliers/SupplierPaymentActions';
import { useSupplierResource } from '@/components/suppliers/useSupplierResource';
import { Link } from '@/i18n/routing';

export default function SupplierPayablesPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const { data: overview, loadError, refresh } = useSupplierResource(getSuppliersOverview);
  const [query, setQuery] = useState('');
  const [payTarget, setPayTarget] = useState<SupplierOverviewItem | null>(null);
  const [paidSupplier, setPaidSupplier] = useState<SupplierOverviewItem | null>(null);
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP' });

  const hasDebt = (overview?.suppliersWithDebtCount ?? 0) > 0;
  const search = query.trim().toLocaleLowerCase(locale);
  const suppliers =
    overview?.suppliers.filter(
      (supplier) =>
        supplier.balance > 0 &&
        (supplier.name.toLocaleLowerCase(locale).includes(search) || supplier.phone?.includes(search)),
    ) ?? [];

  function openPayment(supplier: SupplierOverviewItem) {
    setPaidSupplier(null);
    setPayTarget(supplier);
  }

  function finishPayment() {
    if (!payTarget) return;
    setPaidSupplier(payTarget);
    setPayTarget(null);
    refresh();
  }

  function handleSetQuery(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setQuery(event.target.value);
  }
  function handleSetPayTarget() {
    return setPayTarget(null);
  }
  return (
    <div
      className="workspace-content mx-auto max-w-2xl space-y-4"
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="supplier-payables-page"
    >
      <PayablesHeader isAr={isAr} hasDebt={hasDebt} showDirectory={!overview || hasDebt} />
      {paidSupplier && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-xl border border-emerald-600/30 bg-emerald-600/8 px-3 py-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
          <p role="status" className="flex items-center gap-2">
            <CheckCircle2 aria-hidden="true" size={18} className="shrink-0" />
            {isAr ? `تم تسجيل دفعة للمورد ${paidSupplier.name}.` : `Payment recorded for ${paidSupplier.name}.`}
          </p>
          <Link
            href={`/suppliers/${encodeURIComponent(paidSupplier.id)}`}
            className="inline-flex min-h-11 items-center underline"
          >
            {isAr ? 'افتح كشف الحساب' : 'Open supplier statement'}
          </Link>
        </div>
      )}
      {loadError && (
        <div role="alert" className="rounded-2xl border border-border bg-card p-4 text-sm">
          {isAr ? 'تعذر تحميل المستحقات.' : 'Could not load supplier payables.'}{' '}
          <button type="button" onClick={refresh} className="font-bold text-primary underline">
            {isAr ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      )}
      {!overview && !loadError && <p role="status">{isAr ? 'جاري التحميل…' : 'Loading…'}</p>}
      {overview && !loadError && (
        <>
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="min-w-0">
              <p className="text-[14px] text-muted-foreground">
                {isAr ? 'إجمالي المستحق للموردين' : 'Total outstanding'}
              </p>
              <p
                className="mt-1 break-words text-[24px] font-black tabular-nums"
                data-testid="supplier-payables-total"
              >
                {money.format(overview.totalOwedToSuppliers)}
              </p>
            </div>
            <Wallet aria-hidden="true" className="size-5 shrink-0 text-primary" />
          </div>
          {hasDebt && (
            <input
              type="search"
              value={query}
              onChange={handleSetQuery}
              aria-label={isAr ? 'ابحث عن مورد' : 'Search for a supplier'}
              placeholder={isAr ? 'اسم المورد أو رقم الهاتف' : 'Supplier name or phone'}
              className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-[16px] focus-visible:outline-primary"
            />
          )}
          <SupplierBalances
            suppliers={suppliers}
            isAr={isAr}
            hasSearch={Boolean(search)}
            money={money}
            onPay={openPayment}
          />
        </>
      )}
      {payTarget && (
        <PaySupplierModal
          supplier={payTarget}
          isAr={isAr}
          locale={locale}
          currency={isAr ? 'ج.م' : 'EGP'}
          onClose={handleSetPayTarget}
          onSuccess={finishPayment}
        />
      )}
    </div>
  );
}

function SupplierBalances({
  suppliers,
  isAr,
  hasSearch,
  money,
  onPay,
}: {
  suppliers: SupplierOverviewItem[];
  isAr: boolean;
  hasSearch: boolean;
  money: Intl.NumberFormat;
  onPay: (supplier: SupplierOverviewItem) => void;
}) {
  const Arrow = isAr ? ChevronLeft : ChevronRight;
  if (!suppliers.length) {
    const noSuppliers = isAr ? 'لا توجد مستحقات للموردين حالياً.' : 'No outstanding supplier balances.';
    const noMatches = isAr ? 'لا توجد نتائج مطابقة.' : 'No matching suppliers.';
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-base font-medium text-foreground">
        <p>{hasSearch ? noMatches : noSuppliers}</p>
        {!hasSearch && (
          <Link
            href="/suppliers"
            className="mt-3 inline-flex min-h-[44px] items-center rounded-xl bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90"
          >
            {isAr ? 'راجع كشوف الحساب في كل الموردين' : 'View statements in All suppliers'}
          </Link>
        )}
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
      {suppliers.map((supplier) => {
        function handleSupplierPaymentButtonClick() {
          return onPay?.(supplier);
        }
        return (
          <li key={supplier.id} className="flex flex-wrap items-center gap-2 p-3">
            <Link
              href={`/suppliers/${encodeURIComponent(supplier.id)}`}
              className="flex min-h-[44px] min-w-0 flex-1 basis-36 items-center gap-2 rounded-lg p-2 text-[14px] hover:bg-secondary/60 focus-visible:outline-primary"
            >
              <span className="min-w-0 flex-1">
                <span className="block break-words font-bold">{supplier.name}</span>
                <span className="block break-words font-semibold tabular-nums text-red-700 dark:text-red-400">
                  {money.format(supplier.balance)}
                </span>
              </span>
              <Arrow aria-hidden="true" size={16} className="shrink-0 text-muted-foreground" />
            </Link>
            <SupplierPaymentButton
              isAr={isAr}
              supplierName={supplier.name}
              testId={`supplier-payables-pay-${supplier.id}`}
              onClick={handleSupplierPaymentButtonClick}
            />
          </li>
        );
      })}
    </ul>
  );
}

function PayablesHeader({
  isAr,
  hasDebt,
  showDirectory,
}: {
  isAr: boolean;
  hasDebt: boolean;
  showDirectory: boolean;
}) {
  const Arrow = isAr ? ChevronLeft : ChevronRight;
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <div>
        <h1 className="text-xl font-bold sm:text-2xl">{isAr ? 'مستحقات الموردين' : 'Supplier payables'}</h1>
        {hasDebt && (
          <p className="mt-1 text-sm text-muted-foreground">
            {isAr
              ? 'ابحث عن المورد وسجّل دفعة جزئية أو سدّد كامل الرصيد.'
              : 'Find a supplier and record a partial payment or settle the full balance.'}
          </p>
        )}
      </div>
      <Link
        href="/guide#supplier-payables-and-payment"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
      >
        <CircleHelp size={16} aria-hidden="true" />
        {isAr ? 'إزاي أدفع لمورد؟' : 'How do I pay a supplier?'}
      </Link>
      {showDirectory && (
        <Link
          href="/suppliers"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground hover:bg-secondary"
        >
          {isAr ? 'كل الموردين' : 'All suppliers'} <Arrow size={16} />
        </Link>
      )}
    </header>
  );
}
