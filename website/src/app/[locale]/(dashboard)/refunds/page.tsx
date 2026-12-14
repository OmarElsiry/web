'use client';

import { useState, useEffect, useCallback, useMemo, useDeferredValue } from 'react';
import { RefreshCcw, Calendar, Loader2, FileText, X, AlertTriangle, User } from 'lucide-react';
import clsx from 'clsx';
import { useTranslations, useLocale } from 'next-intl';
import { Link, useRouter } from '@/i18n/routing';
import RefundModal from '@/components/RefundModal';
import { RefundCorrections, useRefundCorrections, type ReplacementInvoice } from '@/components/RefundCorrections';
import { SearchInput } from '@/components/ui/SearchInput';
import { sliceVisibleItems } from '@/lib/mobile-erp';

interface RefundItem {
    id: string;
    product: { name: string; sku: string };
    quantity: number;
    unitPrice: number;
    subtotal: number;
    condition: string;
}

interface Refund {
    debtApplied: number | null;
    id: string;
    invoiceId: string | null;
    totalAmount: number;
    reason: string | null;
    createdAt: string | Date;
    user?: { name: string | null; username: string } | null;
    invoice: { customerName: string | null; customerPhone: string | null } | null;
    items: RefundItem[];
}

const REFUNDS_PAGE_SIZE = 40;

