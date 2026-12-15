'use client';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';

import { useIntent } from '@/lib/use-intent';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import { Plus, Trash2, Loader2, DollarSign, Printer, Calendar, RotateCw, X } from 'lucide-react';
import clsx from 'clsx';
import { getExpenses, createExpense, deleteExpense, getSalaryReport } from '@/app/actions/expenses';
import { getStaffList } from '@/app/actions/staff';
import { formatEgp, formatShortDate, sliceVisibleItems } from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { printHtmlDocument } from '@/components/ui/PrintExport';
import { BottomSheet } from '@/components/mobile/BottomSheet';
import { useMobileSession } from '@/components/mobile/MobileShell';
import { useMobileToast } from '@/components/mobile/ToastProvider';

interface ExpenseRow {
  id: string;
  description: string;
  amount: number;
  date: string;
  category?: string | null;
  userName: string;
}

interface ExpensesPayload {
  expenses: ExpenseRow[];
  salaryTotal: number;
  nonSalaryTotal: number;
  grandTotal: number;
}

interface StaffOption {
  id: string;
  name: string | null;
  username: string;
}

const EXPENSE_CATEGORIES = [
  { id: 'ALL', ar: 'الكل', en: 'All' },
  { id: 'SALARY', ar: 'مرتبات', en: 'Salary' },
  { id: 'RENT', ar: 'إيجار', en: 'Rent' },
  { id: 'UTILITIES', ar: 'مرافق', en: 'Utilities' },
  { id: 'TRANSPORT', ar: 'نقل وبنزين', en: 'Transport' },
  { id: 'SUPPLIES', ar: 'مستلزمات', en: 'Supplies' },
  { id: 'MARKETING', ar: 'تسويق', en: 'Marketing' },
  { id: 'OPERATING', ar: 'تشغيل', en: 'Operating' },
  { id: 'OTHER', ar: 'أخرى', en: 'Other' },
] as const;

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

async function fetchExpensesBundle(
  startDate: string,
  endDate: string,
  force: boolean,
): Promise<{ expRes: ExpensesPayload; staffList: StaffOption[] }> {
  const key = `expenses:list:${startDate}:${endDate}`;
  const [expRes, staffList] = await Promise.all([
    mobileCache.getOrFetch<ExpensesPayload>(
      key,
      async () => {
        const res = await getExpenses(startDate || undefined, endDate || undefined);
        return {
          expenses: res.expenses as ExpenseRow[],
          salaryTotal: res.salaryTotal,
          nonSalaryTotal: res.nonSalaryTotal,
          grandTotal: res.grandTotal,
        };
      },
      { ttlMs: 25_000, tags: [MOBILE_CACHE_TAGS.EXPENSES], force },
    ),
    mobileCache.getOrFetch<StaffOption[]>('staff:list', async () => (await getStaffList()) as StaffOption[], {
      ttlMs: 60_000,
      tags: [MOBILE_CACHE_TAGS.STAFF, MOBILE_CACHE_TAGS.USERS],
      force,
    }),
  ]);
  return { expRes, staffList };
}

function buildSalaryReportHtml(
  report: Awaited<ReturnType<typeof getSalaryReport>>,
  isAr: boolean,
  locale: string,
): string {
  const rowsHtml = report.employees
    .map(
      (emp) => `
        <tr>
          <td>${escapeHtml(emp.name)}</td>
          <td>${emp.entries.length}</td>
          <td><strong>${emp.total.toFixed(2)}</strong></td>
        </tr>`,
    )
    .join('');

  const emptyRow = `<tr><td colspan="3">${isAr ? 'لا توجد مرتبات مسجلة في هذه الفترة.' : 'No salary entries found.'}</td></tr>`;

  return `
    <html dir="${isAr ? 'rtl' : 'ltr'}">
      <head>
        <meta charset="utf-8" />
        <title>${isAr ? 'تقرير المرتبات - ZONE ERP' : 'Salary Report - ZONE ERP'}</title>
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
        <h1>${isAr ? 'تقرير المرتبات والأجور — ZONE ERP' : 'Payroll & Salary Report — ZONE ERP'}</h1>
        <p>${isAr ? 'الفترة:' : 'Period:'} ${escapeHtml(report.period.startDate)} → ${escapeHtml(report.period.endDate)}</p>
        <p>${isAr ? 'إجمالي المرتبات:' : 'Total Payroll:'} <strong>${formatEgp(report.grandTotal, locale)}</strong></p>
        <table>
          <thead>
            <tr>
              <th>${isAr ? 'الموظف' : 'Employee'}</th>
              <th>${isAr ? 'عدد الدفعات' : 'Payments'}</th>
              <th>${isAr ? 'الإجمالي (ج.م)' : 'Total (EGP)'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml || emptyRow}</tbody>
        </table>
      </body>
    </html>
  `;
}

