'use client';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';

import { useIntent } from '@/lib/use-intent';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { getExpenses, createExpense, deleteExpense, getSalaryReport } from '@/app/actions/expenses';
import { getStaffList } from '@/app/actions/sales';
import { Plus, Trash2, Calendar, User, DollarSign, Tag, Search, Loader2, FileText, Percent, Briefcase, Receipt, X, AlertCircle, CheckCircle2 } from 'lucide-react';
import { printHtmlDocument } from '@/components/ui/PrintExport';
import clsx from 'clsx';
import { sliceVisibleItems } from '@/lib/mobile-erp';

const PAGE_SIZE = 40;

interface Expense {
    id: string;
    description: string;
    amount: number;
    userId: string;
    userName: string;
    category: string | null;
    date: string;
}

interface User {
    id: string;
    name: string | null;
    username: string;
}

export default function ExpensesPage() {
    const t = useTranslations('Expenses');
    const ts = useTranslations('Sales');
    const locale = useLocale();
    const isRtl = locale === 'ar';

    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [users, setUsers] = useState<User[]>([]);
    const [submitting, setSubmitting] = useState(false);
    const [salaryMetrics, setSalaryMetrics] = useState({ salaryTotal: 0, nonSalaryTotal: 0, grandTotal: 0, salaryPercent: 0 });

    // New Expense State
    const [showForm, setShowForm] = useState(false);
    const [formData, setFormData] = useState({
        description: '',
        amount: '',
        userId: '',
        category: '',
        date: new Date().toISOString().split('T')[0]
    });

    useUnsavedChanges(Boolean(formData.description || formData.amount || formData.userId || formData.category
        || formData.date !== new Date().toISOString().split('T')[0]), locale);
    // Filtering
    const [dateRange, setDateRange] = useState({ start: '', end: '' });
    const [categoryFilter, setCategoryFilter] = useState('ALL');
    const [generatingPdf, setGeneratingPdf] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
    const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
    const staffLoadedRef = useRef(false);

    const filterKey = `${dateRange.start}|${dateRange.end}`;
    const [loadedKey, setLoadedKey] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);

    const loadData = useCallback(async (start = dateRange.start, end = dateRange.end) => {
        setRefreshing(true);
        try {
            const expData = await getExpenses(start, end);
            setExpenses(expData.expenses);
            setSalaryMetrics({
                salaryTotal: expData.salaryTotal,
                nonSalaryTotal: expData.nonSalaryTotal,
                grandTotal: expData.grandTotal,
                salaryPercent: expData.salaryPercent
            });
            setLoadedKey(`${start}|${end}`);
        } catch {
            setExpenses([]);
        } finally {
            setRefreshing(false);
        }
    }, [dateRange.start, dateRange.end]);

    useEffect(() => {
        let cancelled = false;
        const start = dateRange.start;
        const end = dateRange.end;
        const key = `${start}|${end}`;
        getExpenses(start, end)
            .then((expData) => {
                if (cancelled) return;
                setExpenses(expData.expenses);
                setSalaryMetrics({
                    salaryTotal: expData.salaryTotal,
                    nonSalaryTotal: expData.nonSalaryTotal,
                    grandTotal: expData.grandTotal,
                    salaryPercent: expData.salaryPercent,
                });
                setLoadedKey(key);
            })
            .catch(() => {
                if (!cancelled) {
                    setExpenses([]);
                    setLoadedKey(key);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [dateRange.start, dateRange.end]);

    const isLoadingData = refreshing || loadedKey !== filterKey;

  const expenseIntent=useIntent();
    const handleSubmit = useCallback(async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        try {
            const res = await createExpense({
        requestId:expenseIntent.id(formData),
                description: formData.description,
                amount: parseFloat(formData.amount),
                userId: formData.userId,
                category: formData.category,
                date: formData.date
            });
            if (res.success) {
                expenseIntent.done();
                setShowForm(false);
                setFormData({
                    description: '',
                    amount: '',
                    userId: '',
                    category: '',
                    date: new Date().toISOString().split('T')[0]
                });
                loadData();
            } else {
                setFeedback({ type: 'error', message: t('alerts.createFailed') });
            }
        } catch (error) {
            console.error(error);
            setFeedback({ type: 'error', message: t('alerts.createFailed') });
        } finally {
            setSubmitting(false);
        }
    }, [formData, loadData, t]);

    const handleConfirmDelete = useCallback(async () => {
        if (!pendingDeleteId) return;
        setDeleting(true);
        try {
            await deleteExpense(pendingDeleteId);
            setPendingDeleteId(null);
            await loadData();
        } catch {
            setFeedback({ type: 'error', message: t('alerts.createFailed') });
        } finally {
            setDeleting(false);
        }
    }, [pendingDeleteId, loadData, t]);

    const handleDeleteExpenseClick = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const id = e.currentTarget.dataset.id;
        if (id) setPendingDeleteId(id);
    }, []);

    const handleStartDateChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setDateRange(prev => ({ ...prev, start: e.target.value }));
        setVisibleCount(PAGE_SIZE);
    }, []);
    const handleEndDateChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setDateRange(prev => ({ ...prev, end: e.target.value }));
        setVisibleCount(PAGE_SIZE);
    }, []);
    const handleCategoryFilterChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
        setCategoryFilter(e.target.value);
        setVisibleCount(PAGE_SIZE);
    }, []);
    const handleToggleForm = useCallback(() => {
        setShowForm(prev => {
            const next = !prev;
            if (next && !staffLoadedRef.current) {
                staffLoadedRef.current = true;
                getStaffList().then(setUsers).catch(() => setUsers([]));
            }
            return next;
        });
    }, []);
    
    const handleDescriptionChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setFormData(prev => ({ ...prev, description: e.target.value })), []);
    const handleAmountChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setFormData(prev => ({ ...prev, amount: e.target.value })), []);
    const handleUserIdChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => setFormData(prev => ({ ...prev, userId: e.target.value })), []);
    const handleCategoryChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => setFormData(prev => ({ ...prev, category: e.target.value })), []);
    const handleDateChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setFormData(prev => ({ ...prev, date: e.target.value })), []);

    const handleExportSalaryPdf = useCallback(async () => {
        if (!dateRange.start || !dateRange.end) {
            setFeedback({ type: 'error', message: t('alerts.selectDateRange') });
            return;
        }
        setFeedback(null);
        setGeneratingPdf(true);
        try {
            const report = await getSalaryReport(dateRange.start, dateRange.end);
            const html = buildSalaryReportHtml(report, { isRtl, locale, currency: ts('currency'), t });
            printHtmlDocument(html);
        } catch (err) {
            console.error(err);
            setFeedback({ type: 'error', message: t('alerts.reportFailed') });
        } finally {
            setGeneratingPdf(false);
        }
    }, [dateRange, locale, t, ts, isRtl]);

    const filteredExpenses = useMemo(() => {
        if (categoryFilter === 'ALL') return expenses;
        if (categoryFilter === 'SALARY') return expenses.filter(e => e.category?.toUpperCase() === 'SALARY');
        return expenses.filter(e => e.category?.toUpperCase() !== 'SALARY');
    }, [expenses, categoryFilter]);

    const visibleSlice = useMemo(
        () => sliceVisibleItems(filteredExpenses, visibleCount),
        [filteredExpenses, visibleCount],
    );

    return (
        <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="p-3 bg-primary/10 text-primary rounded-xl shadow-sm">
                        <Receipt size={28} />
                    </div>
                    <div className={isRtl ? "text-right" : "text-left"}>
                        <h1 className="text-3xl font-black tracking-tighter uppercase text-foreground">
                            {t('title')}
                        </h1>
                        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
                    </div>
                </div>
                <button
                    onClick={handleToggleForm}
                    className={clsx(
                        "flex items-center gap-2 px-6 py-3 rounded-xl transition-colors font-black text-xs uppercase tracking-widest shadow-sm",
                        showForm ? "bg-secondary text-foreground" : "bg-primary text-primary-foreground hover:bg-primary/90"
                    )}
                >
                    {showForm ? <X size={18} /> : <Plus size={18} />}
                    {showForm ? t('buttons.cancel') : t('buttons.newExpense')}
                </button>
            </div>

            {feedback && (
                <div
                    role="alert"
                    className={clsx(
                        "flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium",
                        feedback.type === 'error'
                            ? "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
                            : "bg-green-500/10 border-green-500/30 text-green-700 dark:text-green-300"
                    )}
                >
                    <div className="flex items-center gap-2">
                        {feedback.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
                        <span>{feedback.message}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setFeedback(null)}
                        aria-label={t('buttons.cancel')}
                        className="p-1 rounded hover:bg-black/10"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            <ExpenseMetricsStrip
                salaryMetrics={salaryMetrics}
                isRtl={isRtl}
                locale={locale}
                currency={ts('currency')}
                t={t}
            />

            {/* Controls */}
            <div className="flex flex-wrap items-center gap-3 bg-card p-4 rounded-2xl border border-border shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2 h-10 px-3 bg-secondary/50 border border-border rounded-xl focus-within:ring-2 focus-within:ring-primary/15 focus-within:border-primary">
                        <span className="text-xs font-bold text-muted-foreground shrink-0">{isRtl ? 'من' : 'From'}</span>
                        <input
                            type="date"
                            value={dateRange.start}
                            onChange={handleStartDateChange}
                            className="bg-transparent text-xs font-bold outline-none"
                        />
                    </label>
                    <label className="flex items-center gap-2 h-10 px-3 bg-secondary/50 border border-border rounded-xl focus-within:ring-2 focus-within:ring-primary/15 focus-within:border-primary">
                        <span className="text-xs font-bold text-muted-foreground shrink-0">{isRtl ? 'إلى' : 'To'}</span>
                        <input
                            type="date"
                            value={dateRange.end}
                            onChange={handleEndDateChange}
                            className="bg-transparent text-xs font-bold outline-none"
                        />
                    </label>
                </div>

                <select
                    value={categoryFilter}
                    onChange={handleCategoryFilterChange}
                    className="px-4 py-2 bg-secondary/50 border border-border rounded-xl text-xs font-black uppercase tracking-widest outline-none focus:ring-2 ring-primary/10 cursor-pointer"
                >
                    <option value="ALL">{t('categories.ALL')}</option>
                    <option value="SALARY">{t('categories.SALARY')}</option>
                    <option value="OTHER">{t('categories.OTHER')}</option>
                </select>

                <div className={clsx("flex items-center gap-2", isRtl ? "mr-auto" : "ml-auto")}>
                    <button
                        onClick={handleExportSalaryPdf}
                        disabled={generatingPdf}
                        className="flex items-center gap-2 px-5 py-2.5 bg-secondary hover:bg-secondary/80 text-foreground rounded-xl transition-colors text-xs font-black uppercase tracking-widest shadow-sm disabled:opacity-50"
                    >
                        {generatingPdf ? <Loader2 className="animate-spin" size={14} /> : <FileText size={14} />}
                        {t('buttons.salaryPdf')}
                    </button>
                </div>
            </div>

            {showForm && (
                <NewExpenseForm
                    formData={formData}
                    users={users}
                    submitting={submitting}
                    currency={ts('currency')}
                    t={t}
                    onSubmit={handleSubmit}
                    onDescriptionChange={handleDescriptionChange}
                    onAmountChange={handleAmountChange}
                    onUserIdChange={handleUserIdChange}
                    onCategoryChange={handleCategoryChange}
                    onDateChange={handleDateChange}
                />
            )}

            {/* List */}
            <ExpensesTable
                isLoadingData={isLoadingData}
                filteredCount={filteredExpenses.length}
                visibleSlice={visibleSlice}
                isRtl={isRtl}
                locale={locale}
                currency={ts('currency')}
                t={t}
                onDeleteClick={handleDeleteExpenseClick}
                onLoadMore={() => setVisibleCount(c => c + PAGE_SIZE)}
            />

            {pendingDeleteId && (
                <DeleteExpenseConfirmModal
                    deleting={deleting}
                    t={t}
                    onCancel={() => setPendingDeleteId(null)}
                    onConfirm={handleConfirmDelete}
                />
            )}
        </div>
    );
}

function ExpenseMetricsStrip({
    salaryMetrics,
    isRtl,
    locale,
    currency,
    t,
}: {
    salaryMetrics: { salaryTotal: number; nonSalaryTotal: number; grandTotal: number; salaryPercent: number };
    isRtl: boolean;
    locale: string;
    currency: string;
    t: ReturnType<typeof useTranslations>;
}) {
    return (
        <div className="grid grid-cols-2 @2xl:grid-cols-4 gap-2 sm:gap-3">
            <div className="bg-card p-3 sm:p-4 rounded-xl border border-border shadow-xs group hover:border-primary/50 transition-colors min-w-0">
                <div className="flex items-center gap-2 mb-1.5 min-w-0">
                    <div className="p-1.5 bg-primary/10 rounded-lg text-primary shrink-0"><DollarSign size={15} /></div>
                    <span className="text-[10px] font-black text-muted-foreground uppercase tracking-wider truncate">{t('metrics.totalSpend')}</span>
                </div>
                <div className={clsx("text-[clamp(1rem,1.2vw+0.45rem,1.5rem)] font-black tabular-nums flex items-center gap-1 truncate", isRtl ? "flex-row-reverse" : "flex-row")}>
                    <span className="text-[11px] sm:text-xs font-bold shrink-0">{currency}</span>
                    <span className="truncate">{salaryMetrics.grandTotal.toLocaleString(locale)}</span>
                </div>
            </div>

            <div className="bg-card p-3 sm:p-4 rounded-xl border border-border shadow-xs group hover:border-blue-500/50 transition-colors min-w-0">
                <div className="flex items-center gap-2 mb-1.5 min-w-0">
                    <div className="p-1.5 bg-blue-500/10 rounded-lg text-blue-500 shrink-0"><Briefcase size={15} /></div>
                    <span className="text-[10px] font-black text-muted-foreground uppercase tracking-wider truncate">{t('metrics.salaryTotal')}</span>
                </div>
                <div className={clsx("text-[clamp(1rem,1.2vw+0.45rem,1.5rem)] font-black text-blue-700 dark:text-blue-300 tabular-nums flex items-center gap-1 truncate", isRtl ? "flex-row-reverse" : "flex-row")}>
                    <span className="text-[11px] sm:text-xs font-bold shrink-0">{currency}</span>
                    <span className="truncate">{salaryMetrics.salaryTotal.toLocaleString(locale)}</span>
                </div>
            </div>

            <div className="bg-card p-3 sm:p-4 rounded-xl border border-border shadow-xs group hover:border-orange-500/50 transition-colors min-w-0">
                <div className="flex items-center gap-2 mb-1.5 min-w-0">
                    <div className="p-1.5 bg-orange-500/10 rounded-lg text-orange-500 shrink-0"><Tag size={15} /></div>
                    <span className="text-[10px] font-black text-muted-foreground uppercase tracking-wider truncate">{t('metrics.otherExpenses')}</span>
                </div>
                <div className={clsx("text-[clamp(1rem,1.2vw+0.45rem,1.5rem)] font-black text-orange-800 dark:text-orange-300 tabular-nums flex items-center gap-1 truncate", isRtl ? "flex-row-reverse" : "flex-row")}>
                    <span className="text-[11px] sm:text-xs font-bold shrink-0">{currency}</span>
                    <span className="truncate">{salaryMetrics.nonSalaryTotal.toLocaleString(locale)}</span>
                </div>
            </div>

            <div className="bg-card p-3 sm:p-4 rounded-xl border border-border shadow-xs group hover:border-purple-500/50 transition-colors min-w-0">
                <div className="flex items-center gap-2 mb-1.5 min-w-0">
                    <div className="p-1.5 bg-purple-500/10 rounded-lg text-purple-500 shrink-0"><Percent size={15} /></div>
                    <span className="text-[10px] font-black text-muted-foreground uppercase tracking-wider truncate">{t('metrics.salaryPercent')}</span>
                </div>
                <div className="flex items-end gap-2.5">
                    <span className="text-[clamp(1rem,1.2vw+0.45rem,1.5rem)] font-black text-purple-600 dark:text-purple-300 tabular-nums shrink-0">{salaryMetrics.salaryPercent.toLocaleString(locale)}%</span>
                    <div className="flex-1 h-1.5 bg-secondary rounded-full overflow-hidden mb-1.5">
                        <div className="h-full bg-purple-500 rounded-full transition-[width] duration-200" style={{ width: `${salaryMetrics.salaryPercent}%` }} />
                    </div>
                </div>
            </div>
        </div>
    );
}

function NewExpenseForm({
    formData,
    users,
    submitting,
    currency,
    t,
    onSubmit,
    onDescriptionChange,
    onAmountChange,
    onUserIdChange,
    onCategoryChange,
    onDateChange,
}: {
    formData: { description: string; amount: string; userId: string; category: string; date: string };
    users: User[];
    submitting: boolean;
    currency: string;
    t: ReturnType<typeof useTranslations>;
    onSubmit: (e: React.FormEvent) => void;
    onDescriptionChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onAmountChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onUserIdChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
    onCategoryChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
    onDateChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
    return (
        <div className="bg-card border border-border p-4 sm:p-5 rounded-2xl shadow-md zone-sheet-in">
            <h3 className="text-lg font-black uppercase tracking-tighter mb-4 flex items-center gap-2">
                <Plus size={18} className="text-primary" />
                {t('form.title')}
            </h3>
            <form onSubmit={onSubmit} className="grid grid-cols-1 @md:grid-cols-2 @3xl:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest px-1">{t('form.description')}</label>
                    <div className="flex items-center gap-2.5 border border-border rounded-xl p-2.5 bg-secondary/10 focus-within:ring-2 ring-primary/20 transition-colors">
                        <Tag size={15} className="text-muted-foreground shrink-0" />
                        <input
                            required
                            placeholder={t('form.descriptionPlaceholder')}
                            value={formData.description}
                            onChange={onDescriptionChange}
                            className="flex-1 min-w-0 bg-transparent outline-none text-sm font-bold placeholder:font-normal"
                        />
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest px-1">{t('form.amount', { currency })}</label>
                    <div className="flex items-center gap-2.5 border border-border rounded-xl p-2.5 bg-secondary/10 focus-within:ring-2 ring-primary/20 transition-colors">
                        <DollarSign size={15} className="text-muted-foreground shrink-0" />
                        <input
                            required
                            type="number"
                            min="0.01"
                            step="0.01"
                            placeholder="0.00"
                            value={formData.amount}
                            onChange={onAmountChange}
                            className="flex-1 min-w-0 bg-transparent outline-none text-sm font-bold font-mono tabular-nums"
                        />
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest px-1">{t('form.whoSpent')}</label>
                    <div className="flex items-center gap-2.5 border border-border rounded-xl p-2.5 bg-secondary/10 focus-within:ring-2 ring-primary/20 transition-colors">
                        <User size={15} className="text-muted-foreground shrink-0" />
                        <select
                            required
                            value={formData.userId}
                            onChange={onUserIdChange}
                            className="flex-1 min-w-0 bg-transparent outline-none text-sm font-bold cursor-pointer"
                        >
                            <option value="" className="text-muted-foreground">{t('form.selectStaff')}</option>
                            {users.map(u => (
                                <option key={u.id} value={u.id}>{u.name || u.username}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest px-1">{t('form.category')}</label>
                    <div className="flex items-center gap-2.5 border border-border rounded-xl p-2.5 bg-secondary/10 focus-within:ring-2 ring-primary/20 transition-colors">
                        <Search size={15} className="text-muted-foreground shrink-0" />
                        <select
                            value={formData.category}
                            onChange={onCategoryChange}
                            className="flex-1 min-w-0 bg-transparent outline-none text-sm font-bold cursor-pointer"
                        >
                            <option value="" className="text-muted-foreground">{t('form.selectCategory')}</option>
                            <option value="SALARY">💰 {t('categoriesList.SALARY')}</option>
                            <option value="Utilities">⚡ {t('categoriesList.Utilities')}</option>
                            <option value="Supplies">📦 {t('categoriesList.Supplies')}</option>
                            <option value="Maintenance">🔧 {t('categoriesList.Maintenance')}</option>
                            <option value="Other">📋 {t('categoriesList.Other')}</option>
                        </select>
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest px-1">{t('form.date')}</label>
                    <div className="flex items-center gap-2.5 border border-border rounded-xl p-2.5 bg-secondary/10 focus-within:ring-2 ring-primary/20 transition-colors">
                        <Calendar size={15} className="text-muted-foreground shrink-0" />
                        <input
                            required
                            type="date"
                            value={formData.date}
                            onChange={onDateChange}
                            className="flex-1 min-w-0 bg-transparent outline-none text-sm font-bold"
                        />
                    </div>
                </div>

                <div className="flex items-end">
                    <button
                        disabled={submitting}
                        className="w-full bg-primary text-primary-foreground py-2.5 rounded-xl font-black uppercase text-xs tracking-widest hover:bg-primary/90 transition-colors flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
                    >
                        {submitting ? <Loader2 className="animate-spin" size={16} /> : <Receipt size={16} />}
                        {t('form.save')}
                    </button>
                </div>
            </form>
        </div>
    );
}

function buildSalaryReportHtml(
    report: Awaited<ReturnType<typeof getSalaryReport>>,
    opts: { isRtl: boolean; locale: string; currency: string; t: ReturnType<typeof useTranslations> },
): string {
    const { isRtl, locale, currency, t } = opts;
    return `<!DOCTYPE html>
<html dir="${isRtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<title>${t('report.title')}</title>
<style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;700;900&display=swap');
    body { font-family: 'Inter', sans-serif; max-width: 1000px; margin: 0 auto; padding: 60px; color: #1a1a1a; line-height: 1.5; }
    h1 { text-align: center; font-weight: 900; text-transform: uppercase; letter-spacing: -0.05em; font-size: 32px; border-bottom: 4px solid #3b82f6; padding-bottom: 20px; margin-bottom: 40px; }
    .period { text-align: center; color: #6b7280; font-weight: 700; margin-bottom: 40px; text-transform: uppercase; letter-spacing: 0.1em; font-size: 12px; }
    .summary { background: #f3f4f6; padding: 30px; border-radius: 20px; margin-bottom: 40px; display: flex; justify-content: space-around; }
    .summary-item { text-align: center; }
    .summary-item .value { font-size: 28px; font-weight: 900; color: #3b82f6; }
    .summary-item .label { font-size: 10px; color: #6b7280; font-weight: 900; text-transform: uppercase; letter-spacing: 0.1em; margin-top: 5px; }
    .employee { margin-bottom: 30px; border: 1px solid #e5e7eb; border-radius: 16px; overflow: hidden; }
    .employee-header { background: #1f2937; color: white; padding: 16px 24px; display: flex; justify-content: space-between; align-items: center; }
    .employee-header span:first-child { font-weight: 900; text-transform: uppercase; letter-spacing: 0.05em; }
    .employee-header span:last-child { font-weight: 900; font-size: 18px; }
    .employee-entries { padding: 0; }
    .entry { display: flex; justify-content: space-between; padding: 12px 24px; border-bottom: 1px solid #f3f4f6; }
    .entry:last-child { border-bottom: none; }
    .entry span:first-child { font-family: monospace; color: #6b7280; }
    .entry span:nth-child(2) { font-weight: 700; }
    .entry span:last-child { font-weight: 900; color: #ef4444; }
    @media print { body { padding: 20px; } .employee { break-inside: avoid; } }
</style></head><body>
<h1>📋 ${t('report.title')}</h1>
<div class="period">${t('report.period', { start: new Date(report.period.startDate).toLocaleDateString(locale), end: new Date(report.period.endDate).toLocaleDateString(locale) })}</div>
<div class="summary">
    <div class="summary-item"><div class="value">${currency} ${report.grandTotal.toLocaleString(locale)}</div><div class="label">${t('report.totalSalaries')}</div></div>
    <div class="summary-item"><div class="value">${report.employees.length.toLocaleString(locale)}</div><div class="label">${t('report.employees')}</div></div>
</div>
${report.employees.map(emp => `
<div class="employee">
    <div class="employee-header">
        <span>${emp.name}</span>
        <span>${currency} ${emp.total.toLocaleString(locale)}</span>
    </div>
    <div class="employee-entries">
        ${emp.entries.map(e => `
        <div class="entry">
            <span>${new Date(e.date).toLocaleDateString(locale)}</span>
            <span>${e.description}</span>
            <span>${currency} ${e.amount.toLocaleString(locale)}</span>
        </div>`).join('')}
    </div>
</div>`).join('')}
</body></html>`;
}

function ExpensesTable({
    isLoadingData,
    filteredCount,
    visibleSlice,
    isRtl,
    locale,
    currency,
    t,
    onDeleteClick,
    onLoadMore,
}: {
    isLoadingData: boolean;
    filteredCount: number;
    visibleSlice: ReturnType<typeof sliceVisibleItems<Expense>>;
    isRtl: boolean;
    locale: string;
    currency: string;
    t: ReturnType<typeof useTranslations>;
    onDeleteClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
    onLoadMore: () => void;
}) {
    const alignClass = isRtl ? 'text-right' : 'text-left';
    return (
        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="bg-secondary/30 border-b border-border">
                        <tr>
                            <th className={clsx("px-6 py-4 font-black text-[10px] uppercase tracking-widest text-muted-foreground", alignClass)}>{t('table.date')}</th>
                            <th className={clsx("px-6 py-4 font-black text-[10px] uppercase tracking-widest text-muted-foreground", alignClass)}>{t('table.description')}</th>
                            <th className={clsx("px-6 py-4 font-black text-[10px] uppercase tracking-widest text-muted-foreground", alignClass)}>{t('table.category')}</th>
                            <th className={clsx("px-6 py-4 font-black text-[10px] uppercase tracking-widest text-muted-foreground", alignClass)}>{t('table.spentBy')}</th>
                            <th className={clsx("px-6 py-4 font-black text-[10px] uppercase tracking-widest text-muted-foreground", isRtl ? "text-left" : "text-right")}>{t('table.amount')}</th>
                            <th className={clsx("px-6 py-4 font-black text-[10px] uppercase tracking-widest text-muted-foreground", alignClass)}>{t('table.actions')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {isLoadingData ? (
                            <tr>
                                <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground">
                                    <div className="flex flex-col items-center justify-center gap-3">
                                        <Loader2 className="animate-spin text-primary" size={32} />
                                        <span className="font-bold uppercase text-xs tracking-widest">{t('table.loading')}</span>
                                    </div>
                                </td>
                            </tr>
                        ) : filteredCount === 0 ? (
                            <tr>
                                <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground">
                                    <div className="flex flex-col items-center gap-2">
                                        <Receipt size={40} className="mb-2 opacity-20" />
                                        <p className="text-lg font-black uppercase tracking-tight">{t('table.noResults')}</p>
                                    </div>
                                </td>
                            </tr>
                        ) : (
                            visibleSlice.items.map(exp => {
                                const isSalary = exp.category?.toUpperCase() === 'SALARY';
                                return (
                                    <tr key={exp.id} className="cv-row hover:bg-muted/50 transition-colors group">
                                        <td className={clsx("px-6 py-4 font-bold text-muted-foreground", alignClass)}>
                                            {new Date(exp.date).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' })}
                                        </td>
                                        <td className={clsx("px-6 py-4 font-bold text-foreground", alignClass)}>{exp.description}</td>
                                        <td className={clsx("px-6 py-4", alignClass)}>
                                            {exp.category && (
                                                <span className={clsx(
                                                    "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-tighter border",
                                                    isSalary ? "bg-blue-50 text-blue-700 dark:text-blue-300 border-blue-200 dark:bg-blue-900/20 dark:border-blue-800" : "bg-secondary/50 text-muted-foreground border-border"
                                                )}>
                                                    {isSalary ? '💰 ' : ''}
                                                    {t.has(`categoriesList.${exp.category}`) ? t(`categoriesList.${exp.category}`) : exp.category}
                                                </span>
                                            )}
                                        </td>
                                        <td className={clsx("px-6 py-4 font-medium", alignClass)}>{exp.userName}</td>
                                        <td className={clsx("px-6 py-4 font-mono font-black text-red-700 dark:text-red-300 tabular-nums flex items-center gap-1", isRtl ? "justify-end flex-row-reverse" : "justify-end flex-row")}>
                                            <span className="text-xs">-</span>
                                            <span className="text-xs font-bold">{currency}</span>
                                            <span>{exp.amount.toLocaleString(locale)}</span>
                                        </td>
                                        <td className={clsx("px-6 py-4", alignClass)}>
                                            <button
                                                data-id={exp.id}
                                                onClick={onDeleteClick}
                                                className="p-2 hover:bg-red-50 text-muted-foreground hover:text-red-500 rounded-xl transition-colors"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
            {visibleSlice.hasMore && (
                <div className="p-4 border-t border-border flex justify-center bg-secondary/10">
                    <button
                        type="button"
                        onClick={onLoadMore}
                        className="px-5 py-2 rounded-xl border border-border bg-background hover:bg-secondary text-xs font-bold"
                    >
                        {isRtl ? `عرض المزيد (${visibleSlice.remainingCount})` : `Load more (${visibleSlice.remainingCount})`}
                    </button>
                </div>
            )}
        </div>
    );
}

function DeleteExpenseConfirmModal({
    deleting,
    t,
    onCancel,
    onConfirm,
}: {
    deleting: boolean;
    t: ReturnType<typeof useTranslations>;
    onCancel: () => void;
    onConfirm: () => void;
}) {
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
            <div className="bg-card w-full max-w-md rounded-2xl border border-border shadow-md p-6 space-y-5 zone-sheet-in">
                <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 shrink-0">
                        <AlertCircle size={22} />
                    </div>
                    <p className="text-sm font-semibold text-foreground leading-relaxed">
                        {t('alerts.deleteConfirm')}
                    </p>
                </div>
                <div className="flex justify-end gap-3">
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={deleting}
                        className="px-4 py-2 rounded-xl border border-border hover:bg-secondary text-sm font-bold"
                    >
                        {t('buttons.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={deleting}
                        className="px-4 py-2 rounded-xl bg-red-600 text-white hover:bg-red-700 text-sm font-bold flex items-center gap-2 disabled:opacity-60"
                    >
                        {deleting && <Loader2 className="animate-spin" size={16} />}
                        {t('buttons.delete')}
                    </button>
                </div>
            </div>
        </div>
    );
}