export default function RefundHistoryPage() {
    const t = useTranslations('Refunds');
    const ts = useTranslations('Sales');
    const locale = useLocale();
    const router = useRouter();
    const isRtl = locale === 'ar';

    const [refunds, setRefunds] = useState<Refund[]>([]);
    const corrections = useRefundCorrections(refunds);
    const [replacement, setReplacement] = useState<ReplacementInvoice | null>(null);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearch = useDeferredValue(searchQuery);
    const [visibleCount, setVisibleCount] = useState(REFUNDS_PAGE_SIZE);
    const [selectedRefund, setSelectedRefund] = useState<Refund | null>(null);

    // Date Filter State
    const [showDateFilter, setShowDateFilter] = useState(false);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    const loadRefundsList = useCallback(async (signal?: AbortSignal): Promise<Refund[]> => {
        const response = await fetch('/api/refunds', {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            signal,
            headers: { Accept: 'application/json' },
        });
        if (response.status === 401) {
            router.replace('/login');
            return [];
        }
        const contentType = response.headers.get('content-type') || '';
        if (!response.ok || !contentType.includes('application/json')) {
            throw new Error(`Refunds request failed (HTTP ${response.status})`);
        }
        const payload = await response.json();
        return Array.isArray(payload?.refunds) ? (payload.refunds as Refund[]) : [];
    }, [router]);

    const fetchRefunds = useCallback(async () => {
        setLoading(true);
        try {
            const data = await loadRefundsList();
            setRefunds(data);
        } catch (error) {
            if ((error as { name?: string })?.name !== 'AbortError') {
                console.warn('Refunds refresh issue:', error);
            }
        } finally {
            setLoading(false);
        }
    }, [loadRefundsList]);

    useEffect(() => {
        const controller = new AbortController();
        loadRefundsList(controller.signal)
            .then(data => {
                if (!controller.signal.aborted) setRefunds(data);
            })
            .catch(error => {
                if (!controller.signal.aborted && (error as { name?: string })?.name !== 'AbortError') {
                    console.warn('Refunds initial load issue:', error);
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => {
            controller.abort();
        };
    }, [loadRefundsList]);

    const filteredRefunds = useMemo(() => {
        const query = deferredSearch.trim().toLowerCase();
        const startTs = startDate ? new Date(startDate).getTime() : null;
        const endTs = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : null;
        return refunds.filter(ref => {
            const invId = (ref.invoiceId || '').toLowerCase();
            const custName = (ref.invoice?.customerName || '').toLowerCase();
            const username = (ref.user?.username || '').toLowerCase();
            const matchesSearch = !query || (
                invId.includes(query) ||
                custName.includes(query) ||
                username.includes(query) ||
                (ref.reason && ref.reason.toLowerCase().includes(query))
            );

            const refTs = new Date(ref.createdAt).getTime();
            const matchesDate =
                (startTs === null || refTs >= startTs) &&
                (endTs === null || refTs <= endTs);

            return matchesSearch && matchesDate;
        });
    }, [refunds, deferredSearch, startDate, endDate]);

    const { items: visibleRefunds, remainingCount: remainingRefunds } = useMemo(
        () => sliceVisibleItems(filteredRefunds, visibleCount),
        [filteredRefunds, visibleCount],
    );

    const handleToggleDateFilter = useCallback(() => setShowDateFilter(prev => !prev), []);
    const handleSearchInput = useCallback((val: string) => {
        setSearchQuery(val);
        setVisibleCount(REFUNDS_PAGE_SIZE);
    }, []);
    const handleStartDateChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setStartDate(e.target.value);
        setVisibleCount(REFUNDS_PAGE_SIZE);
    }, []);
    const handleEndDateChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setEndDate(e.target.value);
        setVisibleCount(REFUNDS_PAGE_SIZE);
    }, []);
    const handleResetFilters = useCallback(() => {
        setStartDate('');
        setEndDate('');
        setVisibleCount(REFUNDS_PAGE_SIZE);
    }, []);
    
    const handleSelectRefundClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        const id = e.currentTarget.dataset.id;
        if (id) {
            const found = refunds.find(r => r.id === id);
            if (found) setSelectedRefund(found);
        }
    }, [refunds]);
    
    const handleCloseMemoClick = useCallback(() => setSelectedRefund(null), []);
    const handlePrintInvoiceClick = useCallback(() => {
        if (selectedRefund?.invoiceId) {
            router.push(`/invoices/${selectedRefund.invoiceId}/print` as any);
        }
    }, [selectedRefund, router]);

    return (
        <div className="space-y-4 zone-fade-in" dir={isRtl ? 'rtl' : 'ltr'}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-red-100 dark:bg-red-950/30 text-red-700 dark:text-red-300 rounded-lg shadow-xs shrink-0">
                        <RefreshCcw size={20} />
                    </div>
                    <div className={clsx('min-w-0', isRtl ? "text-right" : "text-left")}>
                        <h2 className="text-[clamp(1.125rem,1.2vw+0.45rem,1.5rem)] font-black tracking-tight uppercase leading-tight">{t('title')}</h2>
                        <p className="text-xs text-muted-foreground">{t('subtitle')}</p>
                    </div>
                </div>
                <div className="flex gap-2 shrink-0">
                    <button
                        onClick={handleToggleDateFilter}
                        className={clsx(
                            "flex items-center gap-1.5 px-3 py-1.5 border rounded-lg transition-colors font-bold text-xs whitespace-nowrap",
                            showDateFilter ? "bg-red-50 border-red-200 text-red-700 dark:text-red-300 dark:bg-red-950/20 dark:border-red-800" : "bg-card border-border hover:bg-secondary"
                        )}
                    >
                        <Calendar size={14} />
                        {t('buttons.filterDate')}
                    </button>
                    <button
                        onClick={fetchRefunds}
                        className="p-2 bg-card border border-border hover:bg-secondary rounded-lg transition-colors"
                        title={t('buttons.refresh')}
                    >
                        <Loader2 className={clsx(loading && "animate-spin")} size={16} />
                    </button>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
                <AlertTriangle size={16} aria-hidden />
                {isRtl ? 'المرتجع المباشر لا يخصم من مديونية العميل. لخصم المديونية ابدأ المرتجع من فاتورة البيع.' : 'A direct refund leaves customer debt unchanged. To reduce debt, start the return from the original invoice.'}
                <Link href="/invoices" className="font-bold underline">{isRtl ? 'ابحث عن الفاتورة' : 'Find the invoice'}</Link>
            </div>

            <RefundCorrections state={corrections} onReversed={fetchRefunds} onReplace={setReplacement} />
            {replacement && <RefundModal invoice={replacement} onClose={() => setReplacement(null)}
                onSuccess={() => { setReplacement(null); void fetchRefunds(); }} />}

            {/* Filters */}
            <SearchInput
                variant="desktop"
                value={searchQuery}
                onChange={handleSearchInput}
                placeholder={t('filters.search')}
                clearLabel={isRtl ? 'مسح البحث' : 'Clear search'}
                className="h-10 px-3 rounded-xl shadow-xs"
            />

            {/* Date Range Inputs */}
            {showDateFilter && (
                <div className="flex flex-wrap items-center gap-3 p-3 bg-card rounded-xl border border-border shadow-xs">
                    <div className="flex items-center gap-2">
                        <label className="text-xs font-bold uppercase text-muted-foreground">{t('filters.from')}</label>
                        <input
                            type="date"
                            value={startDate}
                            onChange={handleStartDateChange}
                            className="bg-secondary/40 border-none rounded-lg px-2.5 py-1.5 text-xs focus:ring-2 focus:ring-primary/20 outline-none"
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <label className="text-xs font-bold uppercase text-muted-foreground">{t('filters.to')}</label>
                        <input
                            type="date"
                            value={endDate}
                            onChange={handleEndDateChange}
                            className="bg-secondary/40 border-none rounded-lg px-2.5 py-1.5 text-xs focus:ring-2 focus:ring-primary/20 outline-none"
                        />
                    </div>
                    <button
                        onClick={handleResetFilters}
                        className={clsx("text-xs font-bold text-red-500 hover:text-red-600 transition-colors uppercase", isRtl ? "mr-auto" : "ml-auto")}
                    >
                        {t('buttons.reset')}
                    </button>
                </div>
            )}

            {/* Refund List */}
            <div className="grid grid-cols-1 gap-3">
                {loading && refunds.length === 0 ? (
                    <div className="flex flex-col items-center justify-center p-10 text-muted-foreground bg-card rounded-xl border border-dashed border-border">
                        <Loader2 className="animate-spin mb-3" size={28} />
                        <p className="font-medium text-xs">{t('list.loading')}</p>
                    </div>
                ) : filteredRefunds.length === 0 ? (
                    <div className="flex flex-col items-center justify-center p-10 text-muted-foreground bg-card rounded-xl border border-dashed border-border">
                        <X size={28} className="mb-3 opacity-20" />
                        <p className="font-medium text-xs">{t('list.empty')}</p>
                    </div>
                ) : (
                    <>
                        {visibleRefunds.map(ref => (
                            <div
                                key={ref.id}
                                data-id={ref.id}
                                onClick={handleSelectRefundClick}
                                className="group flex flex-col @2xl:flex-row @2xl:items-center justify-between p-3.5 bg-card border border-border rounded-xl hover:border-red-300 dark:hover:border-red-900 hover:shadow-sm transition-colors cursor-pointer gap-3 cv-auto"
                            >

                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="p-2 bg-red-50 dark:bg-red-950/20 text-red-700 dark:text-red-300 rounded-lg shrink-0">
                                        <RefreshCcw size={18} />
                                    </div>
                                    <div className={clsx("space-y-0.5 min-w-0", isRtl ? "text-right" : "text-left")}>
                                        <div className="font-black text-base flex flex-wrap items-center gap-1.5 uppercase tracking-tight">
                                            <span className="truncate">{ref.invoice?.customerName || t('list.walkIn')}</span>
                                            {ref.reason && <span className="text-[10px] font-bold bg-secondary px-2 py-0.5 rounded-md text-muted-foreground shrink-0">{t('list.withReason')}</span>}
                                        </div>
                                        <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-y-0.5 gap-x-2.5 font-medium">
                                            <span className="flex items-center gap-1"><FileText size={11} /> {t('list.invoice')} {(ref.invoiceId || ref.id).slice(0, 8).toUpperCase()}</span>
                                            <span className="hidden sm:inline">•</span>
                                            <span className="flex items-center gap-1"><Calendar size={11} /> {new Date(ref.createdAt).toLocaleDateString(locale)}</span>
                                            <span className="hidden sm:inline">•</span>
                                            <span className="flex items-center gap-1 text-primary"><User size={11} /> @{ref.user?.username || 'staff'}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center gap-4 justify-between @2xl:justify-end shrink-0">
                                    <div className={isRtl ? "text-left" : "text-right"}>
                                        <div className="text-lg sm:text-xl font-black text-red-700 dark:text-red-300 tabular-nums">
                                            - {ts('currency')} {Number(ref.totalAmount).toLocaleString(locale)}
                                        </div>
                                        {ref.debtApplied != null && <div className="text-xs">
                                            {isRtl ? 'خصم من المديونية ' : 'Debt reduction '}{ref.debtApplied.toLocaleString(locale)} ·
                                            {isRtl ? ' يُردّ للعميل ' : ' Reimburse '}{(ref.totalAmount - ref.debtApplied).toLocaleString(locale, { maximumFractionDigits: 2 })}
                                        </div>}
                                        <div className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider mt-0.5">
                                            {t('list.itemsRefunded', { count: ref.items.length.toLocaleString(locale) })}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                        {remainingRefunds > 0 && (
                            <button
                                type="button"
                                onClick={() => setVisibleCount(c => c + REFUNDS_PAGE_SIZE)}
                                className="w-full py-3 rounded-xl border border-border bg-card hover:bg-secondary text-sm font-bold text-foreground transition-colors"
                            >
                                {isRtl ? `عرض المزيد (${remainingRefunds} متبقي)` : `Load more (${remainingRefunds} remaining)`}
                            </button>
                        )}
                    </>
                )}
            </div>

            {selectedRefund && (
                <RefundDetailsModal
                    selectedRefund={selectedRefund}
                    isRtl={isRtl}
                    locale={locale}
                    currency={ts('currency')}
                    t={t}
                    canCorrect={!!corrections.history}
                    onCorrect={() => {
                        setSelectedRefund(null);
                        corrections.setSelected(selectedRefund);
                    }}
                    onClose={handleCloseMemoClick}
                    onPrintInvoice={handlePrintInvoiceClick}
                />
            )}
        </div>
    );
}

function RefundDetailsModal({
    selectedRefund,
    isRtl,
    locale,
    currency,
    t,
    onClose,
    onPrintInvoice,
    onCorrect,
    canCorrect,
}: {
    selectedRefund: Refund;
    isRtl: boolean;
    locale: string;
    currency: string;
    t: ReturnType<typeof useTranslations>;
    onClose: () => void;
    onPrintInvoice: () => void;
    onCorrect: () => void;
    canCorrect: boolean;
}) {
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 zone-fade-in">
            <div className="bg-card w-full max-w-2xl rounded-2xl border border-border shadow-lg overflow-hidden flex flex-col max-h-[90vh]">
                <div className="p-4 border-b border-border flex items-center justify-between bg-red-50/50 dark:bg-red-950/10">
                    <div className={isRtl ? "text-right" : "text-left"}>
                        <h3 className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
                            {t('modal.title')}
                        </h3>
                        <p className="text-[10px] text-muted-foreground font-mono mt-0.5">REF_ID: {selectedRefund.id}</p>
                    </div>
                    <button onClick={onClose} className="p-1.5 hover:bg-secondary rounded-full transition-colors">
                        <X size={18} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                        <div className="p-3 bg-secondary/20 rounded-xl border border-border shadow-xs">
                            <label className="text-[10px] font-black uppercase text-muted-foreground mb-0.5 block">{t('modal.staff')}</label>
                            <div className="text-xs sm:text-sm font-bold flex items-center gap-1.5">
                                <User size={13} className="text-primary" />
                                @{selectedRefund.user?.username || 'staff'}
                            </div>
                        </div>
                        <div className="p-3 bg-secondary/20 rounded-xl border border-border shadow-xs">
                            <label className="text-[10px] font-black uppercase text-muted-foreground mb-0.5 block">{t('modal.customer')}</label>
                            <div className="text-xs sm:text-sm font-bold truncate">
                                {selectedRefund.invoice?.customerName || t('modal.customer')}
                            </div>
                        </div>
                        <div className="p-3 bg-secondary/20 rounded-xl border border-border shadow-xs col-span-2 md:col-span-1">
                            <label className="text-[10px] font-black uppercase text-muted-foreground mb-0.5 block">{t('modal.date')}</label>
                            <div className="text-xs sm:text-sm font-bold">
                                {new Date(selectedRefund.createdAt).toLocaleString(locale)}
                            </div>
                        </div>
                    </div>

                    <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-xl shadow-xs">
                        <label className="text-[10px] font-black uppercase text-amber-800 dark:text-amber-400 mb-1 block flex items-center gap-1">
                            <AlertTriangle size={12} /> {t('modal.reasonTitle')}
                        </label>
                        <p className="text-xs sm:text-sm italic text-amber-900 dark:text-amber-200 leading-relaxed font-medium">
                            {selectedRefund.reason || t('modal.noReason')}
                        </p>
                    </div>

                    <div className="space-y-2">
                        <div className="flex items-center justify-between px-1">
                            <h4 className="font-black text-[10px] uppercase tracking-wider text-muted-foreground">{t('modal.returnedItems')}</h4>
                            <span className="text-[10px] font-bold text-red-500 uppercase">{t('modal.financialReversal')}</span>
                        </div>
                        <div className="border border-border rounded-xl overflow-x-auto shadow-xs bg-card">
                            <table className="w-full text-sm">
                                <thead className="bg-secondary/30 text-muted-foreground">
                                    <tr>
                                        <th className={clsx("px-3 py-2.5 font-black text-[10px] uppercase whitespace-nowrap", isRtl ? "text-right" : "text-left")}>{t('modal.itemDetails')}</th>
                                        <th className="px-3 py-2.5 text-center font-black text-[10px] uppercase whitespace-nowrap">{t('modal.condition')}</th>
                                        <th className="px-3 py-2.5 text-center font-black text-[10px] uppercase whitespace-nowrap">{t('modal.quantity')}</th>
                                        <th className={clsx("px-3 py-2.5 font-black text-[10px] uppercase whitespace-nowrap", isRtl ? "text-left" : "text-right")}>{t('modal.price')}</th>
                                        <th className={clsx("px-3 py-2.5 font-black text-[10px] uppercase whitespace-nowrap", isRtl ? "text-left" : "text-right")}>{t('modal.total')}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                    {selectedRefund.items.map(item => (
                                        <tr key={item.id} className="hover:bg-muted/30 cv-row">
                                            <td className="px-3 py-2.5">
                                                <div className="font-bold text-xs sm:text-sm tracking-tight">{item.product.name}</div>
                                                <div className="text-[10px] font-mono text-muted-foreground uppercase">{item.product.sku}</div>
                                            </td>
                                            <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                                <span className={clsx(
                                                    "text-[10px] font-black px-2 py-0.5 rounded-full border",
                                                    item.condition === 'NEW' ? "bg-green-100 text-green-700 border-green-200" : "bg-red-100 text-red-700 dark:text-red-300 border-red-200"
                                                )}>
                                                    {t(`modal.conditions.${item.condition === 'NEW' ? 'NEW' : 'DAMAGED'}`)}
                                                </span>
                                            </td>
                                            <td className="px-3 py-2.5 text-center font-mono font-bold text-xs">{item.quantity.toLocaleString(locale)}</td>
                                            <td className={clsx("px-3 py-2.5 font-mono text-xs whitespace-nowrap", isRtl ? "text-left" : "text-right")}>{currency} {item.unitPrice.toLocaleString(locale)}</td>
                                            <td className={clsx("px-3 py-2.5 font-mono font-black text-red-700 dark:text-red-300 text-xs whitespace-nowrap", isRtl ? "text-left" : "text-right")}>- {currency} {item.subtotal.toLocaleString(locale)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot className="bg-red-50/50 dark:bg-red-950/10 font-black border-t-2 border-red-100 dark:border-red-900/50">
                                    <tr>
                                        <td colSpan={4} className={clsx("px-3 py-3 text-xs uppercase tracking-wider text-muted-foreground font-bold", isRtl ? "text-left" : "text-right")}>{t('modal.grandTotal')}</td>
                                        <td className={clsx("px-3 py-3 text-red-700 dark:text-red-300 text-base font-black tabular-nums whitespace-nowrap", isRtl ? "text-left" : "text-right")}>- {currency} {Number(selectedRefund.totalAmount).toLocaleString(locale)}</td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>
                </div>

                <div className="p-4 border-t border-border bg-secondary/5 flex flex-wrap gap-2.5">
                    {canCorrect && selectedRefund.debtApplied != null && <button type="button" onClick={onCorrect}
                        className="min-h-11 rounded-xl border border-red-300 px-3 text-xs font-bold text-red-700 dark:text-red-300">
                        {isRtl ? 'عكس المرتجع' : 'Reverse refund'}
                    </button>}
                    {selectedRefund.invoiceId && (
                        <button
                            onClick={onPrintInvoice}
                            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 bg-card border border-border rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-secondary transition-colors shadow-xs"
                        >
                            <FileText size={15} />
                            {t('buttons.viewInvoice')}
                        </button>
                    )}
                    <button
                        onClick={onClose}
                        className="flex-1 py-2.5 bg-primary text-primary-foreground rounded-xl font-bold text-xs uppercase tracking-wider hover:opacity-90 transition-opacity shadow-xs"
                    >
                        {t('buttons.closeMemo')}
                    </button>
                </div>
            </div>
        </div>
    );
}
