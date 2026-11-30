'use client';

import { useState, useEffect, useCallback, useMemo, useDeferredValue, memo } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations, useLocale } from 'next-intl';
import { FileText, Calendar, Loader2, X, Printer, RefreshCcw, Pencil, Save, AlertCircle, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { getInvoices, updateInvoice } from '@/app/actions/invoices';
import { printElement } from '@/components/ui/PrintExport';
import clsx from 'clsx';
import { getProducts } from '@/app/actions/sales';
import { useRouter } from '@/i18n/routing';
import { SearchInput } from '@/components/ui/SearchInput';
import { sliceVisibleItems } from '@/lib/mobile-erp';

const RefundModal = dynamic(() => import('@/components/RefundModal'), {
    ssr: false,
});

const INVOICES_PAGE_SIZE = 40;

interface Invoice {
    id: string;
    customerName: string | null;
    customerPhone: string | null;
    customerAddress: string | null;
    user?: {
        id: string;
        name: string | null;
        username: string;
        phone: string | null;
        address: string | null;
    };
    date: Date;
    totalAmount: number;
    paymentMethod: string;
    previousBalance?: number;
    amountPaid?: number;
    currentBalance?: number;
    items?: Array<{
        id: string;
        productId: string;
        product: { name: string, sku: string, baseSellingPrice?: number };
        quantity: number;
        refundableQuantity: number;
        unitPrice: number;
        subtotal: number;
    }>;
}

interface FieldWrapperProps {
    id: string;
    label: string;
    children: React.ReactNode;
    alwaysShow?: boolean;
    isVisible: boolean;
    isHiddenOverride: boolean;
    isHidden: boolean;
    isEditing: boolean;
    isRtl: boolean;
    onToggle: (id: string) => void;
}

const FieldWrapper = memo(function FieldWrapper({
    id,
    label,
    children,
    alwaysShow = false,
    isVisible,
    isHiddenOverride,
    isHidden,
    isEditing,
    isRtl,
    onToggle,
}: FieldWrapperProps) {
    if (!isVisible && !isEditing) return null;

    return (
        <div className={clsx("relative group", isHiddenOverride && "opacity-50 grayscale")}>
            {isEditing && !alwaysShow && (
                <button
                    type="button"
                    onClick={() => onToggle(id)}
                    className={clsx(
                        "absolute top-0 opacity-0 group-hover:opacity-100 transition-opacity z-10 p-1 rounded-md",
                        isRtl ? "-left-6" : "-right-6",
                        isHidden ? "text-red-500 bg-red-50" : "text-muted-foreground hover:bg-secondary"
                    )}
                    title={isHidden ? "Show field" : "Hide field"}
                >
                    {isHidden ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
            )}
            <div className="mb-1 text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1">
                {isHidden && isEditing && <EyeOff size={10} className="text-red-500" />}
                {label}
            </div>
            {children}
        </div>
    );
});

export default function InvoicesPage() {
    const t = useTranslations('Invoices');
    const ts = useTranslations('Sales');
    const locale = useLocale();
    const router = useRouter();
    const isRtl = locale === 'ar';
    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearch = useDeferredValue(searchQuery);
    const [visibleCount, setVisibleCount] = useState(INVOICES_PAGE_SIZE);
    // Date Filter State
    const [showDateFilter, setShowDateFilter] = useState(false);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
    const [showRefundModal, setShowRefundModal] = useState(false);

    useEffect(() => {
        let cancelled = false;
        getInvoices()
            .then(data => {
                if (!cancelled) setInvoices(data as unknown as Invoice[]);
            })
            .catch(() => {
                if (!cancelled) setInvoices([]);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const handlePrintReport = useCallback(() => {
        const dateRangeStr = startDate || endDate ? `<p>${t('report.period', { start: startDate || 'Start', end: endDate || 'Now' })}</p>` : '';
        printElement(t('report.title'), 'print-invoice-list', dateRangeStr, locale);
    }, [startDate, endDate, t, locale]);

    const handleToggleDateFilter = useCallback(() => setShowDateFilter(prev => !prev), []);
    const handleSearchInput = useCallback((val: string) => {
        setSearchQuery(val);
        setVisibleCount(INVOICES_PAGE_SIZE);
    }, []);
    const handleStartDateChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setStartDate(e.target.value);
        setVisibleCount(INVOICES_PAGE_SIZE);
    }, []);
    const handleEndDateChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setEndDate(e.target.value);
        setVisibleCount(INVOICES_PAGE_SIZE);
    }, []);
    const handleClearDateFilter = useCallback(() => {
        setStartDate('');
        setEndDate('');
        setVisibleCount(INVOICES_PAGE_SIZE);
    }, []);

    const handleSelectInvoice = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        const id = e.currentTarget.dataset.id;
        if (!id) return;
        const inv = invoices.find(i => i.id === id);
        if (inv) setSelectedInvoice(inv);
    }, [invoices]);

    const handlePrintIconClick = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        const id = e.currentTarget.dataset.id;
        if (!id) return;
        router.push(`/invoices/${id}/print` as '/invoices');
    }, [router]);

    const handleCloseModal = useCallback(() => setSelectedInvoice(null), []);
    const handleOpenPrintTab = useCallback(() => {
        if (selectedInvoice) router.push(`/invoices/${selectedInvoice.id}/print` as '/invoices');
    }, [selectedInvoice, router]);
    const handleOpenRefundModal = useCallback(() => setShowRefundModal(true), []);
    const handleCloseRefundModal = useCallback(() => setShowRefundModal(false), []);
    const refreshInvoices = useCallback(() => {
        getInvoices()
            .then(data => setInvoices(data as unknown as Invoice[]))
            .catch(() => undefined);
    }, []);
    const handleRefundSuccess = useCallback(() => {
        setShowRefundModal(false);
        setSelectedInvoice(null);
        refreshInvoices();
    }, [refreshInvoices]);
    const handleInvoiceSaved = useCallback(async () => {
        setSelectedInvoice(null);
        const data = await getInvoices();
        setInvoices(data as unknown as Invoice[]);
    }, []);

    const filteredInvoices = useMemo(() => {
        const query = deferredSearch.trim().toLowerCase();
        const startTs = startDate ? new Date(startDate).getTime() : null;
        const endTs = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : null;
        return invoices.filter(inv => {
            const matchesSearch = !query || (
                inv.id.toLowerCase().includes(query) ||
                (inv.customerName && inv.customerName.toLowerCase().includes(query)) ||
                (inv.user?.username && inv.user.username.toLowerCase().includes(query))
            );

            const invTs = new Date(inv.date).getTime();
            const matchesDate =
                (startTs === null || invTs >= startTs) &&
                (endTs === null || invTs <= endTs);

            return matchesSearch && matchesDate;
        });
    }, [invoices, deferredSearch, startDate, endDate]);

    const { items: visibleInvoices, remainingCount: remainingInvoices } = useMemo(
        () => sliceVisibleItems(filteredInvoices, visibleCount),
        [filteredInvoices, visibleCount],
    );

    const filteredReportTotal = useMemo(
        () => filteredInvoices.reduce((sum, inv) => sum + Number(inv.totalAmount), 0),
        [filteredInvoices],
    );

    return (
        <div className="space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[clamp(1.125rem,1.2vw+0.45rem,1.5rem)] font-bold tracking-tight">{t('title')}</h2>
                <div className="flex flex-wrap gap-2">
                    <button
                        onClick={handleToggleDateFilter}
                        className={clsx(
                            "flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border rounded-lg transition-colors whitespace-nowrap",
                            showDateFilter ? "bg-secondary border-primary" : "border-border hover:bg-secondary"
                        )}
                    >
                        <Calendar size={14} />
                        {t('dateRange')}
                    </button>
                    <button
                        onClick={handlePrintReport}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg whitespace-nowrap"
                    >
                        <Printer size={14} />
                        {t('exportReport')}
                    </button>
                </div>
            </div>

            {/* Filters */}
            <SearchInput
                variant="desktop"
                value={searchQuery}
                onChange={handleSearchInput}
                placeholder={t('searchPlaceholder')}
                clearLabel={isRtl ? 'مسح البحث' : 'Clear search'}
                className="h-10 px-3 rounded-xl shadow-sm"
            />

            {/* Date Range Inputs */}
            {showDateFilter && (
                <div className="flex flex-wrap items-center gap-4 p-4 bg-secondary/20 rounded-xl border border-border zone-fade-in">
                    <div className="flex items-center gap-2">
                        <label className="text-sm font-medium">{t('from')}</label>
                        <input
                            type="date"
                            value={startDate}
                            onChange={handleStartDateChange}
                            className="bg-card border border-border rounded-lg px-3 py-2 text-sm"
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <label className="text-sm font-medium">{t('to')}</label>
                        <input
                            type="date"
                            value={endDate}
                            onChange={handleEndDateChange}
                            className="bg-card border border-border rounded-lg px-3 py-2 text-sm"
                        />
                    </div>
                    <button
                        onClick={handleClearDateFilter}
                        className="text-xs text-muted-foreground hover:text-primary transition-colors underline"
                    >
                        {t('clearFilter')}
                    </button>
                </div>
            )}

            {/* List */}
            <div className="space-y-3">
                {loading ? (
                    <div className="flex justify-center p-10 text-muted-foreground">
                        <Loader2 className="animate-spin mr-2" size={28} />
                    </div>
                ) : filteredInvoices.length === 0 ? (
                    <div className="text-center p-10 text-muted-foreground font-medium bg-card rounded-xl border border-border/50">
                        {t('noResults')}
                    </div>
                ) : (
                    <>
                        {visibleInvoices.map(inv => (
                            <div
                                key={inv.id}
                                data-id={inv.id}
                                onClick={handleSelectInvoice}
                                className="flex flex-col @2xl:flex-row @2xl:items-center justify-between p-3.5 bg-card border border-border/50 rounded-xl hover:shadow-md hover:border-primary/20 transition-colors cursor-pointer group gap-3 cv-auto"
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="p-2 bg-primary/5 rounded-xl text-primary group-hover:bg-primary/10 transition-colors shrink-0">
                                        <FileText size={18} />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="font-bold text-base truncate">
                                            {inv.customerName || (inv.user ? `${inv.user.username}` : t('walkInCustomer'))}
                                        </div>
                                        <div className="text-xs text-muted-foreground flex flex-wrap gap-1.5 items-center">
                                            <span className="font-mono bg-secondary px-1.5 py-0.5 rounded text-[11px]"># {inv.id.slice(0, 8).toUpperCase()}</span>
                                            <span>•</span>
                                            <span>{new Date(inv.date).toLocaleDateString(locale)}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className={clsx("flex flex-wrap items-center gap-3 @2xl:gap-5 justify-between w-full @2xl:w-auto shrink-0", locale === 'ar' ? "@2xl:justify-start" : "@2xl:justify-end")}>
                                    <div className={clsx(locale === 'ar' ? "text-left" : "text-right")}>
                                        <div className="font-black text-lg text-primary">{ts('currency')} {Number(inv.totalAmount).toLocaleString(locale)}</div>
                                        <div className="text-[11px] text-muted-foreground font-medium">{inv.paymentMethod}</div>
                                    </div>

                                    <div className="px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase bg-green-500/10 text-green-600 border border-green-500/20 shadow-sm">
                                        {t('paid')}
                                    </div>

                                    <button
                                        data-id={inv.id}
                                        onClick={handlePrintIconClick}
                                        className="p-1.5 bg-secondary/50 hover:bg-primary hover:text-primary-foreground rounded-lg text-muted-foreground transition-colors"
                                        title={t('printTooltip')}
                                        aria-label={t('printTooltip')}
                                    >
                                        <Printer size={16} />
                                    </button>
                                </div>
                            </div>
                        ))}
                        {remainingInvoices > 0 && (
                            <button
                                type="button"
                                onClick={() => setVisibleCount(c => c + INVOICES_PAGE_SIZE)}
                                className="w-full py-3 rounded-xl border border-border bg-card hover:bg-secondary text-sm font-bold text-foreground transition-colors"
                            >
                                {isRtl ? `عرض المزيد (${remainingInvoices} متبقي)` : `Load more (${remainingInvoices} remaining)`}
                            </button>
                        )}
                    </>
                )}
            </div>

            {/* Details Modal */}
            {selectedInvoice && (
                <InvoiceDetailsModal
                    key={selectedInvoice.id}
                    selectedInvoice={selectedInvoice}
                    isRtl={isRtl}
                    locale={locale}
                    currency={ts('currency')}
                    t={t}
                    onClose={handleCloseModal}
                    onOpenPrintTab={handleOpenPrintTab}
                    onOpenRefundModal={handleOpenRefundModal}
                    onSaved={handleInvoiceSaved}
                />
            )}

            {/* Refund Modal */}
            {showRefundModal && selectedInvoice && (
                <RefundModal
                    invoice={selectedInvoice as any}
                    onClose={handleCloseRefundModal}
                    onSuccess={handleRefundSuccess}
                />
            )}

            {/* Hidden Print Content */}
            <PrintableInvoiceList
                filteredInvoices={filteredInvoices}
                filteredReportTotal={filteredReportTotal}
                locale={locale}
                currency={ts('currency')}
                t={t}
                walkInLabel={t('walkInCustomer')}
            />
        </div>
    );
}

