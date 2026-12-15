'use client';

import { localizedText } from '@/lib/localized-text';
import { AccountLedger } from '@/components/AccountLedger';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Link } from '@/i18n/routing';
import {
  UserPlus,
  Phone,
  MapPin,
  Edit3,
  Trash2,
  Loader2,
  Wallet,
  ChevronLeft,
  ChevronRight,
  Upload,
  Printer,
  RotateCw,
  FileText,
} from 'lucide-react';
import clsx from 'clsx';
import {
  getCustomersList,
  getCustomerProfile,
  createCustomer,
  updateCustomer,
  deleteCustomer,
} from '@/app/actions/customers';
import { getDebts } from '@/app/actions/debts';
import { formatEgp, formatShortDate, sliceVisibleItems } from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { printHtmlDocument } from '@/components/ui/PrintExport';
import { BottomSheet } from '@/components/mobile/BottomSheet';
import {
  PaymentCorrectionButton,
  PaymentCorrectionDialog,
  paymentCorrectionNotice,
} from '@/components/payments/PaymentCorrectionDialog';
import { getPaymentMethodLabel, type PaymentMethod } from '@/lib/customer-payments';
import { useMobileToast } from '@/components/mobile/ToastProvider';
import { normalizeSearch, matchesPhone } from '@/lib/customer-search';
import { SearchInput } from '@/components/ui/SearchInput';

interface CustomerRow {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  governorate?: string | null;
  balance: number;
}

interface CustomerProfileData {
  profile: {
    id: string;
    name: string;
    phone: string;
    address: string;
    balance: number;
  };
  payments?: {
    id: string;
    amount: number;
    method: PaymentMethod;
    recordedAt: string;
    eventDate?: string | null;
    notes: string;
  }[];
  invoices: {
    id: string;
    date: string | Date;
    total: number;
    paid: number;
    currentBalance: number;
    refundedAmount: number;
    method: string;
  }[];
}

interface DebtRow {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
}

interface ParsedCsvCustomer {
  name: string;
  phone?: string;
  address?: string;
  governorate?: string;
  balance?: string | number;
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

async function fetchCustomersBundle(force: boolean): Promise<{ list: CustomerRow[]; debts: DebtRow[] }> {
  const [list, debts] = await Promise.all([
    mobileCache.getOrFetch<CustomerRow[]>(
      'customers:list',
      async () => {
        const raw = await getCustomersList();
        return raw.map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone,
          address: c.address,
          governorate: c.governorate,
          balance: Number(c.balance),
        }));
      },
      { ttlMs: 30_000, tags: [MOBILE_CACHE_TAGS.CUSTOMERS], force },
    ),
    mobileCache.getOrFetch<DebtRow[]>(
      'customers:debts',
      async () => {
        const res = await getDebts();
        return res.success && 'clientDebts' in res ? res.clientDebts : [];
      },
      { ttlMs: 30_000, tags: [MOBILE_CACHE_TAGS.DEBTS, MOBILE_CACHE_TAGS.CUSTOMERS], force },
    ),
  ]);
  return { list, debts };
}

function buildCustomerStatementHtml(profileData: CustomerProfileData, isAr: boolean, locale: string): string {
  const rowsHtml = profileData.invoices
    .map(
      (inv) => `
        <tr>
          <td>#${escapeHtml(inv.id.slice(0, 8))}</td>
          <td>${escapeHtml(formatShortDate(inv.date, locale))}</td>
          <td>${escapeHtml(inv.method)}</td>
          <td>${inv.total.toFixed(2)}</td>
          <td>${inv.paid.toFixed(2)}</td>
          <td>${inv.refundedAmount.toFixed(2)}</td>
          <td>${inv.currentBalance.toFixed(2)}</td>
        </tr>`,
    )
    .join('');

  return `
    <html dir="${isAr ? 'rtl' : 'ltr'}">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(profileData.profile.name)} - ${isAr ? 'كشف حساب' : 'Statement'}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 28px; color: #111; }
          h1 { font-size: 20px; margin-bottom: 4px; }
          p { font-size: 12px; color: #555; margin: 2px 0; }
          table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: ${isAr ? 'right' : 'left'}; }
          th { background: #f5f5f5; }
        </style>
      </head>
      <body>
        <h1>${isAr ? 'كشف حساب عميل — ZONE ERP' : 'Customer Statement — ZONE ERP'}</h1>
        <p><strong>${escapeHtml(profileData.profile.name)}</strong> · ${escapeHtml(profileData.profile.phone)} · ${escapeHtml(profileData.profile.address)}</p>
        <p>${isAr ? 'الرصيد الحالي المستحق:' : 'Current Balance:'} <strong>${formatEgp(profileData.profile.balance, locale)}</strong></p>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>${isAr ? 'التاريخ' : 'Date'}</th>
              <th>${isAr ? 'الدفع' : 'Method'}</th>
              <th>${isAr ? 'الإجمالي' : 'Total'}</th>
              <th>${isAr ? 'المدفوع' : 'Paid'}</th>
              <th>${isAr ? 'مرتجعات' : 'Returns'}</th>
              <th>${isAr ? 'الرصيد وقت البيع' : 'Balance at issue'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </body>
    </html>
  `;
}

