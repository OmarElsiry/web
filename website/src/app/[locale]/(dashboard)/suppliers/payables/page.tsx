'use client';

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { ChevronLeft, ChevronRight, Wallet } from 'lucide-react';
import { getSuppliersOverview, type SuppliersDashboardPayload } from '@/app/actions/suppliers';
import { useSupplierResource } from '@/components/suppliers/useSupplierResource';
import { Link } from '@/i18n/routing';

export default function SupplierPayablesPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const Arrow = isAr ? ChevronLeft : ChevronRight;
  const { data: overview, loadError, refresh } = useSupplierResource(getSuppliersOverview);
  const [query, setQuery] = useState('');
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP' });

  const search = query.trim().toLocaleLowerCase(locale);
  const suppliers = overview?.suppliers.filter((supplier) =>
    supplier.balance > 0 && (supplier.name.toLocaleLowerCase(locale).includes(search) || supplier.phone?.includes(search)),
  ) ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-4" dir={isAr ? 'rtl' : 'ltr'} data-testid="supplier-payables-page">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h1 className="text-xl font-bold sm:text-2xl">{isAr ? 'مستحقات الموردين' : 'Supplier payables'}</h1>
        <Link href="/suppliers" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-primary hover:underline">
          {isAr ? 'كل الموردين' : 'All suppliers'} <Arrow size={16} />
        </Link>
      </header>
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
            <div>
              <p className="text-sm text-muted-foreground">{isAr ? 'إجمالي المستحق للموردين' : 'Total outstanding'}</p>
              <p className="mt-1 text-2xl font-black tabular-nums" data-testid="supplier-payables-total">{money.format(overview.totalOwedToSuppliers)}</p>
            </div>
            <Wallet aria-hidden="true" className="size-5 shrink-0 text-primary" />
          </div>
          {overview.suppliersWithDebtCount > 0 && (
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={isAr ? 'ابحث عن مورد' : 'Search for a supplier'}
              placeholder={isAr ? 'اسم المورد أو رقم الهاتف' : 'Supplier name or phone'}
              className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-primary"
            />
          )}
          <SupplierBalances suppliers={suppliers} isAr={isAr} hasSearch={Boolean(search)} money={money} />
        </>
      )}
    </div>
  );
}

function SupplierBalances({ suppliers, isAr, hasSearch, money }: {
  suppliers: SuppliersDashboardPayload['suppliers'];
  isAr: boolean;
  hasSearch: boolean;
  money: Intl.NumberFormat;
}) {
  const Arrow = isAr ? ChevronLeft : ChevronRight;
  return suppliers.length > 0 ? (
            <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
              {suppliers.map((supplier) => (
                <li key={supplier.id}>
                  <Link href={`/suppliers/${encodeURIComponent(supplier.id)}`} className="flex min-h-14 items-center gap-3 rounded-xl px-4 py-2 text-sm hover:bg-secondary/60 focus-visible:outline-primary">
                    <span className="min-w-0 flex-1 break-words font-bold">{supplier.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-red-700 dark:text-red-400">{money.format(supplier.balance)}</span>
                    <Arrow size={16} className="shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
              {hasSearch ? (isAr ? 'لا توجد نتائج مطابقة.' : 'No matching suppliers.') : (isAr ? 'لا توجد مستحقات للموردين حالياً.' : 'No outstanding supplier balances.')}
            </p>
          );
}
