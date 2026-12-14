'use client';

import { useState, useEffect, useCallback, useMemo, useDeferredValue } from 'react';
import dynamic from 'next/dynamic';
import {
    Users,
    Phone,
    MapPin,
    UserCircle,
    ExternalLink,
    Loader2,
    Plus,
    AlertCircle,
    UserPlus,
    X,
    Pencil,
    Trash2,
    Save,
    AlertTriangle,
    RefreshCw,
    UploadCloud,
    FileSpreadsheet,
    Banknote,
} from 'lucide-react';
import { getCustomersList, createCustomer, updateCustomer, deleteCustomer } from '@/app/actions/customers';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { Link } from '@/i18n/routing';
import clsx from 'clsx';
import { useTranslations, useLocale } from 'next-intl';
import { normalizeSearch, matchesPhone } from '@/lib/customer-search';
import { SearchInput } from '@/components/ui/SearchInput';
import { sliceVisibleItems } from '@/lib/mobile-erp';
import { RecordPaymentModal, type PaymentTargetCustomer } from '@/components/customers/RecordPaymentModal';

const BulkImportDropzone = dynamic(() => import('@/components/BulkImportDropzone'), { ssr: false });

const PAGE_SIZE = 45;

interface CustomerGroup {
    name: string;
    id: string;
}

interface CustomerParent {
    id: string;
    name: string;
}

interface Customer {
    id: string;
    name: string;
    phone: string | null;
    address: string | null;
    balance: number | string | { toNumber?: () => number };
    governorate: string | null;
    groupId: string | null;
    parentId: string | null;
    group: CustomerGroup | null;
    parent: CustomerParent | null;
    createdAt: Date;
    updatedAt: Date;
}

type ModalMode = 'add' | 'edit' | null;