function ExpensesSummaryCard({
  grandTotal,
  salaryTotal,
  nonSalaryTotal,
  showDateFilter,
  hasDates,
  refreshing,
  printingSalary,
  isAr,
  locale,
  onToggleDateFilter,
  onRefresh,
  onOpenAdd,
  onExportSalary,
}: {
  grandTotal: number;
  salaryTotal: number;
  nonSalaryTotal: number;
  showDateFilter: boolean;
  hasDates: boolean;
  refreshing: boolean;
  printingSalary: boolean;
  isAr: boolean;
  locale: string;
  onToggleDateFilter: () => void;
  onRefresh: () => void;
  onOpenAdd: () => void;
  onExportSalary: () => void;
}) {
  return (
    <section className="p-5 rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">{isAr ? 'إجمالي المصروفات' : 'Total Expenses'}</p>
          <p className="text-2xl font-extrabold m3-num mt-1">{formatEgp(grandTotal, locale)}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleDateFilter}
            aria-label={isAr ? 'فلتر التاريخ' : 'Date filter'}
            className={clsx(
              'min-h-[44px] min-w-[44px] rounded-2xl border flex items-center justify-center',
              showDateFilter || hasDates
                ? 'bg-brand border-[#EA580C] text-white'
                : 'bg-[#F8F9FA] dark:bg-[#0F1115] border-neutral-200 dark:border-neutral-800',
            )}
          >
            <Calendar size={17} />
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label={isAr ? 'تحديث' : 'Refresh'}
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center"
          >
            <RotateCw size={17} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 pt-3 border-t border-neutral-100 dark:border-neutral-800 text-xs">
        <div>
          <p className="text-muted-foreground">{isAr ? 'مرتبات' : 'Salaries'}</p>
          <p className="font-extrabold m3-num mt-0.5">{formatEgp(salaryTotal, locale)}</p>
        </div>
        <div>
          <p className="text-muted-foreground">{isAr ? 'مصروفات تشغيل' : 'Operating'}</p>
          <p className="font-extrabold m3-num mt-0.5">{formatEgp(nonSalaryTotal, locale)}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          onClick={onOpenAdd}
          className="min-h-[44px] px-3 rounded-2xl bg-brand text-white text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <Plus size={16} />
          <span>{isAr ? 'مصروف جديد' : 'Add Expense'}</span>
        </button>
        <button
          type="button"
          disabled={printingSalary}
          onClick={onExportSalary}
          className="min-h-[44px] px-3 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-xs font-bold flex items-center justify-center gap-1.5"
        >
          {printingSalary ? <Loader2 size={15} className="animate-spin" /> : <Printer size={15} />}
          <span>{isAr ? 'تقرير المرتبات PDF' : 'Salary PDF'}</span>
        </button>
      </div>
    </section>
  );
}