function CustomerCard({
  customer,
  isAr,
  locale,
  onOpenProfile,
  onEdit,
  onDelete,
}: {
  customer: CustomerRow;
  isAr: boolean;
  locale: string;
  onOpenProfile: (id: string) => void;
  onEdit: (c: CustomerRow) => void;
  onDelete: (c: CustomerRow) => void;
}) {
  const bal = Number(customer.balance || 0);
  const ArrowIcon = isAr ? ChevronLeft : ChevronRight;
  const locationText = [customer.governorate, customer.address].filter(Boolean).join(' · ');

  function handleOnOpenProfile() {
    return onOpenProfile(customer.id);
  }
  function handleOnEdit() {
    return onEdit(customer);
  }
  function handleOnDelete() {
    return onDelete(customer);
  }
  return (
    <div className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={handleOnOpenProfile} className="text-start min-w-0 flex-1">
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-50 wrap-anywhere">{customer.name}</p>
          <p className="text-xs text-muted-foreground dark:text-neutral-400 mt-0.5 flex items-center gap-2 flex-wrap">
            {customer.phone && (
              <span className="inline-flex items-center gap-1 m3-mono">
                <Phone size={12} />
                {customer.phone}
              </span>
            )}
            {locationText && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} />
                {locationText}
              </span>
            )}
          </p>
        </button>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleOnEdit}
            aria-label={`${isAr ? 'تعديل' : 'Edit'} ${customer.name}`}
            className="size-[44px] rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center"
          >
            <Edit3 size={15} />
          </button>
          <button
            type="button"
            onClick={handleOnDelete}
            aria-label={`${isAr ? 'حذف' : 'Delete'} ${customer.name}`}
            className="size-[44px] rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 flex items-center justify-center"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-neutral-100 dark:border-neutral-800 text-xs">
        <button
          type="button"
          onClick={handleOnOpenProfile}
          className="font-bold text-primary dark:text-[#FB923C] inline-flex items-center gap-1"
        >
          <span>{isAr ? 'كشف الحساب والفواتير' : 'Account & Invoices'}</span>
          <ArrowIcon size={14} />
        </button>
        <span
          className={clsx(
            'font-extrabold m3-num',
            bal > 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400',
          )}
        >
          {formatEgp(bal, locale)}
        </span>
      </div>
    </div>
  );
}

