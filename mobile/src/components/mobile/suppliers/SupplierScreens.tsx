'use client';

import { AccountLedger } from '@/components/AccountLedger';
import { type ReactNode, useState, useTransition } from 'react';
import { EditReceiptButton, OrderEditing } from '@/components/orders/OrderEditing';
import { PaymentCorrectionButton, PaymentCorrectionDialog, paymentCorrectionNotice } from '@/components/payments/PaymentCorrectionDialog';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { useLocale } from 'next-intl';
import { matchesSupplier, normalizeSupplierSearch, SupplierAvatar, SupplierSearchToolbar } from './SupplierPicker';
import { supplierCopy } from './supplier-copy';
import { ChevronLeft, ChevronRight, CircleHelp, PackagePlus, Pencil, Search, Wallet } from 'lucide-react';
import clsx from 'clsx';
import type {
  SupplierDetailPayload,
  SupplierOverviewItem,
  SuppliersDashboardPayload,
} from '@/app/actions/suppliers';
import { Link, useRouter } from '@/i18n/routing';
import { formatEgp } from '@/lib/mobile-erp';
import { getPaymentMethodLabel } from '@/lib/customer-payments';
import type { SupplierLedgerEntry } from '@/lib/supplier-ledger';
import { SupplierEditor, type SupplierEdit } from './SupplierEditor';

const cardClass = 'rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#181B21]';
const primaryClass = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-orange-700 px-3 text-center text-sm font-bold text-white hover:bg-orange-800 disabled:opacity-50';
const secondaryClass = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-3 text-center text-sm font-semibold text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-[#181B21] dark:text-neutral-100 dark:hover:bg-neutral-800';

const ledgerDates = {
  ar: new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeZone: 'Africa/Cairo' }),
  en: new Intl.DateTimeFormat('en-EG', { dateStyle: 'medium', timeZone: 'Africa/Cairo' }),
};

const destinations = [
  { path: '/m/suppliers', ar: 'الموردون', en: 'Suppliers' },
  { path: '/m/suppliers/incoming', ar: 'الوارد', en: 'Receipts' },
  { path: '/m/suppliers/debts', ar: 'المستحقات', en: 'Payables' },
] as const;