interface EditItemRow {
    id: string;
    productId: string;
    name: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    isNew?: boolean;
}

function InvoiceDetailsModal({
    selectedInvoice,
    isRtl,
    locale,
    currency,
    t,
    onClose,
    onOpenPrintTab,
    onOpenRefundModal,
    onSaved,
}: {
    selectedInvoice: Invoice;
    isRtl: boolean;
    locale: string;
    currency: string;
    t: ReturnType<typeof useTranslations>;
    onClose: () => void;
    onOpenPrintTab: () => void;
    onOpenRefundModal: () => void;
    onSaved: () => Promise<void>;
}) {
    const [isEditing, setIsEditing] = useState(false);
    const [editItems, setEditItems] = useState<EditItemRow[]>([]);
    const [editBuyer, setEditBuyer] = useState({ name: '', phone: '', address: '' });
    const [editPayment, setEditPayment] = useState('');
    const [editAmountPaid, setEditAmountPaid] = useState(0);
    const [editDate, setEditDate] = useState('');
    const [editPreviousBalance, setEditPreviousBalance] = useState(0);
    const [editSaving, setEditSaving] = useState(false);
    const [editError, setEditError] = useState<string | null>(null);

    const [availableProducts, setAvailableProducts] = useState<any[]>([]);
    const [productsLoaded, setProductsLoaded] = useState(false);
    const [showProductSearch, setShowProductSearch] = useState(false);
    const [productSearchQuery, setProductSearchQuery] = useState('');
    const deferredProductSearch = useDeferredValue(productSearchQuery);

    const [hiddenFields, setHiddenFields] = useState<string[]>([]);
    const [showHiddenFields, setShowHiddenFields] = useState(false);

    const toggleFieldVisibility = useCallback((fieldId: string) => {
        setHiddenFields(prev =>
            prev.includes(fieldId) ? prev.filter(f => f !== fieldId) : [...prev, fieldId],
        );
    }, []);

    const isFieldVisible = useCallback((fieldId: string) => {
        return showHiddenFields || !hiddenFields.includes(fieldId);
    }, [hiddenFields, showHiddenFields]);

    const getFieldProps = useCallback((id: string, alwaysShow = false) => ({
        isVisible: isFieldVisible(id) || alwaysShow,
        isHiddenOverride: hiddenFields.includes(id) && showHiddenFields && !alwaysShow,
        isHidden: hiddenFields.includes(id),
        isEditing,
        isRtl,
        onToggle: toggleFieldVisibility,
    }), [isFieldVisible, hiddenFields, showHiddenFields, isEditing, isRtl, toggleFieldVisibility]);

    const handleStartEdit = useCallback(() => {
        if (!productsLoaded) {
            setProductsLoaded(true);
            getProducts()
                .then(prods => setAvailableProducts(prods))
                .catch(() => setAvailableProducts([]));
        }
        setEditItems(selectedInvoice.items?.map(it => ({
            id: it.id,
            productId: it.productId,
            name: it.product.name,
            sku: it.product.sku,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
        })) || []);
        setEditBuyer({
            name: selectedInvoice.customerName || '',
            phone: selectedInvoice.customerPhone || '',
            address: selectedInvoice.customerAddress || '',
        });
        setEditPayment(selectedInvoice.paymentMethod);
        setEditAmountPaid(selectedInvoice.amountPaid || 0);
        setEditDate(selectedInvoice.date ? new Date(selectedInvoice.date).toISOString().slice(0, 16) : '');
        setEditPreviousBalance(selectedInvoice.previousBalance || 0);
        setEditError(null);
        setIsEditing(true);
        setShowHiddenFields(true);
    }, [selectedInvoice, productsLoaded]);

    const handleCancelEdit = useCallback(() => {
        setIsEditing(false);
        setEditError(null);
        setShowHiddenFields(false);
    }, []);

    const handleEditItemChange = useCallback((itemId: string, field: 'quantity' | 'unitPrice', value: number) => {
        setEditItems(prev => prev.map(it => it.id === itemId ? { ...it, [field]: value } : it));
    }, []);

    const handleRemoveEditItem = useCallback((itemId: string) => {
        setEditItems(prev => prev.filter(it => it.id !== itemId));
    }, []);

    const handleAddEditItem = useCallback((product: any) => {
        const newItem: EditItemRow = {
            id: 'new-' + Date.now(),
            productId: product.id,
            name: product.name,
            sku: product.sku,
            quantity: 1,
            unitPrice: product.baseSellingPrice || 0,
            isNew: true,
        };
        setEditItems(prev => [...prev, newItem]);
        setProductSearchQuery('');
        setShowProductSearch(false);
    }, []);

    const editTotal = useMemo(
        () => editItems.reduce((s, it) => s + it.quantity * it.unitPrice, 0),
        [editItems],
    );

    const filteredProducts = useMemo(() => {
        if (!deferredProductSearch) return [];
        const q = deferredProductSearch.toLowerCase();
        return availableProducts.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).slice(0, 10);
    }, [availableProducts, deferredProductSearch]);

    const handleSaveEdit = useCallback(async () => {
        setEditSaving(true);
        setEditError(null);
        const result = await updateInvoice(selectedInvoice.id, {
            customerName: editBuyer.name,
            customerPhone: editBuyer.phone,
            customerAddress: editBuyer.address,
            paymentMethod: editPayment as 'CASH' | 'CREDIT' | 'INSTAPAY',
            amountPaid: editAmountPaid,
            previousBalance: editPreviousBalance,
            date: editDate ? new Date(editDate) : undefined,
            items: editItems,
        });
        if (result.success) {
            setIsEditing(false);
            setShowHiddenFields(false);
            await onSaved();
        } else {
            setEditError(result.error || t('errors.updateFailed'));
        }
        setEditSaving(false);
    }, [selectedInvoice.id, editBuyer, editPayment, editAmountPaid, editPreviousBalance, editDate, editItems, onSaved, t]);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 zone-fade-in">
            <div className="bg-card w-full max-w-4xl rounded-2xl border border-border/50 shadow-lg overflow-hidden flex flex-col max-h-[95vh]">
                <div className="px-4 py-3 border-b border-border/50 flex flex-wrap items-center justify-between gap-2 bg-muted/20">
                    <div className="flex flex-wrap items-center gap-3">
                        <h3 className="text-lg font-black flex items-center gap-2">
                            {isEditing ? t('details.editOrder', { defaultValue: 'Edit Invoice' }) : t('details.title')}
                        </h3>
                        {!isEditing && (
                            <div className="flex items-center gap-2 text-xs font-bold bg-secondary px-2.5 py-1 rounded-lg border border-border/50">
                                <label className="flex items-center gap-1.5 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={showHiddenFields}
                                        onChange={(e) => setShowHiddenFields(e.target.checked)}
                                        className="accent-primary"
                                    />
                                    {t('showHidden', { defaultValue: 'Show Hidden Fields' })}
                                </label>
                            </div>
                        )}
                    </div>
                    <button onClick={onClose} className="p-1.5 bg-background hover:bg-red-50 hover:text-red-500 rounded-full transition-colors border border-border/50 shadow-sm">
                        <X size={18} />
                    </button>
                </div>

                <div id="print-invoice-content" className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
                    <div className="flex flex-wrap justify-between items-start gap-3">
                        <div>
                            <h1 className="text-2xl sm:text-3xl font-black text-foreground mb-0.5">{t('invoiceTitle', { defaultValue: 'INVOICE' })}</h1>
                            <div className="text-sm text-muted-foreground font-medium">#{selectedInvoice.id.slice(0, 8).toUpperCase()}</div>
                        </div>
                        <div className={clsx("text-sm", isRtl ? "text-left" : "text-right")}>
                            <FieldWrapper id="date" label={t('details.date')} {...getFieldProps('date', true)} alwaysShow>
                                {isEditing ? (
                                    <input
                                        type="datetime-local"
                                        value={editDate}
                                        onChange={e => setEditDate(e.target.value)}
                                        className="bg-secondary/30 border border-border/50 rounded-lg px-3 py-1.5 text-sm font-bold outline-none focus:border-primary/50"
                                    />
                                ) : (
                                    <div className="font-bold">{new Date(selectedInvoice.date).toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' })}</div>
                                )}
                            </FieldWrapper>
                        </div>
                    </div>

                    <InvoiceDetailsCustomerMeta
                        selectedInvoice={selectedInvoice}
                        isEditing={isEditing}
                        editBuyer={editBuyer}
                        editPayment={editPayment}
                        isFieldVisible={isFieldVisible}
                        getFieldProps={getFieldProps}
                        t={t}
                        onBuyerChange={setEditBuyer}
                        onPaymentChange={setEditPayment}
                    />

                    <InvoiceDetailsItemsSection
                        selectedInvoice={selectedInvoice}
                        isEditing={isEditing}
                        editItems={editItems}
                        isRtl={isRtl}
                        locale={locale}
                        currency={currency}
                        t={t}
                        productSearchQuery={productSearchQuery}
                        showProductSearch={showProductSearch}
                        filteredProducts={filteredProducts}
                        onEditItemChange={handleEditItemChange}
                        onRemoveEditItem={handleRemoveEditItem}
                        onAddEditItem={handleAddEditItem}
                        onProductSearchChange={(val) => {
                            setProductSearchQuery(val);
                            setShowProductSearch(true);
                        }}
                        onFocusProductSearch={() => setShowProductSearch(true)}
                    />

                    <InvoiceDetailsFinancialsSection
                        selectedInvoice={selectedInvoice}
                        isEditing={isEditing}
                        editTotal={editTotal}
                        editAmountPaid={editAmountPaid}
                        editPreviousBalance={editPreviousBalance}
                        locale={locale}
                        currency={currency}
                        t={t}
                        isFieldVisible={isFieldVisible}
                        getFieldProps={getFieldProps}
                        onAmountPaidChange={setEditAmountPaid}
                        onPreviousBalanceChange={setEditPreviousBalance}
                    />

                    {isEditing && (
                        <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-700 dark:text-amber-400 text-sm font-bold flex items-center gap-3">
                            <AlertCircle size={20} className="shrink-0" />
                            {t('details.editWarning', { defaultValue: 'You are directly editing this invoice. Financials will be recalculated upon save.' })}
                        </div>
                    )}
                    {editError && (
                        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-600 text-sm font-bold flex items-center gap-3">
                            <AlertCircle size={20} className="shrink-0" />
                            {editError}
                        </div>
                    )}
                </div>

                <div className="p-4 border-t border-border/50 bg-background flex flex-col sm:flex-row gap-2.5 justify-between items-center">
                    <div className="flex gap-2 w-full sm:w-auto">
                        {!isEditing && (
                            <>
                                <button
                                    onClick={handleStartEdit}
                                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 text-xs bg-secondary hover:bg-secondary/80 text-foreground rounded-xl font-bold transition-colors whitespace-nowrap"
                                >
                                    <Pencil size={15} />
                                    {t('details.editOrder')}
                                </button>
                                <button
                                    onClick={onOpenRefundModal}
                                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 text-xs bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-xl font-bold transition-colors whitespace-nowrap"
                                >
                                    <RefreshCcw size={15} />
                                    {t('details.refund')}
                                </button>
                            </>
                        )}
                    </div>

                    <div className="flex gap-2 w-full sm:w-auto">
                        {isEditing ? (
                            <>
                                <button onClick={handleCancelEdit} className="flex-1 sm:flex-none px-4 py-2 text-xs bg-background border border-border/60 hover:bg-secondary rounded-xl font-bold transition-colors whitespace-nowrap">
                                    {t('details.cancelEdit', { defaultValue: 'Cancel' })}
                                </button>
                                <button onClick={handleSaveEdit} disabled={editSaving} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-5 py-2 text-xs bg-primary text-primary-foreground rounded-xl font-black transition-colors hover:bg-primary/90 shadow-sm disabled:opacity-50 whitespace-nowrap">
                                    {editSaving ? <Loader2 className="animate-spin" size={15} /> : <Save size={15} />}
                                    {editSaving ? t('details.saving', { defaultValue: 'Saving...' }) : t('details.saveChanges', { defaultValue: 'Save Invoice' })}
                                </button>
                            </>
                        ) : (
                            <button onClick={onOpenPrintTab} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-5 py-2 text-xs bg-primary text-primary-foreground rounded-xl font-black transition-colors hover:bg-primary/90 shadow-sm whitespace-nowrap">
                                <FileText size={15} /> {t('details.officialInvoice', { defaultValue: 'Official PDF' })}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

function InvoiceDetailsCustomerMeta({
    selectedInvoice,
    isEditing,
    editBuyer,
    editPayment,
    isFieldVisible,
    getFieldProps,
    t,
    onBuyerChange,
    onPaymentChange,
}: {
    selectedInvoice: Invoice;
    isEditing: boolean;
    editBuyer: { name: string; phone: string; address: string };
    editPayment: string;
    isFieldVisible: (id: string) => boolean;
    getFieldProps: (id: string, alwaysShow?: boolean) => Omit<FieldWrapperProps, 'id' | 'label' | 'children' | 'alwaysShow'>;
    t: ReturnType<typeof useTranslations>;
    onBuyerChange: React.Dispatch<React.SetStateAction<{ name: string; phone: string; address: string }>>;
    onPaymentChange: (val: string) => void;
}) {
    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2.5">
                <div className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-primary/50"></span>
                    {t('details.buyerInfo', { defaultValue: 'BILL TO' })}
                </div>

                <div className="bg-background border border-border/50 rounded-xl p-3.5 shadow-sm space-y-2.5">
                    <FieldWrapper id="customerName" label={t('details.name')} {...getFieldProps('customerName', true)} alwaysShow>
                        {isEditing ? (
                            <input type="text" value={editBuyer.name} onChange={e => onBuyerChange(p => ({ ...p, name: e.target.value }))} className="w-full bg-secondary/30 border border-border/50 rounded-lg px-3 py-1.5 text-sm font-bold outline-none focus:border-primary/50" />
                        ) : (
                            <div className="font-bold text-base">{selectedInvoice.customerName || t('walkInCustomer')}</div>
                        )}
                    </FieldWrapper>

                    {(isFieldVisible('customerPhone') || isEditing) && (
                        <FieldWrapper id="customerPhone" label={t('details.phone')} {...getFieldProps('customerPhone')}>
                            {isEditing ? (
                                <input type="text" value={editBuyer.phone} onChange={e => onBuyerChange(p => ({ ...p, phone: e.target.value }))} className="w-full bg-secondary/30 border border-border/50 rounded-lg px-3 py-1.5 text-sm font-medium outline-none focus:border-primary/50" />
                            ) : (
                                <div className="font-medium text-sm">{selectedInvoice.customerPhone || '-'}</div>
                            )}
                        </FieldWrapper>
                    )}

                    {(isFieldVisible('customerAddress') || isEditing) && (
                        <FieldWrapper id="customerAddress" label={t('details.address')} {...getFieldProps('customerAddress')}>
                            {isEditing ? (
                                <input type="text" value={editBuyer.address} onChange={e => onBuyerChange(p => ({ ...p, address: e.target.value }))} className="w-full bg-secondary/30 border border-border/50 rounded-lg px-3 py-1.5 text-sm font-medium outline-none focus:border-primary/50" />
                            ) : (
                                <div className="font-medium text-sm text-muted-foreground">{selectedInvoice.customerAddress || '-'}</div>
                            )}
                        </FieldWrapper>
                    )}
                </div>
            </div>

            <div className="space-y-2.5">
                <div className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-primary/50"></span>
                    {t('details.meta', { defaultValue: 'DETAILS' })}
                </div>

                <div className="bg-background border border-border/50 rounded-xl p-3.5 shadow-sm space-y-2.5">
                    {(isFieldVisible('salesperson') || isEditing) && (
                        <FieldWrapper id="salesperson" label={t('details.salesperson')} {...getFieldProps('salesperson')}>
                            <div className="font-bold text-sm">{selectedInvoice.user?.name || selectedInvoice.user?.username || '-'}</div>
                        </FieldWrapper>
                    )}

                    <FieldWrapper id="paymentMethod" label={t('details.payment')} {...getFieldProps('paymentMethod', true)} alwaysShow>
                        {isEditing ? (
                            <select value={editPayment} onChange={e => onPaymentChange(e.target.value)} className="w-full bg-secondary/30 border border-border/50 rounded-lg px-3 py-1.5 text-sm font-bold outline-none focus:border-primary/50">
                                <option value="CASH">CASH</option>
                                <option value="CREDIT">CREDIT</option>
                                <option value="INSTAPAY">INSTAPAY</option>
                            </select>
                        ) : (
                            <div className="font-bold flex items-center gap-2">
                                {selectedInvoice.paymentMethod}
                            </div>
                        )}
                    </FieldWrapper>
                </div>
            </div>
        </div>
    );
}

function InvoiceDetailsItemsSection({
    selectedInvoice,
    isEditing,
    editItems,
    isRtl,
    locale,
    currency,
    t,
    productSearchQuery,
    showProductSearch,
    filteredProducts,
    onEditItemChange,
    onRemoveEditItem,
    onAddEditItem,
    onProductSearchChange,
    onFocusProductSearch,
}: {
    selectedInvoice: Invoice;
    isEditing: boolean;
    editItems: EditItemRow[];
    isRtl: boolean;
    locale: string;
    currency: string;
    t: ReturnType<typeof useTranslations>;
    productSearchQuery: string;
    showProductSearch: boolean;
    filteredProducts: any[];
    onEditItemChange: (itemId: string, field: 'quantity' | 'unitPrice', value: number) => void;
    onRemoveEditItem: (itemId: string) => void;
    onAddEditItem: (product: any) => void;
    onProductSearchChange: (val: string) => void;
    onFocusProductSearch: () => void;
}) {
    const rows = isEditing ? editItems : selectedInvoice.items;
    return (
        <div className="space-y-4">
            <div className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary/50"></span>
                {t('details.orderItems', { defaultValue: 'LINE ITEMS' })}
            </div>
            <div className="border border-border/50 rounded-xl overflow-x-auto bg-background shadow-sm">
                <table className="w-full text-sm">
                    <thead className="bg-muted/30 text-muted-foreground font-bold text-xs uppercase tracking-wider">
                        <tr>
                            <th className={clsx("p-3", isRtl ? "text-right" : "text-left")}>{t('details.item')}</th>
                            <th className="p-3 text-center w-24">{t('details.qty')}</th>
                            <th className={clsx("p-3 w-28", isRtl ? "text-left" : "text-right")}>{t('details.price')}</th>
                            <th className={clsx("p-3 w-28", isRtl ? "text-left" : "text-right")}>{t('details.subtotal')}</th>
                            {isEditing && <th className="p-3 w-10 text-center"></th>}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border/30">
                        {rows?.map((item: any) => {
                            const qty = item.quantity;
                            const price = item.unitPrice;
                            const subtotal = isEditing ? qty * price : item.subtotal;
                            const name = isEditing ? item.name : item.product.name;
                            const sku = isEditing ? item.sku : item.product.sku;

                            return (
                                <tr key={item.id} className="hover:bg-muted/10 transition-colors">
                                    <td className="p-3">
                                        <div className="font-bold text-sm">{name}</div>
                                        <div className="text-[11px] text-muted-foreground mt-0.5 uppercase tracking-wider">{sku}</div>
                                    </td>
                                    <td className="p-3 text-center">
                                        {isEditing ? (
                                            <input
                                                type="number"
                                                min={1}
                                                value={qty}
                                                onChange={e => onEditItemChange(item.id, 'quantity', parseInt(e.target.value) || 1)}
                                                className="w-16 p-1.5 bg-secondary/30 border border-border/50 rounded-lg text-center font-black outline-none focus:border-primary/50 tabular-nums mx-auto"
                                            />
                                        ) : <span className="font-black text-base">{qty.toLocaleString(locale)}</span>}
                                    </td>
                                    <td className={clsx("p-3", isRtl ? "text-left" : "text-right")}>
                                        {isEditing ? (
                                            <div className="flex items-center gap-1 justify-end">
                                                <span className="text-muted-foreground">{currency}</span>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    step={0.01}
                                                    value={price}
                                                    onChange={e => onEditItemChange(item.id, 'unitPrice', parseFloat(e.target.value) || 0)}
                                                    className="w-20 p-1.5 bg-secondary/30 border border-border/50 rounded-lg text-right font-bold outline-none focus:border-primary/50 tabular-nums"
                                                />
                                            </div>
                                        ) : <span className="font-bold text-muted-foreground">{currency} {price.toLocaleString(locale)}</span>}
                                    </td>
                                    <td className={clsx("p-3 font-black text-base", isRtl ? "text-left" : "text-right")}>
                                        {currency} {subtotal.toLocaleString(locale)}
                                    </td>
                                    {isEditing && (
                                        <td className="p-3 text-center">
                                            <button onClick={() => onRemoveEditItem(item.id)} className="p-1.5 text-muted-foreground hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                                                <Trash2 size={15} />
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            );
                        })}

                        {isEditing && (
                            <tr className="bg-secondary/10">
                                <td colSpan={5} className="p-4">
                                    <div className="relative w-full max-w-md">
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 bg-primary/10 rounded-lg text-primary">
                                                <Plus size={16} strokeWidth={3} />
                                            </div>
                                            <input
                                                type="text"
                                                placeholder={t('searchPlaceholder', { defaultValue: 'Search product to add...' })}
                                                value={productSearchQuery}
                                                onChange={(e) => onProductSearchChange(e.target.value)}
                                                onFocus={onFocusProductSearch}
                                                className="w-full bg-transparent outline-none font-bold placeholder:text-muted-foreground/50 py-2"
                                            />
                                        </div>
                                        {showProductSearch && productSearchQuery && (
                                            <div className="absolute top-full left-0 right-0 mt-2 bg-card border border-border/50 rounded-2xl shadow-lg overflow-hidden z-50">
                                                {filteredProducts.length > 0 ? (
                                                    <div className="max-h-[200px] overflow-y-auto p-2">
                                                        {filteredProducts.map(product => (
                                                            <button
                                                                key={product.id}
                                                                onClick={() => onAddEditItem(product)}
                                                                className="w-full flex items-center justify-between p-3 hover:bg-secondary rounded-xl transition-colors text-left"
                                                            >
                                                                <div>
                                                                    <div className="font-bold text-sm">{product.name}</div>
                                                                    <div className="text-xs text-muted-foreground mt-0.5">{product.sku}</div>
                                                                </div>
                                                                <div className="font-black text-primary">{currency} {product.baseSellingPrice?.toLocaleString(locale)}</div>
                                                            </button>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <div className="p-4 text-center text-muted-foreground text-sm">{t('noResults', { defaultValue: 'No products found' })}</div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function InvoiceDetailsFinancialsSection({
    selectedInvoice,
    isEditing,
    editTotal,
    editAmountPaid,
    editPreviousBalance,
    locale,
    currency,
    t,
    isFieldVisible,
    getFieldProps,
    onAmountPaidChange,
    onPreviousBalanceChange,
}: {
    selectedInvoice: Invoice;
    isEditing: boolean;
    editTotal: number;
    editAmountPaid: number;
    editPreviousBalance: number;
    locale: string;
    currency: string;
    t: ReturnType<typeof useTranslations>;
    isFieldVisible: (id: string) => boolean;
    getFieldProps: (id: string, alwaysShow?: boolean) => Omit<FieldWrapperProps, 'id' | 'label' | 'children' | 'alwaysShow'>;
    onAmountPaidChange: (val: number) => void;
    onPreviousBalanceChange: (val: number) => void;
}) {
    const displayedTotal = isEditing ? editTotal : Number(selectedInvoice.totalAmount);
    const displayedBalance = isEditing
        ? editPreviousBalance + editTotal - editAmountPaid
        : Number(selectedInvoice.currentBalance || 0);

    return (
        <div className="flex flex-col items-end pt-2 space-y-3">
            <div className="w-full md:w-1/2 space-y-2.5 bg-muted/10 p-4 rounded-xl border border-border/50">
                <div className="flex justify-between text-muted-foreground font-bold text-sm">
                    <span>{t('details.grandTotal', { defaultValue: 'TOTAL DUE' })}</span>
                    <span className="text-foreground text-lg font-black">{currency} {displayedTotal.toLocaleString(locale)}</span>
                </div>

                <div className="h-px bg-border/50 my-2" />

                {(isFieldVisible('amountPaid') || isEditing) && (
                    <FieldWrapper id="amountPaid" label={t('details.amountPaid', { defaultValue: 'AMOUNT PAID' })} {...getFieldProps('amountPaid')}>
                        <div className="flex justify-between items-center w-full">
                            <span className="text-muted-foreground text-sm font-bold">{t('details.received', { defaultValue: 'Received' })}</span>
                            {isEditing ? (
                                <input
                                    type="number"
                                    min={0}
                                    step={0.01}
                                    value={editAmountPaid}
                                    onChange={e => onAmountPaidChange(Number(e.target.value))}
                                    className="w-24 p-1.5 bg-background border border-border/50 rounded-lg text-right font-black outline-none focus:border-primary/50 tabular-nums text-green-600"
                                />
                            ) : (
                                <span className="text-green-600 font-bold">{currency} {Number(selectedInvoice.amountPaid || 0).toLocaleString(locale)}</span>
                            )}
                        </div>
                    </FieldWrapper>
                )}

                {(isFieldVisible('previousBalance') || isEditing) && (
                    <FieldWrapper id="previousBalance" label={t('details.previousBalance', { defaultValue: 'PREV BALANCE' })} {...getFieldProps('previousBalance')}>
                        <div className="flex justify-between items-center w-full text-sm">
                            <span className="text-muted-foreground font-bold">{t('details.previousBalance')}</span>
                            {isEditing ? (
                                <input
                                    type="number"
                                    min={0}
                                    step={0.01}
                                    value={editPreviousBalance}
                                    onChange={e => onPreviousBalanceChange(Number(e.target.value))}
                                    className="w-24 p-1.5 bg-background border border-border/50 rounded-lg text-right font-black outline-none focus:border-primary/50 tabular-nums text-orange-600"
                                />
                            ) : (
                                <span className="font-bold text-muted-foreground">{currency} {Number(selectedInvoice.previousBalance || 0).toLocaleString(locale)}</span>
                            )}
                        </div>
                    </FieldWrapper>
                )}

                {(isFieldVisible('currentBalance') || isEditing) && (
                    <FieldWrapper id="currentBalance" label={t('details.currentBalance', { defaultValue: 'CURRENT BALANCE' })} {...getFieldProps('currentBalance')}>
                        <div className="flex justify-between items-center w-full bg-red-500/10 p-3 rounded-xl border border-red-500/20 mt-2">
                            <span className="text-red-600 font-black text-sm">{t('details.currentBalance')}</span>
                            <span className="font-black text-red-600 text-lg">
                                {currency} {displayedBalance.toLocaleString(locale)}
                            </span>
                        </div>
                    </FieldWrapper>
                )}
            </div>
        </div>
    );
}

function PrintableInvoiceList({
    filteredInvoices,
    filteredReportTotal,
    locale,
    currency,
    t,
    walkInLabel,
}: {
    filteredInvoices: Invoice[];
    filteredReportTotal: number;
    locale: string;
    currency: string;
    t: ReturnType<typeof useTranslations>;
    walkInLabel: string;
}) {
    const isAr = locale === 'ar';
    const numAlign = isAr ? 'text-left' : 'text-right';
    return (
        <div id="print-invoice-list" className="hidden">
            <table dir={isAr ? 'rtl' : 'ltr'}>
                <thead>
                    <tr>
                        <th>{t('details.date')}</th>
                        <th>{t('details.id')}</th>
                        <th>{t('details.buyerInfo')}</th>
                        <th className={numAlign}>{t('details.grandTotal')}</th>
                        <th>{t('details.payment')}</th>
                    </tr>
                </thead>
                <tbody>
                    {filteredInvoices.map(inv => (
                        <tr key={inv.id}>
                            <td>{new Date(inv.date).toLocaleDateString(locale)}</td>
                            <td>{inv.id.slice(0, 8).toUpperCase()}</td>
                            <td>{inv.customerName || (inv.user ? inv.user.username : walkInLabel)}</td>
                            <td className={numAlign}>{currency} {Number(inv.totalAmount).toLocaleString(locale)}</td>
                            <td>{inv.paymentMethod}</td>
                        </tr>
                    ))}
                </tbody>
                <tfoot>
                    <tr>
                        <td colSpan={3} className={clsx("font-bold pt-4", numAlign)}>{t('report.total')}</td>
                        <td className={clsx("font-bold pt-4", numAlign)}>
                            {currency} {filteredReportTotal.toLocaleString(locale)}
                        </td>
                        <td></td>
                    </tr>
                </tfoot>
            </table>
        </div>
    );
}