function CustomersAllTab({
  search,
  refreshing,
  loading,
  customers,
  visibleCount,
  isAr,
  locale,
  onSearchChange,
  onRefresh,
  onOpenCreate,
  onOpenBulk,
  onOpenProfile,
  onEdit,
  onDelete,
  onLoadMore,
}: {
  search: string;
  refreshing: boolean;
  loading: boolean;
  customers: CustomerRow[];
  visibleCount: number;
  isAr: boolean;
  locale: string;
  onSearchChange: (val: string) => void;
  onRefresh: () => void;
  onOpenCreate: () => void;
  onOpenBulk: () => void;
  onOpenProfile: (id: string) => void;
  onEdit: (c: CustomerRow) => void;
  onDelete: (c: CustomerRow) => void;
  onLoadMore: () => void;
}) {
  const visible = useMemo(() => sliceVisibleItems(customers, visibleCount), [customers, visibleCount]);

  return (
    <>
      <div className="flex gap-2">
        <SearchInput
          variant="mobile"
          value={search}
          onChange={onSearchChange}
          placeholder={isAr ? 'بحث بالاسم أو الهاتف أو المحافظة...' : 'Search name, phone, gov...'}
          clearLabel={isAr ? 'مسح البحث' : 'Clear search'}
          className="flex-1"
        />
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label={isAr ? 'تحديث' : 'Refresh'}
          className="min-h-[48px] min-w-[48px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center shrink-0"
        >
          <RotateCw size={18} className={refreshing ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenCreate}
          className="flex-1 min-h-[44px] px-4 rounded-2xl bg-brand hover:bg-brand-hover text-white text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <UserPlus size={16} />
          <span>{isAr ? 'إضافة عميل جديد' : 'Add Customer'}</span>
        </button>
        <button
          type="button"
          onClick={onOpenBulk}
          className="min-h-[44px] px-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold flex items-center gap-1.5 shrink-0"
        >
          <Upload size={15} />
          <span>{isAr ? 'استيراد CSV' : 'Bulk CSV'}</span>
        </button>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-2xl bg-white dark:bg-[#181B21]" />
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.items.map((c) => (
            <CustomerCard
              key={c.id}
              customer={c}
              isAr={isAr}
              locale={locale}
              onOpenProfile={onOpenProfile}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
          {visible.hasMore && (
            <button
              type="button"
              onClick={onLoadMore}
              className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-primary dark:text-[#FB923C]"
            >
              {isAr
                ? `عرض المزيد (${visible.remainingCount} عميل متبقي)`
                : `Load more (${visible.remainingCount} remaining)`}
            </button>
          )}
        </div>
      )}
    </>
  );
}

function CustomerDebtsTab({
  clientDebts,
  totalDebt,
  visibleDebtsCount,
  isAr,
  locale,
  onOpenProfile,
  onLoadMore,
}: {
  clientDebts: DebtRow[];
  totalDebt: number;
  visibleDebtsCount: number;
  isAr: boolean;
  locale: string;
  onOpenProfile: (id: string) => void;
  onLoadMore: () => void;
}) {
  const visible = useMemo(
    () => sliceVisibleItems(clientDebts, visibleDebtsCount),
    [clientDebts, visibleDebtsCount],
  );

  return (
    <div className="space-y-3">
      <div className="p-5 rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">
              {isAr ? 'إجمالي مديونيات العملاء' : 'Total Client Debts'}
            </p>
            <p className="text-2xl font-extrabold text-red-700 dark:text-red-400 m3-num mt-1">
              {formatEgp(totalDebt, locale)}
            </p>
          </div>
          <Wallet size={24} className="text-red-500" />
        </div>
        <Link
          href={'/reports/debts'}
          className="w-full min-h-[42px] rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <FileText size={14} />
          <span>{isAr ? 'فتح تقرير المديونيات للطباعة' : 'Open Printable Debts Report'}</span>
        </Link>
      </div>

      <div className="space-y-2">
        {visible.items.map((d) => {
          function handleOnOpenProfile3() {
            return onOpenProfile(d.id);
          }
          return (
            <button
              key={d.id}
              type="button"
              onClick={handleOnOpenProfile3}
              className="cv-auto w-full p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-start"
            >
              <div>
                <p className="text-sm font-bold">{d.name}</p>
                <p className="text-xs text-muted-foreground m3-mono">{d.phone || '—'}</p>
              </div>
              <span className="text-sm font-extrabold text-red-700 dark:text-red-400 m3-num">
                {formatEgp(d.balance, locale)}
              </span>
            </button>
          );
        })}
        {visible.hasMore && (
          <button
            type="button"
            onClick={onLoadMore}
            className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-primary dark:text-[#FB923C]"
          >
            {isAr
              ? `عرض المزيد (${visible.remainingCount} عميل متبقي)`
              : `Load more (${visible.remainingCount} remaining)`}
          </button>
        )}
      </div>
    </div>
  );
}

function CustomerFormSheet({
  open,
  editing,
  name,
  phone,
  governorate,
  address,
  saving,
  isAr,
  onClose,
  onNameChange,
  onPhoneChange,
  onGovChange,
  onAddressChange,
  onSave,
}: {
  open: boolean;
  editing: CustomerRow | null;
  name: string;
  phone: string;
  governorate: string;
  address: string;
  saving: boolean;
  isAr: boolean;
  onClose: () => void;
  onNameChange: (v: string) => void;
  onPhoneChange: (v: string) => void;
  onGovChange: (v: string) => void;
  onAddressChange: (v: string) => void;
  onSave: () => void;
}) {
  const editTitle = isAr ? 'تعديل بيانات العميل' : 'Edit Customer';
  const createTitle = isAr ? 'إضافة عميل جديد' : 'Add Customer';
  const title = editing ? editTitle : createTitle;

  function handleOnNameChange(event: React.ChangeEvent<HTMLTextAreaElement, HTMLTextAreaElement>) {
    return onNameChange(event.target.value.replace(/[\r\n]+/g, ' '));
  }
  function handleOnNameChange2(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onNameChange(e.target.value);
  }
  function handleOnPhoneChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onPhoneChange(e.target.value);
  }
  function handleOnGovChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onGovChange(e.target.value);
  }
  function handleOnAddressChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onAddressChange(e.target.value);
  }
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <button
          type="button"
          disabled={saving}
          onClick={onSave}
          className="w-full h-12 rounded-2xl bg-brand text-white font-bold text-sm flex items-center justify-center"
        >
          {saving ? <Loader2 size={18} className="animate-spin" /> : localizedText(isAr, 'حفظ', 'Save')}
        </button>
      }
    >
      <div className="space-y-3.5">
        <div className="space-y-1">
          <label htmlFor="cust-name" className="text-xs font-bold text-muted-foreground">
            {isAr ? 'الاسم (مطلوب)' : 'Name (required)'}
          </label>
          {editing ? (
            <textarea
              id="cust-name"
              required
              rows={3}
              dir="auto"
              value={name}
              onChange={handleOnNameChange}
              className="block w-full resize-y rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-base leading-relaxed dark:border-neutral-700 dark:bg-[#0F1115]"
            />
          ) : (
            <input
              id="cust-name"
              required
              type="text"
              value={name}
              onChange={handleOnNameChange2}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
            />
          )}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="cust-phone" className="text-xs font-bold text-muted-foreground">
              {isAr ? 'الهاتف' : 'Phone'}
            </label>
            <input
              id="cust-phone"
              type="tel"
              dir="ltr"
              value={phone}
              onChange={handleOnPhoneChange}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="cust-gov" className="text-xs font-bold text-muted-foreground">
              {isAr ? 'المحافظة' : 'Governorate'}
            </label>
            <input
              id="cust-gov"
              type="text"
              value={governorate}
              onChange={handleOnGovChange}
              placeholder={isAr ? 'مثال: القاهرة' : 'e.g. Cairo'}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
            />
          </div>
        </div>
        <div className="space-y-1">
          <label htmlFor="cust-addr" className="text-xs font-bold text-muted-foreground">
            {isAr ? 'العنوان' : 'Address'}
          </label>
          <input
            id="cust-addr"
            type="text"
            value={address}
            onChange={handleOnAddressChange}
            className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          />
        </div>
      </div>
    </BottomSheet>
  );
}