export default function CustomersPage() {
    const t = useTranslations('Customers');
    const ts = useTranslations('Sales');
    const locale = useLocale();
    const isRtl = locale === 'ar';

    const cached = mobileCache.peek<Customer[]>('desktop:customers');
    const [customers, setCustomers] = useState<Customer[]>(cached ?? []);
    const [search, setSearch] = useState('');
    const deferredSearch = useDeferredValue(search);
    const [debtOnly, setDebtOnly] = useState(false);
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
    const [loading, setLoading] = useState(!cached);
    const [refreshing, setRefreshing] = useState(false);

    // Modal state (shared for add/edit)
    const [modalMode, setModalMode] = useState<ModalMode>(null);
    const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
    const [formData, setFormData] = useState({ name: '', phone: '', address: '', governorate: '' });
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    // Bulk CSV import modal
    const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);

    // Delete state
    const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);

    // Record debt payment modal state (تسجيل دفعة)
    const [paymentTarget, setPaymentTarget] = useState<PaymentTargetCustomer | null>(null);

    const loadCustomers = useCallback(async (force = false) => {
        if (force) setRefreshing(true);
        else if (!mobileCache.peek('desktop:customers')) setLoading(true);
        try {
            const data = await mobileCache.getOrFetch(
                'desktop:customers',
                async () => {
                    const res = await getCustomersList();
                    return Array.isArray(res) ? (res as Customer[]) : [];
                },
                {
                    force,
                    ttlMs: 30_000,
                    tags: [MOBILE_CACHE_TAGS.CUSTOMERS, MOBILE_CACHE_TAGS.DEBTS],
                },
            );
            setCustomers(data);
        } catch {
            if (!mobileCache.peek('desktop:customers')) setCustomers([]);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        mobileCache
            .getOrFetch(
                'desktop:customers',
                async () => {
                    const res = await getCustomersList();
                    return Array.isArray(res) ? (res as Customer[]) : [];
                },
                {
                    ttlMs: 30_000,
                    force: true,
                    tags: [MOBILE_CACHE_TAGS.CUSTOMERS, MOBILE_CACHE_TAGS.DEBTS],
                },
            )
            .then((data) => {
                if (!cancelled) setCustomers(data);
            })
            .catch(() => {
                if (!cancelled && !mobileCache.peek('desktop:customers')) setCustomers([]);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const handleOpenAddModal = useCallback(() => {
        setFormData({ name: '', phone: '', address: '', governorate: '' });
        setFormError(null);
        setEditingCustomer(null);
        setModalMode('add');
    }, []);

    const handleOpenEditModal = useCallback((e: React.MouseEvent, customer: Customer) => {
        e.stopPropagation();
        e.preventDefault();
        setFormData({
            name: customer.name,
            phone: customer.phone || '',
            address: customer.address || '',
            governorate: customer.governorate || '',
        });
        setFormError(null);
        setEditingCustomer(customer);
        setModalMode('edit');
    }, []);

    const handleCloseModal = useCallback(() => {
        setModalMode(null);
        setFormError(null);
        setEditingCustomer(null);
        setFormData({ name: '', phone: '', address: '', governorate: '' });
    }, []);

    const handleSave = useCallback(async () => {
        if (!formData.name.trim()) {
            setFormError(t('errors.nameRequired'));
            return;
        }
        setSaving(true);
        setFormError(null);

        if (modalMode === 'add') {
            const result = await createCustomer({
                name: formData.name,
                phone: formData.phone || undefined,
                address: formData.address || undefined,
                governorate: formData.governorate || undefined,
            });
            if (result.success) {
                mobileCache.invalidateTags([
                    MOBILE_CACHE_TAGS.CUSTOMERS,
                    MOBILE_CACHE_TAGS.DEBTS,
                    MOBILE_CACHE_TAGS.DASHBOARD,
                ]);
                handleCloseModal();
                void loadCustomers(true);
            } else {
                setFormError(result.error || t('errors.createFailed'));
            }
        } else if (modalMode === 'edit' && editingCustomer) {
            const result = await updateCustomer(editingCustomer.id, {
                name: formData.name,
                phone: formData.phone || undefined,
                address: formData.address || undefined,
                governorate: formData.governorate || undefined,
            });
            if (result.success) {
                mobileCache.invalidateTags([
                    MOBILE_CACHE_TAGS.CUSTOMERS,
                    MOBILE_CACHE_TAGS.DEBTS,
                    MOBILE_CACHE_TAGS.DASHBOARD,
                ]);
                handleCloseModal();
                void loadCustomers(true);
            } else {
                setFormError(result.error || t('errors.updateFailed'));
            }
        }
        setSaving(false);
    }, [formData, modalMode, editingCustomer, loadCustomers, handleCloseModal, t]);

    const handleOpenDelete = useCallback((e: React.MouseEvent, customer: Customer) => {
        e.stopPropagation();
        e.preventDefault();
        setDeleteTarget(customer);
        setDeleteError(null);
    }, []);

    const handleCloseDelete = useCallback(() => {
        setDeleteTarget(null);
        setDeleteError(null);
    }, []);

    const handleConfirmDelete = useCallback(async () => {
        if (!deleteTarget) return;
        setDeleting(true);
        setDeleteError(null);
        const result = await deleteCustomer(deleteTarget.id);
        if (result.success) {
            mobileCache.invalidateTags([
                MOBILE_CACHE_TAGS.CUSTOMERS,
                MOBILE_CACHE_TAGS.DEBTS,
                MOBILE_CACHE_TAGS.DASHBOARD,
            ]);
            handleCloseDelete();
            void loadCustomers(true);
        } else {
            setDeleteError(result.error === 'active_invoice_draft'
                ? (isRtl ? 'احفظ مسودة تعديل الفاتورة أو ألغِها قبل حذف العميل.' : 'Save or discard the invoice edit draft before deleting this customer.')
                : result.error || t('errors.deleteFailed'));
        }
        setDeleting(false);
    }, [deleteTarget, loadCustomers, handleCloseDelete, t, isRtl]);

    const handleOpenPayment = useCallback((e: React.MouseEvent, customer: Customer) => {
        e.stopPropagation();
        e.preventDefault();
        setPaymentTarget({
            id: customer.id,
            name: customer.name,
            balance: Number(customer.balance) || 0,
        });
    }, []);

    const handleClosePayment = useCallback(() => {
        setPaymentTarget(null);
    }, []);

    const handlePaymentSuccess = useCallback(
        (res: { customerId: string; remainingBalance: number }) => {
            setCustomers((prev) =>
                prev.map((c) => (c.id === res.customerId ? { ...c, balance: res.remainingBalance } : c)),
            );
            void loadCustomers(true);
        },
        [loadCustomers],
    );

    const handleSearchValueChange = useCallback((val: string) => {
        setSearch(val);
        setVisibleCount(PAGE_SIZE);
    }, []);

    const filtered = useMemo(() => {
        const q = normalizeSearch(deferredSearch);
        return customers.filter((c) => {
            if (debtOnly && Number(c.balance) <= 0) return false;
            if (!q) return true;
            return (
                normalizeSearch(c.name).includes(q) ||
                matchesPhone(c.phone, q) ||
                normalizeSearch(c.governorate || '').includes(q)
            );
        });
    }, [customers, deferredSearch, debtOnly]);

    const visibleSlice = useMemo(
        () => sliceVisibleItems(filtered, visibleCount),
        [filtered, visibleCount],
    );

    const withDebtCount = useMemo(
        () => customers.filter((c) => Number(c.balance) > 0).length,
        [customers],
    );
    const totalDebt = useMemo(
        () => customers.reduce((sum, c) => sum + (Number(c.balance) > 0 ? Number(c.balance) : 0), 0),
        [customers],
    );

    return (
        <div className="space-y-4 max-w-7xl mx-auto" dir={isRtl ? 'rtl' : 'ltr'}>
            {/* Header */}
            <div className="flex flex-col @4xl:flex-row justify-between items-start @4xl:items-center gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Users size={20} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-[clamp(1.15rem,1.3vw+0.5rem,1.5rem)] font-extrabold tracking-tight text-foreground leading-tight">
                            {t('title')}
                        </h1>
                        <p className="text-muted-foreground text-xs sm:text-sm">{t('subtitle')}</p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full @4xl:w-auto">
                    <SearchInput
                        variant="desktop"
                        value={search}
                        onChange={handleSearchValueChange}
                        placeholder={t('searchPlaceholder')}
                        clearLabel={isRtl ? 'مسح البحث' : 'Clear search'}
                        className="flex-1 @sm:flex-initial @sm:w-48"
                    />

                    <button
                        type="button"
                        onClick={() => void loadCustomers(true)}
                        disabled={refreshing}
                        aria-label={isRtl ? 'تحديث العملاء' : 'Refresh customers'}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors shrink-0 disabled:opacity-50"
                    >
                        <RefreshCw size={15} className={refreshing ? 'animate-spin text-primary' : ''} />
                    </button>

                    <Link
                        href={'/reports/debts' as any}
                        className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl border border-border bg-card text-foreground hover:bg-secondary text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                        <FileSpreadsheet size={15} className="text-primary" />
                        <span>{isRtl ? 'كشف المديونيات' : 'Debts Ledger'}</span>
                    </Link>

                    <button
                        type="button"
                        onClick={() => setIsBulkImportOpen(true)}
                        className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl border border-border bg-card text-foreground hover:bg-secondary text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                        <UploadCloud size={15} className="text-primary" />
                        <span>{isRtl ? 'استيراد CSV' : 'Import CSV'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleOpenAddModal}
                        className="h-9 inline-flex items-center gap-1.5 px-3.5 bg-primary text-primary-foreground rounded-xl font-bold text-xs hover:bg-primary/90 transition-colors shadow-sm whitespace-nowrap shrink-0"
                    >
                        <UserPlus size={15} />
                        <span>{t('addCustomer')}</span>
                    </button>
                </div>
            </div>

            {/* Stats Bar */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <button
                    type="button"
                    onClick={() => { setDebtOnly(false); setVisibleCount(PAGE_SIZE); }}
                    className={clsx(
                        'bg-card border rounded-xl p-2.5 sm:p-4 transition-colors text-start min-w-0',
                        !debtOnly ? 'border-primary/50 ring-1 ring-primary/15' : 'border-border hover:border-primary/30',
                    )}
                >
                    <div className="text-[11px] sm:text-xs font-medium text-muted-foreground mb-0.5 truncate">{t('stats.totalCustomers')}</div>
                    <div className="text-[clamp(1rem,1.2vw+0.55rem,1.5rem)] font-extrabold text-foreground m3-num">
                        {customers.length.toLocaleString(locale)}
                    </div>
                </button>
                <button
                    type="button"
                    onClick={() => { setDebtOnly((v) => !v); setVisibleCount(PAGE_SIZE); }}
                    className={clsx(
                        'bg-card border rounded-xl p-2.5 sm:p-4 transition-colors text-start min-w-0',
                        debtOnly ? 'border-red-500/60 ring-1 ring-red-500/20' : 'border-border hover:border-red-500/40',
                    )}
                >
                    <div className="text-[11px] sm:text-xs font-medium text-muted-foreground mb-0.5 flex items-center justify-between gap-1">
                        <span className="truncate">{t('stats.withDebt')}</span>
                        {debtOnly && (
                            <span className="hidden sm:inline text-[11px] font-semibold text-red-700 dark:text-red-400 shrink-0">
                                {isRtl ? 'فلتر نشط' : 'Filtered'}
                            </span>
                        )}
                    </div>
                    <div className="text-[clamp(1rem,1.2vw+0.55rem,1.5rem)] font-extrabold text-red-700 dark:text-red-400 m3-num">
                        {withDebtCount.toLocaleString(locale)}
                    </div>
                </button>
                <div className="bg-card border border-border rounded-xl p-2.5 sm:p-4 min-w-0">
                    <div className="text-[11px] sm:text-xs font-medium text-muted-foreground mb-0.5 truncate">{t('stats.totalOwed')}</div>
                    <div className="text-[clamp(1rem,1.2vw+0.55rem,1.5rem)] font-extrabold text-red-700 dark:text-red-400 m3-num flex items-baseline gap-1 truncate">
                        <span>{totalDebt.toLocaleString(locale)}</span>
                        <span className="text-[10px] sm:text-xs font-semibold text-muted-foreground">{ts('currency')}</span>
                    </div>
                </div>
            </div>

            {/* Customer Grid */}
            {loading ? (
                <div className="flex flex-col items-center justify-center py-20 gap-3">
                    <Loader2 className="animate-spin text-primary" size={32} />
                    <p className="text-muted-foreground font-medium text-sm">{t('loading')}</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 @[540px]:grid-cols-2 @[880px]:grid-cols-3 gap-3">
                    {visibleSlice.items.map((customer) => {
                        const bal = Number(customer.balance) || 0;
                        return (
                            <div
                                key={customer.id}
                                className="cv-auto bg-card border border-border rounded-xl p-3.5 sm:p-4 hover:border-primary/40 transition-colors flex flex-col min-w-0 overflow-hidden"
                            >
                                <div className="flex items-start gap-3 mb-3 min-w-0">
                                    <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                        <UserCircle size={20} />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <h3 className="font-bold text-sm sm:text-base text-foreground line-clamp-1">
                                            {customer.name}
                                        </h3>
                                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-xs">
                                            <span
                                                className={clsx(
                                                    'font-bold m3-num',
                                                    bal > 0
                                                        ? 'text-red-700 dark:text-red-400'
                                                        : 'text-emerald-800 dark:text-emerald-400',
                                                )}
                                            >
                                                {bal > 0
                                                    ? t('card.owes', { currency: ts('currency'), amount: bal.toLocaleString(locale) })
                                                    : t('card.settled')}
                                            </span>
                                            {customer.group && (
                                                <>
                                                    <span className="text-muted-foreground">·</span>
                                                    <span className="text-muted-foreground font-medium">
                                                        {customer.group.name}
                                                    </span>
                                                </>
                                            )}
                                            {customer.governorate && (
                                                <>
                                                    <span className="text-muted-foreground">·</span>
                                                    <span className="text-muted-foreground font-medium">
                                                        {customer.governorate}
                                                    </span>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-1.5 mb-3.5 text-xs text-muted-foreground">
                                    <div className="flex items-center gap-2">
                                        <Phone size={13} className="text-primary shrink-0" />
                                        <span className="m3-num font-medium truncate">{customer.phone || t('card.noPhone')}</span>
                                    </div>
                                    <div className="flex items-start gap-2">
                                        <MapPin size={13} className="shrink-0 mt-0.5 text-primary" />
                                        <span className="line-clamp-2 text-xs leading-relaxed">
                                            {customer.address || t('card.noAddress')}
                                        </span>
                                    </div>
                                </div>

                                <div className="mt-auto pt-2.5 border-t border-border flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                        {bal > 0 && (
                                            <button
                                                type="button"
                                                onClick={(e) => handleOpenPayment(e, customer)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 hover:bg-emerald-700 text-white rounded-lg font-bold text-[11px] transition-colors whitespace-nowrap shadow-xs"
                                                title={isRtl ? 'تسجيل دفعة من مديونية العميل' : 'Record a payment toward customer debt'}
                                            >
                                                <Banknote size={12} />
                                                <span>{isRtl ? 'تسجيل دفعة' : 'Record Payment'}</span>
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={(e) => handleOpenEditModal(e, customer)}
                                            className="inline-flex items-center gap-1 px-2 py-1 bg-secondary hover:bg-primary/10 text-foreground hover:text-primary rounded-lg font-semibold text-[11px] transition-colors whitespace-nowrap"
                                            title={t('editCustomer')}
                                        >
                                            <Pencil size={12} />
                                            <span>{t('editCustomer')}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={(e) => handleOpenDelete(e, customer)}
                                            className="inline-flex items-center gap-1 px-2 py-1 bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-400 rounded-lg font-semibold text-[11px] transition-colors whitespace-nowrap"
                                            title={t('deleteCustomer')}
                                        >
                                            <Trash2 size={12} />
                                            <span>{t('deleteCustomer')}</span>
                                        </button>
                                    </div>
                                    <Link
                                        href={`/customers/profile?id=${customer.id}`}
                                        className="inline-flex items-center gap-1 px-2 py-1 bg-secondary hover:bg-primary hover:text-primary-foreground text-foreground rounded-lg font-semibold text-[11px] transition-colors whitespace-nowrap max-w-full min-w-0"
                                    >
                                        <span className="truncate">{t('card.viewProfile')}</span>
                                        <ExternalLink size={12} className="shrink-0" />
                                    </Link>
                                </div>
                            </div>
                        );
                    })}

                    {filtered.length === 0 && (
                        <div className="col-span-full py-20 text-center bg-card border border-dashed border-border rounded-2xl">
                            <Users size={48} className="mx-auto text-muted-foreground/25 mb-4" />
                            <h3 className="text-lg font-bold text-foreground mb-1">{t('empty.title')}</h3>
                            <p className="text-sm text-muted-foreground">{t('empty.description')}</p>
                        </div>
                    )}

                    {visibleSlice.hasMore && (
                        <div className="col-span-full flex justify-center pt-2">
                            <button
                                type="button"
                                onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
                                className="px-6 py-2.5 rounded-xl border border-border bg-card hover:bg-secondary text-sm font-bold"
                            >
                                {isRtl
                                    ? `عرض المزيد (${visibleSlice.remainingCount})`
                                    : `Load more (${visibleSlice.remainingCount})`}
                            </button>
                        </div>
                    )}
                </div>
            )}

            {modalMode && (
                <CustomerFormModal
                    modalMode={modalMode}
                    formData={formData}
                    setFormData={setFormData}
                    formError={formError}
                    saving={saving}
                    onClose={handleCloseModal}
                    onSave={handleSave}
                    t={t}
                />
            )}

            {isBulkImportOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
                    <BulkImportDropzone
                        onClose={() => setIsBulkImportOpen(false)}
                        onSuccess={() => {
                            mobileCache.invalidateTags([
                                MOBILE_CACHE_TAGS.CUSTOMERS,
                                MOBILE_CACHE_TAGS.DEBTS,
                                MOBILE_CACHE_TAGS.DASHBOARD,
                            ]);
                            setIsBulkImportOpen(false);
                            void loadCustomers(true);
                        }}
                    />
                </div>
            )}

            {deleteTarget && (
                <DeleteCustomerModal
                    deleteTarget={deleteTarget}
                    deleteError={deleteError}
                    deleting={deleting}
                    onClose={handleCloseDelete}
                    onConfirm={handleConfirmDelete}
                    t={t}
                />
            )}

            {paymentTarget && (
                <RecordPaymentModal
                    customer={paymentTarget}
                    locale={locale}
                    currency={ts('currency')}
                    onClose={handleClosePayment}
                    onSuccess={handlePaymentSuccess}
                />
            )}
        </div>
    );
}

function CustomerFormModal({
    modalMode,
    formData,
    setFormData,
    formError,
    saving,
    onClose,
    onSave,
    t,
}: {
    modalMode: 'add' | 'edit';
    formData: { name: string; phone: string; address: string; governorate: string };
    setFormData: React.Dispatch<React.SetStateAction<{ name: string; phone: string; address: string; governorate: string }>>;
    formError: string | null;
    saving: boolean;
    onClose: () => void;
    onSave: () => void;
    t: ReturnType<typeof useTranslations>;
}) {
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
            <div className="bg-card w-full max-w-lg rounded-2xl border border-border shadow-md overflow-hidden zone-sheet-in">
                <div className="flex items-center justify-between px-6 py-4 border-b border-border">
                    <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                            {modalMode === 'edit' ? <Pencil size={18} /> : <UserPlus size={18} />}
                        </div>
                        <div>
                            <h3 className="text-base font-bold text-foreground">
                                {modalMode === 'edit' ? t('editModal.title') : t('modal.title')}
                            </h3>
                            <p className="text-xs text-muted-foreground">
                                {modalMode === 'edit' ? t('editModal.description') : t('modal.description')}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="p-6 space-y-4">
                    {formError && (
                        <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-700 dark:text-red-400 text-xs font-semibold flex items-center gap-2.5">
                            <AlertCircle size={16} className="shrink-0" />
                            <span>{formError}</span>
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-muted-foreground">{t('modal.nameLabel')}</label>
                        <input
                            type="text"
                            placeholder={t('modal.namePlaceholder')}
                            value={formData.name}
                            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                            className="w-full h-10 px-3.5 bg-background border border-border rounded-xl text-sm font-medium text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                            autoFocus
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-muted-foreground">{t('modal.phoneLabel')}</label>
                            <input
                                type="tel"
                                placeholder={t('modal.phonePlaceholder')}
                                value={formData.phone}
                                onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
                                className="w-full h-10 px-3.5 bg-background border border-border rounded-xl text-sm font-medium text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors m3-num"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-muted-foreground">{t('modal.governorateLabel')}</label>
                            <input
                                type="text"
                                placeholder={t('modal.governoratePlaceholder')}
                                value={formData.governorate}
                                onChange={(e) => setFormData((prev) => ({ ...prev, governorate: e.target.value }))}
                                className="w-full h-10 px-3.5 bg-background border border-border rounded-xl text-sm font-medium text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-muted-foreground">{t('modal.addressLabel')}</label>
                        <input
                            type="text"
                            placeholder={t('modal.addressPlaceholder')}
                            value={formData.address}
                            onChange={(e) => setFormData((prev) => ({ ...prev, address: e.target.value }))}
                            className="w-full h-10 px-3.5 bg-background border border-border rounded-xl text-sm font-medium text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                        />
                    </div>
                </div>

                <div className="px-6 py-4 bg-secondary/30 border-t border-border flex justify-end gap-2.5">
                    <button
                        type="button"
                        onClick={onClose}
                        className="h-10 px-4 bg-card border border-border rounded-xl font-semibold text-sm text-foreground hover:bg-secondary transition-colors"
                    >
                        {t('modal.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={onSave}
                        disabled={saving}
                        className="h-10 px-5 rounded-xl font-bold text-sm bg-primary text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 inline-flex items-center gap-2"
                    >
                        {saving ? (
                            <Loader2 className="animate-spin" size={16} />
                        ) : modalMode === 'edit' ? (
                            <>
                                <Save size={15} />
                                <span>{t('editModal.save')}</span>
                            </>
                        ) : (
                            <>
                                <Plus size={15} />
                                <span>{t('modal.create')}</span>
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
}

function DeleteCustomerModal({
    deleteTarget,
    deleteError,
    deleting,
    onClose,
    onConfirm,
    t,
}: {
    deleteTarget: Customer;
    deleteError: string | null;
    deleting: boolean;
    onClose: () => void;
    onConfirm: () => void;
    t: ReturnType<typeof useTranslations>;
}) {
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
            <div className="bg-card w-full max-w-md rounded-2xl border border-red-500/30 shadow-md overflow-hidden zone-sheet-in">
                <div className="p-6 flex flex-col items-center text-center gap-3">
                    <div className="h-12 w-12 bg-red-500/10 rounded-xl flex items-center justify-center text-red-700 dark:text-red-400">
                        <AlertTriangle size={24} />
                    </div>
                    <div>
                        <h3 className="text-lg font-bold text-red-700 dark:text-red-400 mb-1">
                            {t('deleteConfirm.title')}
                        </h3>
                        <p className="text-muted-foreground text-sm">{t('deleteConfirm.message')}</p>
                        <p className="text-base font-bold text-foreground mt-1">&quot;{deleteTarget.name}&quot;</p>
                        <p className="text-red-500 text-xs font-semibold mt-2">{t('deleteConfirm.warning')}</p>
                    </div>
                </div>

                {deleteError && (
                    <div className="mx-6 mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-700 dark:text-red-400 text-xs font-semibold flex items-center gap-2">
                        <AlertCircle size={16} className="shrink-0" />
                        <span>{deleteError}</span>
                    </div>
                )}

                <div className="px-6 py-4 bg-secondary/30 border-t border-border flex justify-end gap-2.5">
                    <button
                        type="button"
                        onClick={onClose}
                        className="h-10 px-4 bg-card border border-border rounded-xl font-semibold text-sm text-foreground hover:bg-secondary transition-colors"
                    >
                        {t('deleteConfirm.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={deleting}
                        className="h-10 px-5 bg-red-600 text-white rounded-xl font-bold text-sm hover:bg-red-700 transition-colors disabled:opacity-50 inline-flex items-center gap-2"
                    >
                        {deleting ? (
                            <Loader2 className="animate-spin" size={16} />
                        ) : (
                            <>
                                <Trash2 size={15} />
                                <span>{t('deleteConfirm.confirm')}</span>
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
}
