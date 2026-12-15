'use client';

import { ChevronLeft, ChevronRight, Plus, Search, Truck } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useMemo, useState } from 'react';
import type { SupplierOverviewItem } from '@/app/actions/suppliers';
import { supplierCopy } from './supplier-copy';

export function normalizeSupplierSearch(value: string, locale: string) {
  return value
    .trim()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16))
    .toLocaleLowerCase(locale);
}

export function matchesSupplier(supplier: SupplierOverviewItem, search: string, locale: string) {
  if (!search) return true;
  if (normalizeSupplierSearch(supplier.name, locale).includes(search)) return true;
  const phone = normalizeSupplierSearch(supplier.phone ?? '', locale);
  const phoneSearch = search.replace(/[^\d]/g, '');
  return Boolean(
    phoneSearch && /^[\d\s()+.-]+$/.test(search) && phone.replace(/[^\d]/g, '').includes(phoneSearch),
  );
}

const avatarColors = [
  'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200',
  'bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200',
  'bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200',
  'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
];

export function SupplierAvatar({ supplier }: { supplier: Pick<SupplierOverviewItem, 'id' | 'name'> }) {
  const initials = supplier.name
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase();
  const color =
    avatarColors[
      Array.from(supplier.id).reduce((total, char) => total + char.charCodeAt(0), 0) % avatarColors.length
    ];

  return (
    <span
      aria-hidden="true"
      className={`grid size-9 shrink-0 place-items-center rounded-xl text-xs font-bold ${color}`}
    >
      {initials || <Truck size={16} />}
    </span>
  );
}

export function SupplierSearchToolbar({
  query,
  onSearch,
  onAdd,
}: {
  query: string;
  onSearch: (value: string) => void;
  onAdd: () => void;
}) {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const copy = supplierCopy(locale);

  function handleOnSearch(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onSearch(event.target.value);
  }
  return (
    <div className="flex items-stretch gap-2">
      <label className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-2.5 focus-within:border-orange-700 focus-within:ring-1 focus-within:ring-orange-700 dark:border-neutral-700 dark:bg-neutral-900">
        <Search aria-hidden size={16} className="shrink-0 text-muted-foreground" />
        <span className="sr-only">{copy.searchByNameOrPhone}</span>
        <input
          type="search"
          value={query}
          onChange={handleOnSearch}
          placeholder={isAr ? 'بحث عن مورد' : 'Search suppliers'}
          className="w-full min-w-0 bg-transparent text-sm outline-none"
        />
      </label>
      <button
        type="button"
        onClick={onAdd}
        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2.5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700"
      >
        <Plus aria-hidden size={16} />
        {isAr ? 'إضافة مورد جديد' : 'Add supplier'}
      </button>
    </div>
  );
}

export function ReceiptSupplierPicker({
  suppliers,
  onSelect,
  onAdd,
}: {
  suppliers: SupplierOverviewItem[];
  onSelect: (supplier: SupplierOverviewItem) => void;
  onAdd: () => void;
}) {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const copy = supplierCopy(locale);
  const Arrow = isAr ? ChevronLeft : ChevronRight;
  const [query, setQuery] = useState('');
  const search = normalizeSupplierSearch(query, locale);
  const matching = useMemo(
    () => suppliers.filter((supplier) => matchesSupplier(supplier, search, locale)),
    [suppliers, search, locale],
  );

  return (
    <section aria-label={isAr ? 'اختيار المورد' : 'Choose a supplier'}>
      <div className="sticky -top-4 z-10 -mx-5 -mt-4 border-b border-neutral-200 bg-white px-5 py-3 dark:border-neutral-800 dark:bg-[#181B21]">
        <SupplierSearchToolbar query={query} onSearch={setQuery} onAdd={onAdd} />
      </div>

      {matching.length ? (
        <ul className="mt-3 space-y-2">
          {matching.map((supplier) => {
            function handleOnSelect() {
              return onSelect(supplier);
            }
            return (
              <li key={supplier.id}>
                <button
                  type="button"
                  onClick={handleOnSelect}
                  className="flex min-h-14 w-full min-w-0 items-center gap-3 rounded-xl border border-border bg-secondary/40 px-3 py-3 text-start hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-orange-700 dark:hover:bg-neutral-800"
                >
                  <SupplierAvatar supplier={supplier} />
                  <span className={`min-w-0 flex-1 ${isAr ? 'text-right' : 'text-left'}`}>
                    <span dir="auto" className="block break-words text-base font-bold">
                      {supplier.name}
                    </span>
                    {supplier.phone && (
                      <span
                        dir="auto"
                        className="block break-words text-xs text-neutral-600 dark:text-neutral-400"
                      >
                        {supplier.phone}
                      </span>
                    )}
                  </span>
                  <span className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-brand px-3 text-sm font-bold text-white">
                    {isAr ? 'اختيار' : 'Select'} <Arrow aria-hidden size={16} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p role="status" className="py-5 text-sm text-neutral-600 dark:text-neutral-300">
          {search ? copy.noMatchingSuppliers : copy.emptyDirectory}
        </p>
      )}
    </section>
  );
}