function CustomerBulkCsvSheet({
  open,
  parsedRows,
  uploadingBulk,
  isAr,
  onClose,
  onFileChange,
  onUpload,
}: {
  open: boolean;
  parsedRows: ParsedCsvCustomer[] | null;
  uploadingBulk: boolean;
  isAr: boolean;
  onClose: () => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUpload: () => void;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isAr ? 'استيراد عملاء بالجملة (CSV)' : 'Bulk Customer CSV Import'}
      footer={
        parsedRows && (
          <button
            type="button"
            disabled={uploadingBulk}
            onClick={onUpload}
            className="w-full h-12 rounded-2xl bg-brand text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            {uploadingBulk ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <span>
                {isAr ? `تأكيد استيراد ${parsedRows.length} عميل` : `Import ${parsedRows.length} Customers`}
              </span>
            )}
          </button>
        )
      }
    >
      <div className="space-y-4">
        {!parsedRows ? (
          <div className="p-6 rounded-2xl border-2 border-dashed border-neutral-300 dark:border-neutral-700 text-center space-y-3">
            <Upload size={28} className="mx-auto text-muted-foreground" />
            <p className="text-base font-semibold">
              {isAr ? 'اختر ملف CSV بالأعمدة التالية' : 'Choose a CSV with these columns'}
            </p>
            <ul dir="ltr" className="flex flex-wrap justify-center gap-2">
              {['name', 'phone', 'address', 'governorate', 'balance'].map((column) => (
                <li key={column} className="rounded-lg bg-secondary px-2 py-1 text-sm font-bold"><code>{column}</code></li>
              ))}
            </ul>
            <label className="inline-flex items-center justify-center min-h-[44px] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary px-5 rounded-xl bg-brand text-white text-sm font-bold cursor-pointer">
              <span>{isAr ? 'اختيار ملف CSV' : 'Choose CSV File'}</span>
              <input type="file" accept=".csv" className="sr-only" onChange={onFileChange} />
            </label>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
              {isAr
                ? `تم قراءة ${parsedRows.length} عميل جاهزين للاستيراد:`
                : `${parsedRows.length} customers ready to import:`}
            </p>
            <div className="max-h-56 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-2xl">
              {parsedRows.slice(0, 20).map((r, idx) => (
                <div key={idx} className="px-3.5 py-2.5 flex items-center justify-between text-sm">
                  <span className="font-bold truncate">{r.name}</span>
                  <span className="text-muted-foreground m3-mono">{r.governorate || r.phone || '—'}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}

function CustomerProfileBody({
  loading,
  profileData,
  isAr,
  locale,
  onCorrectPayment,
  onAccountChange,
}: {
  loading: boolean;
  profileData: CustomerProfileData | null;
  isAr: boolean;
  locale: string;
  onCorrectPayment: (id: string) => void;
  onAccountChange: () => void;
}) {
  if (loading) {
    return (
      <div className="py-10 flex justify-center">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    );
  }
  if (!profileData) return null;

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
        <span className="text-base font-bold">{isAr ? 'الرصيد الحالي المستحق' : 'Current Balance'}</span>
        <span
          className={clsx(
            'text-lg font-extrabold m3-num',
            profileData.profile.balance > 0 ? 'text-red-700 dark:text-red-400' : 'text-foreground',
          )}
        >
          {formatEgp(profileData.profile.balance, locale)}
        </span>
      </div>

      <AccountLedger
        key={profileData.profile.id}
        kind="customer"
        id={profileData.profile.id}
        balance={profileData.profile.balance}
        onChange={onAccountChange}
      />
      <section className="space-y-2">
        <h3 className="text-base font-bold">{isAr ? 'دفعات العميل' : 'Customer payments'}</h3>
        {profileData.payments?.length ? (
          profileData.payments.map((payment) => {
            function handleOnCorrectPayment() {
              return onCorrectPayment(payment.id);
            }
            return (
              <div
                key={payment.id}
                className="space-y-2 rounded-xl border border-neutral-200 p-3 text-sm dark:border-neutral-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{formatEgp(payment.amount, locale)}</strong>
                  <span className="text-sm text-muted-foreground dark:text-neutral-400">
                    {getPaymentMethodLabel(payment.method, isAr)} ·{' '}
                    {formatShortDate(payment.eventDate ?? payment.recordedAt, locale)}
                  </span>
                </div>
                {payment.notes && (
                  <p className="break-words text-sm text-neutral-600 dark:text-neutral-300">{payment.notes}</p>
                )}
                <PaymentCorrectionButton onClick={handleOnCorrectPayment} />
              </div>
            );
          })
        ) : (
          <p className="text-sm text-muted-foreground">
            {isAr ? 'لا توجد دفعات مستقلة لهذا العميل.' : 'No standalone payments for this customer.'}
          </p>
        )}
      </section>

      <div className="space-y-2">
        <h3 className="text-base font-bold">
          {isAr ? 'سجل الفواتير' : 'Invoice History'} ({profileData.invoices.length})
        </h3>
        {profileData.invoices.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">
            {isAr ? 'لا توجد فواتير لهذا العميل.' : 'No invoices for this customer.'}
          </p>
        ) : (
          profileData.invoices.map((inv) => (
            <div
              key={inv.id}
              className="p-3.5 rounded-2xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-sm"
            >
              <div>
                <p className="font-bold m3-mono">#{inv.id.slice(0, 8)}</p>
                <p className="text-muted-foreground mt-0.5">
                  {inv.method} · {formatShortDate(inv.date, locale)}
                </p>
              </div>
              <div className="text-end">
                <p className="font-extrabold m3-num">{formatEgp(inv.total, locale)}</p>
                {inv.refundedAmount > 0 && (
                  <p>
                    {isAr ? 'مرتجع' : 'Returned'} {formatEgp(inv.refundedAmount, locale)}
                  </p>
                )}
                <p className="text-muted-foreground m3-num">
                  {isAr ? 'دفع:' : 'Paid:'} {formatEgp(inv.paid, locale)}
                </p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function CustomerProfileSheet({
  open,
  loading,
  profileData,
  isAr,
  locale,
  onClose,
  onPrint,
  onCorrectPayment,
  onAccountChange,
}: {
  open: boolean;
  loading: boolean;
  profileData: CustomerProfileData | null;
  isAr: boolean;
  locale: string;
  onClose: () => void;
  onPrint: () => void;
  onCorrectPayment: (id: string) => void;
  onAccountChange: () => void;
}) {
  const defaultTitle = isAr ? 'ملف العميل' : 'Customer Profile';
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={defaultTitle}
      subtitle={
        profileData
          ? [profileData.profile.phone, profileData.profile.address]
              .filter((value) => value && value !== 'N/A')
              .join(' · ')
          : undefined
      }
      footer={
        profileData && (
          <button
            type="button"
            onClick={onPrint}
            className="w-full h-12 rounded-2xl bg-brand text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Printer size={16} />
            <span>{isAr ? 'طباعة كشف الحساب PDF' : 'Print Account Statement'}</span>
          </button>
        )
      }
    >
      {profileData && <h3 dir="auto" className="mb-3 text-balance wrap-anywhere text-lg font-bold leading-snug">{profileData.profile.name}</h3>}
      <CustomerProfileBody
        loading={loading}
        profileData={profileData}
        onAccountChange={onAccountChange}
        onCorrectPayment={onCorrectPayment}
        isAr={isAr}
        locale={locale}
      />
    </BottomSheet>
  );
}

function invalidateCustomerCache() {
  mobileCache.invalidateTags([MOBILE_CACHE_TAGS.CUSTOMERS, MOBILE_CACHE_TAGS.DEBTS, MOBILE_CACHE_TAGS.DASHBOARD]);
}

function CustomersTabSwitch({
  tab,
  customersCount,
  debtsCount,
  isAr,
  onSelect,
}: {
  tab: 'all' | 'debts';
  customersCount: number;
  debtsCount: number;
  isAr: boolean;
  onSelect: (t: 'all' | 'debts') => void;
}) {
  function handleAllChange() {
    return onSelect('all');
  }
  function handleDebtsChange() {
    return onSelect('debts');
  }
  return (
    <div className="grid grid-cols-2 p-1 rounded-2xl bg-neutral-200/75 dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800">
      <button
        type="button"
        onClick={handleAllChange}
        className={clsx(
          'min-h-[44px] rounded-xl text-xs font-bold transition-colors',
          tab === 'all'
            ? 'bg-white dark:bg-brand text-neutral-900 dark:text-white shadow-xs'
            : 'text-neutral-600 dark:text-neutral-400',
        )}
      >
        {isAr ? 'كل العملاء' : 'All Customers'} ({customersCount})
      </button>
      <button
        type="button"
        onClick={handleDebtsChange}
        className={clsx(
          'min-h-[44px] rounded-xl text-xs font-bold transition-colors',
          tab === 'debts'
            ? 'bg-white dark:bg-brand text-neutral-900 dark:text-white shadow-xs'
            : 'text-neutral-600 dark:text-neutral-400',
        )}
      >
        {isAr ? 'المديونيات' : 'Debts'} ({debtsCount})
      </button>
    </div>
  );
}

function DeleteCustomerSheet({
  customer,
  isAr,
  onClose,
  onConfirm,
}: {
  customer: CustomerRow | null;
  isAr: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <BottomSheet
      open={!!customer}
      onClose={onClose}
      title={isAr ? 'تأكيد حذف العميل' : 'Confirm Delete Customer'}
      footer={
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-12 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-xs font-bold"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-12 rounded-2xl bg-red-600 text-white text-xs font-bold"
          >
            {isAr ? 'حذف' : 'Delete'}
          </button>
        </div>
      }
    >
      <p className="text-sm text-neutral-600 dark:text-neutral-300">
        {isAr ? `هل تريد حذف العميل "${customer?.name}"؟` : `Delete customer "${customer?.name}"?`}
      </p>
    </BottomSheet>
  );
}

export default function MobileCustomersPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const searchParams = useSearchParams();
  const { showToast } = useMobileToast();

  const [tab, setTab] = useState<'all' | 'debts'>(searchParams.get('tab') === 'debts' ? 'debts' : 'all');
  const [customers, setCustomers] = useState<CustomerRow[]>(
    () => mobileCache.peek<CustomerRow[]>('customers:list') ?? [],
  );
  const [clientDebts, setClientDebts] = useState<DebtRow[]>(
    () => mobileCache.peek<DebtRow[]>('customers:debts') ?? [],
  );
  const [loading, setLoading] = useState(() => !mobileCache.peek('customers:list'));
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [visibleCount, setVisibleCount] = useState(40);
  const [visibleDebtsCount, setVisibleDebtsCount] = useState(40);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerRow | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteCustomer, setConfirmDeleteCustomer] = useState<CustomerRow | null>(null);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [parsedRows, setParsedRows] = useState<ParsedCsvCustomer[] | null>(null);
  const [uploadingBulk, setUploadingBulk] = useState(false);

  const [profileOpen, setProfileOpen] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileData, setProfileData] = useState<CustomerProfileData | null>(null);
  const [correctingPaymentId, setCorrectingPaymentId] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    try {
      const { list, debts } = await fetchCustomersBundle(true);
      setCustomers(list);
      setClientDebts(debts);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchCustomersBundle(true)
      .then(({ list, debts }) => {
        if (cancelled) return;
        setCustomers(list);
        setClientDebts(debts);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredCustomers = useMemo(() => {
    const q = normalizeSearch(deferredSearch);
    if (!q) return customers;
    return customers.filter(
      (c) =>
        normalizeSearch(c.name).includes(q) ||
        matchesPhone(c.phone, q) ||
        normalizeSearch(c.address || '').includes(q) ||
        normalizeSearch(c.governorate || '').includes(q),
    );
  }, [customers, deferredSearch]);

  const handleSearchChange = useCallback((val: string) => {
    setSearch(val);
    setVisibleCount(40);
  }, []);

  function openCreate() {
    setEditing(null);
    setName('');
    setPhone('');
    setGovernorate('');
    setAddress('');
    setFormOpen(true);
  }

  function openEdit(c: CustomerRow) {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone || '');
    setGovernorate(c.governorate || '');
    setAddress(c.address || '');
    setFormOpen(true);
  }

  const handleSave = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      const payload = { name, phone, address, governorate };
      const res = editing ? await updateCustomer(editing.id, payload) : await createCustomer(payload);
      if (!res.success) {
        showToast(res.error || (isAr ? 'تعذر حفظ العميل.' : 'Failed to save customer.'), 'error');
        return;
      }
      invalidateCustomerCache();
      setFormOpen(false);
      showToast(isAr ? 'تم حفظ بيانات العميل.' : 'Customer saved.', 'success');
      await refreshData();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDeleteCustomer) return;
    const res = await deleteCustomer(confirmDeleteCustomer.id);
    setConfirmDeleteCustomer(null);
    if (!res.success) {
      showToast(
        res.error === 'active_invoice_draft'
          ? localizedText(
              isAr,
              'احفظ مسودة تعديل الفاتورة أو ألغِها قبل حذف العميل.',
              'Save or discard the invoice edit draft before deleting this customer.',
            )
          : res.error || localizedText(isAr, 'تعذر حذف العميل.', 'Cannot delete customer.'),
        'error',
      );
      return;
    }
    invalidateCustomerCache();
    showToast(isAr ? 'تم حذف العميل.' : 'Customer deleted.', 'success');
    await refreshData();
  };

  const handleCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const Papa = (await import('papaparse')).default;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const rows = (results.data as ParsedCsvCustomer[]).filter((r) => r.name && r.name.trim() !== '');
        if (rows.length === 0) {
          showToast(isAr ? 'الملف لا يحتوي على عمود name صالح.' : 'CSV needs a valid "name" column.', 'error');
          return;
        }
        setParsedRows(rows);
      },
      error: () => {
        showToast(isAr ? 'تعذر قراءة ملف CSV.' : 'Failed to parse CSV file.', 'error');
      },
    });
  };

  const handleUploadBulk = async () => {
    if (!parsedRows || uploadingBulk) return;
    setUploadingBulk(true);
    try {
      const res = await fetch('/api/customers/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsedRows),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || (isAr ? 'فشل استيراد العملاء.' : 'Bulk import failed.'), 'error');
        return;
      }
      invalidateCustomerCache();
      setParsedRows(null);
      setBulkOpen(false);
      showToast(
        isAr ? `تم استيراد ${parsedRows.length} عميل بنجاح.` : `Imported ${parsedRows.length} customers.`,
        'success',
      );
      await refreshData();
    } finally {
      setUploadingBulk(false);
    }
  };

  const openProfile = async (id: string) => {
    setProfileOpen(true);
    setProfileLoading(true);
    setProfileData(null);
    try {
      const data = await getCustomerProfile(id);
      setProfileData(data as CustomerProfileData);
    } catch {
      showToast(isAr ? 'تعذر تحميل ملف العميل.' : 'Failed to load profile.', 'error');
      setProfileOpen(false);
    } finally {
      setProfileLoading(false);
    }
  };

  const totalDebt = useMemo(() => clientDebts.reduce((sum, c) => sum + c.balance, 0), [clientDebts]);

  function handleRefreshData() {
    return void refreshData();
  }
  function handleCustomersAllTabOpenBulk() {
    setParsedRows(null);
    setBulkOpen(true);
  }
  function handleOpenProfile(id: string) {
    return void openProfile(id);
  }
  function handleSetVisibleCount() {
    return setVisibleCount((prev) => prev + 40);
  }
  function handleSetVisibleDebtsCount() {
    return setVisibleDebtsCount((prev) => prev + 40);
  }
  function handleSetFormOpen() {
    return setFormOpen(false);
  }
  function triggerSave() {
    return void handleSave();
  }
  function handleSetBulkOpen() {
    return setBulkOpen(false);
  }
  function triggerCsvFile(e: React.ChangeEvent<HTMLInputElement, Element>) {
    return void handleCsvFile(e);
  }
  function triggerUploadBulk() {
    return void handleUploadBulk();
  }
  function handleSetConfirmDeleteCustomer() {
    return setConfirmDeleteCustomer(null);
  }
  function triggerDeleteConfirmed() {
    return void handleDeleteConfirmed();
  }
  function handleSetProfileOpen() {
    return setProfileOpen(false);
  }
  function handleCustomerProfileSheetAccountChange() {
    if (!profileData) return;
    const id = profileData.profile.id;
    invalidateCustomerCache();
    void getCustomerProfile(id)
      .then((data) => setProfileData((cur) => (cur?.profile.id === id ? data : cur)))
      .catch(() => undefined);
    void refreshData().catch(() => undefined);
  }
  function handleCustomerProfileSheetPrint() {
    if (profileData) {
      printHtmlDocument(buildCustomerStatementHtml(profileData, isAr, locale));
    }
  }
  function handleSetCorrectingPaymentId() {
    return setCorrectingPaymentId(null);
  }
  function handlePaymentCorrectionDialogSaved(
    { id, balance }: { id: string; balance: number },
    operation: 'edit' | 'cancel',
  ) {
    setCorrectingPaymentId(null);
    showToast(paymentCorrectionNotice(operation, isAr), 'success');
    invalidateCustomerCache();
    if (!profileData) return;
    const customerId = profileData.profile.id;
    setProfileData((current) => {
      function resolveOperation() {
        if (operation === 'cancel') return current?.payments?.filter((payment) => payment.id !== id);
        return current?.payments;
      }
      return current?.profile.id === customerId
        ? {
            ...current,
            profile: { ...current.profile, balance },
            payments: resolveOperation(),
          }
        : current;
    });
    void getCustomerProfile(customerId)
      .then((data) => {
        setProfileData((current) => (current?.profile.id === customerId ? data : current));
      })
      .catch(() =>
        showToast(isAr ? 'تعذر تحديث كشف العميل.' : 'Could not refresh the customer statement.', 'error'),
      );
    void refreshData().catch(() => undefined);
  }
  return (
    <div className="space-y-4">
      <CustomersTabSwitch
        tab={tab}
        customersCount={customers.length}
        debtsCount={clientDebts.length}
        isAr={isAr}
        onSelect={setTab}
      />

      {tab === 'all' ? (
        <CustomersAllTab
          search={search}
          refreshing={refreshing}
          loading={loading}
          customers={filteredCustomers}
          visibleCount={visibleCount}
          isAr={isAr}
          locale={locale}
          onSearchChange={handleSearchChange}
          onRefresh={handleRefreshData}
          onOpenCreate={openCreate}
          onOpenBulk={handleCustomersAllTabOpenBulk}
          onOpenProfile={handleOpenProfile}
          onEdit={openEdit}
          onDelete={setConfirmDeleteCustomer}
          onLoadMore={handleSetVisibleCount}
        />
      ) : (
        <CustomerDebtsTab
          clientDebts={clientDebts}
          totalDebt={totalDebt}
          visibleDebtsCount={visibleDebtsCount}
          isAr={isAr}
          locale={locale}
          onOpenProfile={handleOpenProfile}
          onLoadMore={handleSetVisibleDebtsCount}
        />
      )}

      <CustomerFormSheet
        open={formOpen}
        editing={editing}
        name={name}
        phone={phone}
        governorate={governorate}
        address={address}
        saving={saving}
        isAr={isAr}
        onClose={handleSetFormOpen}
        onNameChange={setName}
        onPhoneChange={setPhone}
        onGovChange={setGovernorate}
        onAddressChange={setAddress}
        onSave={triggerSave}
      />

      <CustomerBulkCsvSheet
        open={bulkOpen}
        parsedRows={parsedRows}
        uploadingBulk={uploadingBulk}
        isAr={isAr}
        onClose={handleSetBulkOpen}
        onFileChange={triggerCsvFile}
        onUpload={triggerUploadBulk}
      />

      <DeleteCustomerSheet
        customer={confirmDeleteCustomer}
        isAr={isAr}
        onClose={handleSetConfirmDeleteCustomer}
        onConfirm={triggerDeleteConfirmed}
      />

      <CustomerProfileSheet
        open={profileOpen}
        loading={profileLoading}
        profileData={profileData}
        isAr={isAr}
        locale={locale}
        onClose={handleSetProfileOpen}
        onAccountChange={handleCustomerProfileSheetAccountChange}
        onCorrectPayment={setCorrectingPaymentId}
        onPrint={handleCustomerProfileSheetPrint}
      />
      {correctingPaymentId && profileData && (
        <PaymentCorrectionDialog
          key={correctingPaymentId}
          kind="customer"
          paymentId={correctingPaymentId}
          onClose={handleSetCorrectingPaymentId}
          onSaved={handlePaymentCorrectionDialogSaved}
        />
      )}
    </div>
  );
}