function ExpensesListSection({
  loading,
  filteredExpenses,
  visibleCount,
  isAr,
  locale,
  onDelete,
  onLoadMore,
}: {
  loading: boolean;
  filteredExpenses: ExpenseRow[];
  visibleCount: number;
  isAr: boolean;
  locale: string;
  onDelete: (exp: ExpenseRow) => void;
  onLoadMore: () => void;
}) {
  const visible = useMemo(
    () => sliceVisibleItems(filteredExpenses, visibleCount),
    [filteredExpenses, visibleCount],
  );

  if (loading) {
    return (
      <div className="py-10 flex justify-center">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    );
  }

  if (filteredExpenses.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground bg-white dark:bg-[#181B21] rounded-2xl border border-neutral-200 dark:border-neutral-800">
        {isAr ? 'لا توجد مصروفات مطابقة.' : 'No matching expenses found.'}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {visible.items.map((exp) => {
        function handleOnDelete() {
          return onDelete(exp);
        }
        return (
          <div
            key={exp.id}
            className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{exp.description}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {exp.category || 'GENERAL'} · {exp.userName} · {formatShortDate(exp.date, locale)}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-sm font-extrabold text-red-700 dark:text-red-400 m3-num">
                {formatEgp(exp.amount, locale)}
              </span>
              <button
                type="button"
                onClick={handleOnDelete}
                aria-label={`Delete ${exp.description}`}
                className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 flex items-center justify-center"
              >
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        );
      })}
      {visible.hasMore && (
        <button
          type="button"
          onClick={onLoadMore}
          className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-primary dark:text-[#FB923C]"
        >
          {isAr
            ? `عرض المزيد (${visible.remainingCount} مصروف متبقي)`
            : `Load more (${visible.remainingCount} remaining)`}
        </button>
      )}
    </div>
  );
}

function AddExpenseSheet({
  open,
  description,
  amount,
  expenseDate,
  category,
  staffId,
  staff,
  saving,
  isAr,
  onClose,
  onDescriptionChange,
  onAmountChange,
  onDateChange,
  onCategoryChange,
  onStaffChange,
  onSave,
}: {
  open: boolean;
  description: string;
  amount: string;
  expenseDate: string;
  category: string;
  staffId: string;
  staff: StaffOption[];
  saving: boolean;
  isAr: boolean;
  onClose: () => void;
  onDescriptionChange: (v: string) => void;
  onAmountChange: (v: string) => void;
  onDateChange: (v: string) => void;
  onCategoryChange: (v: string) => void;
  onStaffChange: (v: string) => void;
  onSave: () => void;
}) {
  function handleOnDescriptionChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onDescriptionChange(e.target.value);
  }
  function handleOnAmountChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onAmountChange(e.target.value);
  }
  function handleOnDateChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onDateChange(e.target.value);
  }
  function handleOnCategoryChange(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return onCategoryChange(e.target.value);
  }
  function handleOnStaffChange(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return onStaffChange(e.target.value);
  }
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isAr ? 'تسجيل مصروف جديد' : 'Add New Expense'}
      footer={
        <button
          type="button"
          disabled={saving}
          onClick={onSave}
          className="w-full h-12 rounded-2xl bg-brand text-white font-bold text-sm flex items-center justify-center gap-2"
        >
          {saving ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <>
              <DollarSign size={16} />
              <span>{isAr ? 'حفظ المصروف' : 'Save Expense'}</span>
            </>
          )}
        </button>
      }
    >
      <div className="space-y-3.5">
        <div className="space-y-1">
          <label htmlFor="exp-desc" className="text-xs font-bold text-muted-foreground">
            {isAr ? 'الوصف' : 'Description'}
          </label>
          <input
            id="exp-desc"
            type="text"
            value={description}
            onChange={handleOnDescriptionChange}
            placeholder={isAr ? 'مثال: بنزين سيارة توزيع أو إيجار مخزن' : 'e.g. Fuel or rent'}
            className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="exp-amt" className="text-xs font-bold text-muted-foreground">
              {isAr ? 'المبلغ (ج.م)' : 'Amount (EGP)'}
            </label>
            <input
              id="exp-amt"
              type="number"
              min={0.01}
              step={0.01}
              value={amount}
              onChange={handleOnAmountChange}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm font-bold m3-num"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="exp-date" className="text-xs font-bold text-muted-foreground">
              {isAr ? 'التاريخ' : 'Date'}
            </label>
            <input
              id="exp-date"
              type="date"
              value={expenseDate}
              onChange={handleOnDateChange}
              className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="exp-cat" className="text-xs font-bold text-muted-foreground">
              {isAr ? 'التصنيف' : 'Category'}
            </label>
            <select
              id="exp-cat"
              value={category}
              onChange={handleOnCategoryChange}
              className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
            >
              {EXPENSE_CATEGORIES.filter((c) => c.id !== 'ALL').map((c) => (
                <option key={c.id} value={c.id}>
                  {isAr ? c.ar : c.en}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="exp-user" className="text-xs font-bold text-muted-foreground">
              {isAr ? 'الموظف' : 'Staff'}
            </label>
            <select
              id="exp-user"
              value={staffId}
              onChange={handleOnStaffChange}
              className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
            >
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name || s.username}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}

export default function MobileExpensesPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const { user } = useMobileSession();
  const { showToast } = useMobileToast();

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [catFilter, setCatFilter] = useState('ALL');
  const [visibleCount, setVisibleCount] = useState(40);

  const cacheKey = `expenses:list:${startDate}:${endDate}`;
  const cachedExp = mobileCache.peek<ExpensesPayload>(cacheKey);

  const [expenses, setExpenses] = useState<ExpenseRow[]>(cachedExp?.expenses ?? []);
  const [salaryTotal, setSalaryTotal] = useState(cachedExp?.salaryTotal ?? 0);
  const [nonSalaryTotal, setNonSalaryTotal] = useState(cachedExp?.nonSalaryTotal ?? 0);
  const [grandTotal, setGrandTotal] = useState(cachedExp?.grandTotal ?? 0);
  const [staff, setStaff] = useState<StaffOption[]>(() => mobileCache.peek<StaffOption[]>('staff:list') ?? []);
  const [loadedKey, setLoadedKey] = useState<string>(() => (cachedExp ? cacheKey : ''));
  const [refreshing, setRefreshing] = useState(false);
  const [printingSalary, setPrintingSalary] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('OPERATING');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [staffId, setStaffId] = useState('');
  const [initialStaffId, setInitialStaffId] = useState('');
  const [saving, setSaving] = useState(false);
  const confirmDiscard = useUnsavedChanges(
    sheetOpen &&
      Boolean(
        description ||
        amount ||
        staffId !== initialStaffId ||
        category !== 'OPERATING' ||
        expenseDate !== new Date().toISOString().split('T')[0],
      ),
    locale,
  );
  const [confirmDelete, setConfirmDelete] = useState<ExpenseRow | null>(null);

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    try {
      const { expRes, staffList } = await fetchExpensesBundle(startDate, endDate, true);
      setExpenses(expRes.expenses);
      setSalaryTotal(expRes.salaryTotal);
      setNonSalaryTotal(expRes.nonSalaryTotal);
      setGrandTotal(expRes.grandTotal);
      setStaff(staffList);
      setLoadedKey(cacheKey);
    } finally {
      setRefreshing(false);
    }
  }, [startDate, endDate, cacheKey]);

  useEffect(() => {
    let cancelled = false;
    fetchExpensesBundle(startDate, endDate, false)
      .then(({ expRes, staffList }) => {
        if (cancelled) return;
        setExpenses(expRes.expenses);
        setSalaryTotal(expRes.salaryTotal);
        setNonSalaryTotal(expRes.nonSalaryTotal);
        setGrandTotal(expRes.grandTotal);
        setStaff(staffList);
        setLoadedKey(cacheKey);
      })
      .catch(() => {
        if (!cancelled) setLoadedKey(cacheKey);
      });
    return () => {
      cancelled = true;
    };
  }, [startDate, endDate, cacheKey]);

  const loading = loadedKey !== cacheKey && !cachedExp;

  const filteredExpenses = useMemo(() => {
    if (catFilter === 'ALL') return expenses;
    return expenses.filter((e) => (e.category || 'OTHER').toUpperCase() === catFilter);
  }, [expenses, catFilter]);

  const expenseIntent = useIntent();
  const handleAdd = async () => {
    const val = Number(amount);
    const targetUserId = staffId || user?.id || staff[0]?.id;
    if (!description.trim() || !Number.isFinite(val) || val < 0.01 || !targetUserId || saving) {
      showToast(isAr ? 'أدخل الوصف والمبلغ الصحيح.' : 'Enter valid description and amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await createExpense({
        requestId: expenseIntent.id([description, val, category, expenseDate, targetUserId]),
        description: description.trim(),
        amount: val,
        category,
        date: expenseDate || undefined,
        userId: targetUserId,
      });
      if (!res.success) {
        showToast(res.error || (isAr ? 'تعذر تسجيل المصروف.' : 'Failed to add expense.'), 'error');
        return;
      }
      mobileCache.invalidateTags([MOBILE_CACHE_TAGS.EXPENSES, MOBILE_CACHE_TAGS.DASHBOARD]);
      expenseIntent.done();
      setSheetOpen(false);
      setDescription('');
      setAmount('');
      showToast(isAr ? 'تم تسجيل المصروف بنجاح.' : 'Expense added.', 'success');
      await refreshData();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDelete) return;
    await deleteExpense(confirmDelete.id);
    setConfirmDelete(null);
    mobileCache.invalidateTags([MOBILE_CACHE_TAGS.EXPENSES, MOBILE_CACHE_TAGS.DASHBOARD]);
    showToast(isAr ? 'تم حذف المصروف.' : 'Expense deleted.', 'success');
    await refreshData();
  };

  const handleExportSalaryPdf = async () => {
    if (printingSalary) return;
    setPrintingSalary(true);
    try {
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
      const today = now.toISOString().split('T')[0];
      const report = await getSalaryReport(startDate || firstDay, endDate || today);
      printHtmlDocument(buildSalaryReportHtml(report, isAr, locale));
    } catch {
      showToast(isAr ? 'تعذر إنشاء تقرير المرتبات.' : 'Failed to build salary report.', 'error');
    } finally {
      setPrintingSalary(false);
    }
  };

  function handleSetShowDateFilter() {
    return setShowDateFilter((v) => !v);
  }
  function handleRefreshData() {
    return void refreshData();
  }
  function handleExpensesSummaryCardOpenAdd() {
    const defaultStaff = user?.id || staff[0]?.id || '';
    setInitialStaffId(defaultStaff);
    setStaffId(defaultStaff);
    setDescription('');
    setAmount('');
    setCategory('OPERATING');
    setExpenseDate(new Date().toISOString().split('T')[0]);
    setSheetOpen(true);
  }
  function triggerExportSalaryPdf() {
    return void handleExportSalaryPdf();
  }
  function handleSetStartDate(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setStartDate(e.target.value);
  }
  function handleSetEndDate(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setEndDate(e.target.value);
  }
  function clearDateRange() {
    setStartDate('');
    setEndDate('');
  }
  function handleSetVisibleCount() {
    return setVisibleCount((prev) => prev + 40);
  }
  function handleAddExpenseSheetClose() {
    if (!saving && confirmDiscard()) setSheetOpen(false);
  }
  function triggerAdd() {
    return void handleAdd();
  }
  function handleSetConfirmDelete() {
    return setConfirmDelete(null);
  }
  function triggerDeleteConfirmed() {
    return void handleDeleteConfirmed();
  }
  return (
    <div className="workspace-content space-y-4">
      <ExpensesSummaryCard
        grandTotal={grandTotal}
        salaryTotal={salaryTotal}
        nonSalaryTotal={nonSalaryTotal}
        showDateFilter={showDateFilter}
        hasDates={Boolean(startDate || endDate)}
        refreshing={refreshing}
        printingSalary={printingSalary}
        isAr={isAr}
        locale={locale}
        onToggleDateFilter={handleSetShowDateFilter}
        onRefresh={handleRefreshData}
        onOpenAdd={handleExpensesSummaryCardOpenAdd}
        onExportSalary={triggerExportSalaryPdf}
      />

      {showDateFilter && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={startDate}
              onChange={handleSetStartDate}
              aria-label={isAr ? 'من تاريخ' : 'From'}
              className="h-10 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
            />
            <input
              type="date"
              value={endDate}
              onChange={handleSetEndDate}
              aria-label={isAr ? 'إلى تاريخ' : 'To'}
              className="h-10 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
            />
          </div>
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={clearDateRange}
              className="text-xs font-bold text-red-700 dark:text-red-400 flex items-center gap-1"
            >
              <X size={13} />
              <span>{isAr ? 'مسح التاريخ' : 'Clear dates'}</span>
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {EXPENSE_CATEGORIES.map((c) => {
          function selectCategory() {
            setCatFilter(c.id);
            setVisibleCount(40);
          }
          return (
            <button
              key={c.id}
              type="button"
              onClick={selectCategory}
              className={clsx(
                'min-h-[46px] px-3.5 rounded-xl text-sm font-bold whitespace-nowrap shrink-0',
                catFilter === c.id
                  ? 'bg-brand text-white'
                  : 'bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300',
              )}
            >
              {isAr ? c.ar : c.en}
            </button>
          );
        })}
      </div>

      <ExpensesListSection
        loading={loading}
        filteredExpenses={filteredExpenses}
        visibleCount={visibleCount}
        isAr={isAr}
        locale={locale}
        onDelete={setConfirmDelete}
        onLoadMore={handleSetVisibleCount}
      />

      <AddExpenseSheet
        open={sheetOpen}
        description={description}
        amount={amount}
        expenseDate={expenseDate}
        category={category}
        staffId={staffId}
        staff={staff}
        saving={saving}
        isAr={isAr}
        onClose={handleAddExpenseSheetClose}
        onDescriptionChange={setDescription}
        onAmountChange={setAmount}
        onDateChange={setExpenseDate}
        onCategoryChange={setCategory}
        onStaffChange={setStaffId}
        onSave={triggerAdd}
      />

      <BottomSheet
        open={!!confirmDelete}
        onClose={handleSetConfirmDelete}
        title={isAr ? 'تأكيد حذف المصروف' : 'Confirm Expense Deletion'}
        footer={
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleSetConfirmDelete}
              className="h-12 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-xs font-bold"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={triggerDeleteConfirmed}
              className="h-12 rounded-2xl bg-red-600 text-white text-xs font-bold"
            >
              {isAr ? 'حذف' : 'Delete'}
            </button>
          </div>
        }
      >
        <p className="text-sm text-neutral-600 dark:text-neutral-300">
          {isAr
            ? `هل تريد حذف "${confirmDelete?.description}" بقيمة ${formatEgp(confirmDelete?.amount || 0, locale)}؟`
            : `Delete "${confirmDelete?.description}" (${formatEgp(confirmDelete?.amount || 0, locale)})?`}
        </p>
      </BottomSheet>
    </div>
  );
}