function SupplierNav({ active }: { active: 'directory' | 'receipts' | 'payables' }) {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const copy = supplierCopy(locale);
  const currentPath = destinations[{ directory: 0, receipts: 1, payables: 2 }[active]].path;

  return (
    <nav aria-label={copy.purchasingAndSuppliers} className={clsx(cardClass, 'grid grid-cols-3 gap-1 p-1')}>
      {destinations.map((item) => {
        const selected = item.path === currentPath;
        return (
          <Link
            key={item.path}
            href={item.path}
            aria-current={selected ? 'page' : undefined}
            className={clsx(
              'flex min-h-[44px] items-center justify-center rounded-xl px-1.5 text-center text-xs font-bold',
              selected ? 'bg-orange-100 text-orange-900 dark:bg-orange-950/60 dark:text-orange-100' : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
            )}
          >
            {isAr ? item.ar : item.en}
          </Link>
        );
      })}
    </nav>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return <div className={clsx(cardClass, 'p-5 text-center text-sm text-neutral-600 dark:text-neutral-300')}>{children}</div>;
}

function SaveNotice({ text }: { text: string }) {
  return <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{text}</p>;
}

function LoadError() {
  const locale = useLocale();
  const copy = supplierCopy(locale);
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  return (
    <EmptyState>
      <p role="alert">{copy.loadError}</p>
      <button
        type="button"
        className={clsx(secondaryClass, 'mt-3')}
        onClick={() => startRefresh(() => router.refresh())}
        disabled={refreshing}
      >
        {refreshing ? (copy.loading) : (copy.retry)}
      </button>
    </EmptyState>
  );
}

function BalanceCard({ title, amount, subtitle }: { title: string; amount: number; subtitle?: string }) {
  const locale = useLocale();

  return (
    <section className="flex min-w-0 items-start gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-4 text-orange-950 dark:border-orange-900/50 dark:bg-orange-950/25 dark:text-orange-100">
      <span className="rounded-xl bg-white/80 p-2.5 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200"><Wallet aria-hidden size={20} /></span>
      <div className="min-w-0 space-y-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="break-words text-2xl font-extrabold tabular-nums">{formatEgp(amount, locale)}</p>
        {subtitle && <p className="text-xs">{subtitle}</p>}
      </div>
    </section>
  );
}

function SearchField({ value, onChange, label }: { value: string; onChange: (query: string) => void; label: string }) {
  return (
    <label className={clsx(cardClass, 'flex items-center gap-2 px-3 focus-within:outline-2 focus-within:outline-orange-700')}>
      <Search aria-hidden size={16} className="shrink-0 text-muted-foreground" />
      <span className="sr-only">{label}</span>
      <input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={label} className="min-h-[44px] min-w-0 flex-1 bg-transparent text-sm outline-none" />
    </label>
  );
}

function SupplierRow({ supplier }: { supplier: SupplierOverviewItem }) {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const copy = supplierCopy(locale);
  const Arrow = isAr ? ChevronLeft : ChevronRight;
  const hasBalance = supplier.balance > 0;

  return (
    <Link
      href={`/m/suppliers/${encodeURIComponent(supplier.id)}`}
      className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 px-3 py-2.5 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-orange-700 dark:hover:bg-neutral-800/60"
    >
      <SupplierAvatar supplier={supplier} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-bold" dir="auto">{supplier.name}</p>
        {supplier.phone && <p className="text-xs text-muted-foreground dark:text-neutral-400" dir="auto">{supplier.phone}</p>}
      </div>
      <div className="shrink-0 text-end">
        <p className={clsx('text-sm font-bold tabular-nums', hasBalance && 'text-orange-800 dark:text-orange-300')}>{formatEgp(supplier.balance, locale)}</p>
        <p className="text-xs text-muted-foreground dark:text-neutral-400">{hasBalance ? (copy.outstanding) : (copy.noBalance)}</p>
      </div>
      <Arrow aria-hidden size={15} className="shrink-0 text-muted-foreground" />
    </Link>
  );
}

function SupplierList({
  suppliers,
  emptyMessage,
  onPay,
}: {
  suppliers: SupplierOverviewItem[];
  emptyMessage: string;
  onPay?: (supplier: SupplierOverviewItem) => void;
}) {
  const copy = supplierCopy(useLocale());
  if (!suppliers.length) return <EmptyState>{emptyMessage}</EmptyState>;

  return (
    <ul className={clsx(cardClass, 'divide-y divide-neutral-100 overflow-hidden dark:divide-neutral-800')}>
      {suppliers.map((supplier) => (
        <li key={supplier.id} className="flex flex-wrap items-center">
          <SupplierRow supplier={supplier} />
          {onPay && (
            <button
              type="button"
              className={clsx(secondaryClass, 'my-2 me-3 shrink-0')}
              onClick={() => onPay(supplier)}
            >
              <Wallet aria-hidden size={15} />
              {copy.recordPayment}
              <span className="sr-only"> — {supplier.name}</span>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function SupplierDirectory({ overview, payables = false }: { overview: SuppliersDashboardPayload | null; payables?: boolean }) {
  const locale = useLocale();
  const copy = supplierCopy(locale);
  const isAr = locale === 'ar';
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [edit, setEdit] = useState<SupplierEdit | null>(null);
  const [paidSupplierId, setPaidSupplierId] = useState<string | null>(null);
  const search = normalizeSupplierSearch(query, locale);
  const suppliers = overview?.suppliers.filter((supplier) => (
    (!payables || supplier.balance > 0) && matchesSupplier(supplier, search, locale)
  )) ?? [];
  const emptyList = payables ? copy.noOutstandingSupplierBalances : copy.emptyDirectory;

  function startPayment(supplier: SupplierOverviewItem) {
    setPaidSupplierId(null);
    setEdit({ type: 'payment', supplier });
  }

  function onSaved(id: string) {
    setEdit(null);
    if (edit?.type === 'payment') {
      setPaidSupplierId(id);
      router.refresh();
      return;
    }
    router.push(`/m/suppliers/${encodeURIComponent(id)}`);
  }

  return (
    <div className="space-y-4">
      {payables ? (
        <header className="flex flex-wrap items-center justify-between gap-x-3">
          <h1 className="text-xl font-bold">{copy.supplierPayables}</h1>
          <Link href="/m/help#payables" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-orange-800 hover:underline dark:text-orange-300">
            <CircleHelp size={16} aria-hidden="true" />
            {isAr ? 'إزاي أدفع لمورد؟' : 'How do I pay a supplier?'}
          </Link>
        </header>
      ) : (
        <h1 className="sr-only">{copy.suppliers}</h1>
      )}
      <SupplierNav active={payables ? 'payables' : 'directory'} />
      {paidSupplierId && (
        <div className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <p role="status">{copy.savedPayment}</p>
          <Link href={`/m/suppliers/${encodeURIComponent(paidSupplierId)}`} className="inline-flex min-h-11 items-center underline">
            {isAr ? 'افتح كشف الحساب' : 'Open supplier statement'}
          </Link>
        </div>
      )}
      {!overview ? <LoadError /> : (
        <>
          {payables ? (
            <BalanceCard
              title={copy.totalOwedToSuppliers}
              amount={overview.totalOwedToSuppliers}
            />
          ) : (
            <>
              <SupplierSearchToolbar query={query} onSearch={setQuery} onAdd={() => setEdit({ type: 'supplier' })} />
              <button className={secondaryClass} type="button" onClick={() => setEdit({ type: 'receipt' })}>
                <PackagePlus aria-hidden size={16} /> {copy.recordReceipt}
              </button>
            </>
          )}
          {payables && overview.suppliersWithDebtCount > 0 && (
            <SearchField value={query} onChange={setQuery} label={copy.searchByNameOrPhone} />
          )}
          <SupplierList
            suppliers={suppliers}
            emptyMessage={search ? copy.noMatchingSuppliers : emptyList}
            onPay={payables ? startPayment : undefined}
          />
        </>
      )}
      {edit && (
        <SupplierEditor
          edit={edit}
          suppliers={overview?.suppliers}
          onClose={() => setEdit(null)}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}

function EntryCard({ entry, showSupplier = false, onEdit }: { entry: SupplierLedgerEntry; showSupplier?: boolean; onEdit: () => void }) {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const copy = supplierCopy(locale);
  const receipt = entry.kind === 'SUPPLIER_SUPPLY';
  const returned = entry.kind === 'SUPPLIER_RETURN';
  const entryDate = new Date(entry.eventDate ?? entry.recordedAt);
  const date = Number.isNaN(entryDate.getTime()) ? '—' : ledgerDates[isAr ? 'ar' : 'en'].format(entryDate);

  return (
    <article className={clsx(cardClass, 'space-y-3 p-3')}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <span className={clsx('rounded-lg p-2', receipt ? 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-200' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200')}>
            {receipt ? <PackagePlus aria-hidden size={16} /> : <Wallet aria-hidden size={16} />}
          </span>
          <div className="min-w-0">
            <h3 className="break-words text-sm font-bold">
              {showSupplier ? (
                <Link className="underline decoration-neutral-400 underline-offset-4 hover:decoration-orange-700" href={`/m/suppliers/${encodeURIComponent(entry.supplierId)}`}>
                  {entry.supplierName}
                </Link>
              ) : returned ? (isAr ? 'مرتجع مورد' : 'Supplier return') : receipt ? copy.receipt : copy.payment}
            </h3>
            <p className="text-xs text-muted-foreground dark:text-neutral-400">
              {entry.eventDate ? date : (isAr ? `سُجل ${date}` : `Recorded ${date}`)}
            </p>
          </div>
        </div>
        <p className="shrink-0 text-end text-sm font-bold tabular-nums">{formatEgp(returned ? -entry.totalAmount : receipt ? entry.totalAmount : entry.amountPaid, locale)}</p>
      </div>
      {returned && (entry.cashRecovery ?? 0) > 0 && <p className="text-xs">{isAr ? 'استرداد خارج النظام' : 'Recovery outside the app'} · {formatEgp(entry.cashRecovery ?? 0, locale)}</p>}
      {entry.itemsSummary && <p className="break-words text-sm">{entry.itemsSummary}</p>}
      {entry.notes && <p className="break-words text-sm text-neutral-600 dark:text-neutral-300">{entry.notes}</p>}
      <dl className="flex flex-wrap gap-x-4 gap-y-1 border-t border-neutral-100 pt-2 text-xs dark:border-neutral-800">
        {receipt && (
          <>
            <div><dt className="inline text-neutral-600 dark:text-neutral-300">{copy.paid}{' '}</dt><dd className="inline font-bold">{formatEgp(entry.amountPaid, locale)}</dd></div>
            <div><dt className="inline text-neutral-600 dark:text-neutral-300">{copy.unpaidOnReceipt}{' '}</dt><dd className="inline font-bold">{formatEgp(entry.unpaidAmount, locale)}</dd></div>
          </>
        )}
        {entry.amountPaid > 0 && (
          <div><dt className="inline text-neutral-600 dark:text-neutral-300">{copy.paymentMethod}{' '}</dt><dd className="inline font-bold">{getPaymentMethodLabel(entry.method, isAr)}</dd></div>
        )}
        {!showSupplier && (
          <div><dt className="inline text-neutral-600 dark:text-neutral-300">{copy.balanceAfterEntry}</dt><dd className="inline font-bold">{formatEgp(entry.balanceAfter, locale)}</dd></div>
        )}
      </dl>
      {receipt ? <EditReceiptButton onClick={onEdit} /> : !returned && <PaymentCorrectionButton onClick={onEdit} />}
    </article>
  );
}

export function SupplierReceipts({
  overview,
  receipts,
}: {
  overview: SuppliersDashboardPayload | null;
  receipts: SupplierLedgerEntry[] | null;
}) {
  const locale = useLocale();
  const copy = supplierCopy(locale);
  const router = useRouter();
  const [edit, setEdit] = useState<SupplierEdit | null>(null);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [saved, setSaved] = useState(false);
  const search = query.trim().toLocaleLowerCase(locale);
  const filtered = receipts?.filter((entry) => !search || [entry.supplierName, entry.itemsSummary].some((value) => value?.toLocaleLowerCase(locale).includes(search)));

  return (
    <div className="space-y-4">
      <h1 className="sr-only">{copy.incomingStock}</h1>
      <SupplierNav active="receipts" />
      <OrderEditing kind="supplier" orderId={editingOrderId} onClose={() => setEditingOrderId(null)} onChanged={() => router.refresh()} />
      {saved && <SaveNotice text={copy.savedReceipt} />}
      {!overview || !receipts ? <LoadError /> : (
        <>
          <button className={primaryClass} type="button" onClick={() => setEdit({ type: 'receipt' })}>
            <PackagePlus aria-hidden size={16} /> {copy.recordReceipt}
          </button>
          <SearchField value={query} onChange={setQuery} label={copy.searchSuppliersOrGoods} />
          {filtered?.length ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {filtered.map((entry) => <EntryCard key={entry.entryId} entry={entry} showSupplier onEdit={() => setEditingOrderId(entry.id)} />)}
            </div>
          ) : (
            <EmptyState>{search ? (copy.noMatchingReceipts) : (copy.noReceiptsRecordedYet)}</EmptyState>
          )}
        </>
      )}
      {edit && (
        <SupplierEditor
          edit={edit}
          suppliers={overview?.suppliers}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            setSaved(true);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

const filters = ['all', 'SUPPLIER_SUPPLY', 'SUPPLIER_PAYMENT'] as const;

export function SupplierStatement({ detail }: { detail: SupplierDetailPayload | null | undefined }) {
  const locale = useLocale();
  const copy = supplierCopy(locale);
  const router = useRouter();
  const [filter, setFilter] = useState<(typeof filters)[number]>('all');
  const [edit, setEdit] = useState<SupplierEdit | null>(null);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [correctingPaymentId, setCorrectingPaymentId] = useState<string | null>(null);
  const [saved, setSaved] = useState('');

  if (!detail) {
    return (
      <div className="space-y-4">
        <Link href="/m/suppliers" className={secondaryClass}>{copy.suppliers}</Link>
        {detail === null ? <EmptyState>{copy.supplierNotFound}</EmptyState> : <LoadError />}
      </div>
    );
  }

  const { supplier, entries, totals } = detail;
  const canPay = supplier.balance > 0;
  const filtered = entries.filter((entry) => filter === 'all' || entry.kind === filter);

  return (
    <div className="space-y-4">
      <Link href="/m/suppliers" className={secondaryClass}>{copy.suppliers}</Link>
      <AccountLedger key={supplier.id} kind="supplier" id={supplier.id} balance={supplier.balance} onChange={()=>router.refresh()} />
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words text-xl font-extrabold" dir="auto">{supplier.name}</h1>
          {supplier.phone && <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300" dir="auto">{supplier.phone}</p>}
          {supplier.address && <p className="mt-0.5 break-words text-sm text-neutral-600 dark:text-neutral-300" dir="auto">{supplier.address}</p>}
        </div>
        <button className={secondaryClass} type="button" onClick={() => setEdit({ type: 'supplier', supplier })}>
          <Pencil aria-hidden size={15} />{copy.edit}
        </button>
      </header>
      {saved && <SaveNotice text={saved} />}
      <BalanceCard
        title={copy.outstandingBalance}
        amount={supplier.balance}
        subtitle={canPay ? undefined : copy.noPaymentRequired}
      />
      <dl className={clsx(cardClass, 'grid grid-cols-2 gap-2 p-3 text-sm')}>
        <div>
          <dt className="text-neutral-600 dark:text-neutral-300">{copy.totalReceived}</dt>
          <dd className="mt-0.5 break-words font-bold tabular-nums">{formatEgp(totals.totalBilled, locale)}</dd>
        </div>
        <div>
          <dt className="text-neutral-600 dark:text-neutral-300">{copy.totalPaid}</dt>
          <dd className="mt-0.5 break-words font-bold tabular-nums">{formatEgp(totals.totalPaid, locale)}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        {canPay && (
          <button className={primaryClass} type="button" onClick={() => setEdit({ type: 'payment', supplier })}>
            <Wallet aria-hidden size={16} />{copy.recordPayment}
          </button>
        )}
        <button className={canPay ? secondaryClass : primaryClass} type="button" onClick={() => setEdit({ type: 'receipt', supplier })}>
          <PackagePlus aria-hidden size={16} />{copy.recordReceipt}
        </button>
      </div>
      <section className="space-y-2" aria-labelledby="supplier-history">
        <h2 id="supplier-history" className="text-base font-bold">{copy.statement}</h2>
        <OrderEditing key={supplier.id} kind="supplier" supplierId={supplier.id} orderId={editingOrderId} onClose={() => setEditingOrderId(null)} onChanged={() => router.refresh()} />
        <div className="flex flex-wrap gap-2">
          {filters.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === filter}
              className={clsx(secondaryClass, value === filter && 'border-orange-600 text-orange-900 dark:border-orange-500 dark:text-orange-100')}
              onClick={() => setFilter(value)}
            >
              {{ all: copy.all, SUPPLIER_SUPPLY: copy.receipts, SUPPLIER_PAYMENT: copy.payments }[value]}
            </button>
          ))}
        </div>
        {filtered.length ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {filtered.map((entry) => (
              <EntryCard key={entry.entryId} entry={entry} onEdit={() => {
                if (entry.kind === 'SUPPLIER_SUPPLY') setEditingOrderId(entry.id);
                else setCorrectingPaymentId(entry.id);
              }} />
            ))}
          </div>
        ) : (
          <EmptyState>{copy.noEntriesToShow}</EmptyState>
        )}
      </section>
      {correctingPaymentId && (
        <PaymentCorrectionDialog
          key={correctingPaymentId}
          kind="supplier"
          paymentId={correctingPaymentId}
          onClose={() => setCorrectingPaymentId(null)}
          onSaved={(_, operation) => {
            setCorrectingPaymentId(null);
            setSaved(paymentCorrectionNotice(operation, locale === 'ar'));
            mobileCache.invalidateTags([MOBILE_CACHE_TAGS.DASHBOARD, MOBILE_CACHE_TAGS.DEBTS, MOBILE_CACHE_TAGS.LOGS]);
            router.refresh();
          }}
        />
      )}
      {edit && (
        <SupplierEditor
          edit={edit}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setSaved({
              supplier: copy.savedSupplier,
              receipt: copy.savedReceipt,
              payment: copy.savedPayment,
            }[edit.type]);
            setEdit(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
