'use client';

import { useState, useEffect, useCallback } from 'react';
import { getStockMovements } from '@/app/actions/transactions';
import {
    History, RefreshCcw, Loader2,
    ArrowDownLeft, ArrowUpRight, ShoppingCart, ArrowRightLeft,
    MapPin, Package, Calendar
} from 'lucide-react';
import clsx from 'clsx';
import { useTranslations, useLocale } from 'next-intl';

const ITEMS_PER_PAGE = 50;

type TransactionType = 'SALE' | 'IN' | 'OUT' | 'TRANSFER' | 'RETURN' | 'REFUND_RESTOCK' | 'REFUND_DEFECTIVE';

interface TransactionItem {
    id: string;
    quantity: number;
    product?: { name: string; sku?: string | null } | null;
}

interface Transaction {
    id: string;
    type: TransactionType;
    date: string | Date;
    createdById?: string | null;
    items: TransactionItem[];
    fromLocation?: { name: string } | null;
    toLocation?: { name: string } | null;
    supplier?: { name: string } | null;
    [key: string]: unknown;
}

export default function MovementsPage() {
    const t = useTranslations('Movements');
    const locale = useLocale();

    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [page, setPage] = useState(1);
    const [filterType, setFilterType] = useState('ALL');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [pagination, setPagination] = useState({ total: 0, pages: 1, current: 1 });
    const queryKey = `${page}|${filterType}|${startDate}|${endDate}`;
    const [loadedKey, setLoadedKey] = useState('');
    const [refreshing, setRefreshing] = useState(false);
    const loading = refreshing || loadedKey !== queryKey;

    const fetchData = useCallback(async () => {
        setRefreshing(true);
        try {
            const res = await getStockMovements(page, ITEMS_PER_PAGE, { type: filterType, startDate: startDate || undefined, endDate: endDate || undefined });
            if (res.success && res.movements) {
                setTransactions(res.movements);
                setPagination(res.pagination || { total: 0, pages: 1, current: 1 });
            }
        } catch {
            setTransactions([]);
        } finally {
            setRefreshing(false);
            setLoadedKey(`${page}|${filterType}|${startDate}|${endDate}`);
        }
    }, [page, filterType, startDate, endDate]);

    useEffect(() => {
        let cancelled = false;
        getStockMovements(page, ITEMS_PER_PAGE, { type: filterType, startDate: startDate || undefined, endDate: endDate || undefined })
            .then((res) => {
                if (cancelled) return;
                if (res.success && res.movements) {
                    setTransactions(res.movements);
                    setPagination(res.pagination || { total: 0, pages: 1, current: 1 });
                }
            })
            .catch(() => {
                if (!cancelled) setTransactions([]);
            })
            .finally(() => {
                if (!cancelled) setLoadedKey(queryKey);
            });
        return () => {
            cancelled = true;
        };
    }, [page, filterType, startDate, endDate, queryKey]);

    const handleFilterTypeChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
        setFilterType(e.target.value);
        setPage(1);
    }, []);
    const handleStartDateChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setStartDate(e.target.value);
        setPage(1);
    }, []);
    const handleEndDateChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setEndDate(e.target.value);
        setPage(1);
    }, []);
    const handlePrevPage = useCallback(() => setPage(p => Math.max(1, p - 1)), []);
    const handleNextPage = useCallback(() => setPage(p => Math.min(pagination.pages, p + 1)), [pagination.pages]);

    const getTypeConfig = (type: TransactionType) => {
        switch (type) {
            case 'SALE': return { icon: ShoppingCart, color: 'text-blue-700 bg-blue-100 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60', label: t('types.SALE') };
            case 'IN': return { icon: ArrowDownLeft, color: 'text-emerald-800 bg-emerald-100 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60', label: t('types.IN') };
            case 'OUT': return { icon: ArrowUpRight, color: 'text-red-700 bg-red-100 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800/60', label: t('types.OUT') };
            case 'TRANSFER': return { icon: ArrowRightLeft, color: 'text-orange-800 bg-orange-100 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60', label: t('types.TRANSFER') };
            case 'RETURN': return { icon: RefreshCcw, color: 'text-purple-600 bg-purple-100 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/60', label: t('types.RETURN') };
            default: return { icon: History, color: 'text-muted-foreground bg-secondary border-border', label: type };
        }
    };

    return (
        <div className="space-y-4" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
            <div className="flex flex-col @3xl:flex-row items-start @3xl:items-center justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-[clamp(1.125rem,1.2vw+0.45rem,1.5rem)] font-bold tracking-tight text-foreground flex items-center gap-2.5 leading-tight">
                        <History size={20} className="text-primary shrink-0" />
                        <span>{t('title')}</span>
                    </h2>
                    <p className="text-xs text-muted-foreground">{t('subtitle')}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <select
                        aria-label={locale === 'ar' ? 'نوع الحركة' : 'Movement type'}
                        value={filterType}
                        onChange={handleFilterTypeChange}
                        className="h-9 px-2.5 bg-background border border-input rounded-lg text-xs font-medium focus:ring-2 focus:ring-primary"
                    >
                        <option value="ALL">{t('filters.all')}</option>
                        <option value="SALE">{t('filters.sale')}</option>
                        <option value="IN">{t('filters.in')}</option>
                        <option value="OUT">{t('filters.out')}</option>
                        <option value="TRANSFER">{t('filters.transfer')}</option>
                    </select>

                    <div className="flex items-center gap-1.5 bg-card border border-border px-2 h-9 rounded-lg">
                        <input
                            type="date"
                            aria-label={locale === 'ar' ? 'من تاريخ' : 'From date'}
                            value={startDate}
                            onChange={handleStartDateChange}
                            className="bg-transparent text-xs outline-none"
                            placeholder="From"
                        />
                        <span className="text-muted-foreground text-xs">-</span>
                        <input
                            type="date"
                            aria-label={locale === 'ar' ? 'إلى تاريخ' : 'To date'}
                            value={endDate}
                            onChange={handleEndDateChange}
                            className="bg-transparent text-xs outline-none"
                            placeholder="To"
                        />
                    </div>

                    <button onClick={fetchData} disabled={loading} className="h-9 flex items-center gap-1.5 px-3 bg-secondary hover:bg-secondary/80 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap">
                        <RefreshCcw size={14} className={loading ? "animate-spin" : ""} />
                        {t('refresh')}
                    </button>
                </div>
            </div>

            <div className="space-y-3">
                {loading ? (
                    <div className="flex justify-center py-16"><Loader2 className="animate-spin text-muted-foreground" size={28} /></div>
                ) : transactions.length === 0 ? (
                    <div className="text-center py-16 bg-card border border-border rounded-xl text-xs text-muted-foreground">
                        {t('empty')}
                    </div>
                ) : (
                    transactions.map((tx) => {
                        const { icon: Icon, color, label } = getTypeConfig(tx.type);
                        return (
                            <div key={tx.id} className="cv-auto bg-card border border-border rounded-xl p-3 shadow-xs hover:border-primary/30 transition-colors">
                                <div className="flex flex-col @2xl:flex-row gap-3 justify-between">
                                    {/* Header: Type & Date */}
                                    <div className="flex items-start gap-3 min-w-[175px]">
                                        <div className={clsx("p-2 rounded-lg border shrink-0", color)}>
                                            <Icon size={16} />
                                        </div>
                                        <div className="min-w-0">
                                            <h4 className="font-bold text-sm text-foreground">{label}</h4>
                                            <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5">
                                                <Calendar size={11} />
                                                {new Date(tx.date).toLocaleString(locale)}
                                            </div>
                                            {tx.createdById && <div className="text-[11px] text-muted-foreground mt-0.5">{t('labels.by')} {tx.createdById}</div>}
                                        </div>
                                    </div>

                                    {/* Items List */}
                                    <div className="flex-1 space-y-1.5 min-w-0">
                                        {tx.items.map((item: TransactionItem) => (
                                            <div key={item.id} className="flex items-center justify-between gap-2 text-xs p-2 bg-secondary/20 rounded-lg">
                                                <div className="flex items-center gap-2 font-medium min-w-0">
                                                    <Package size={13} className="text-muted-foreground shrink-0" />
                                                    <span className="truncate">{item.product?.name || t('labels.unknown')}</span>
                                                    {item.product?.sku && (
                                                        <span className="text-[11px] text-muted-foreground font-mono shrink-0">({item.product.sku})</span>
                                                    )}
                                                </div>
                                                <div className="font-bold font-mono shrink-0">
                                                    x{item.quantity.toLocaleString(locale)}
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Locations */}
                                    <div className={clsx("min-w-[130px] space-y-1 text-xs shrink-0", locale === 'ar' ? "text-left" : "text-right")}>
                                        {(tx.fromLocation || tx.type === 'SALE' || tx.type === 'OUT') && (
                                            <div className={clsx("flex items-center gap-1.5 text-muted-foreground", locale === 'ar' ? "justify-start" : "justify-end")}>
                                                <span className="text-[11px] uppercase font-bold">{t('labels.from')}</span>
                                                <span className="font-medium text-foreground">{tx.fromLocation?.name || t('labels.unknown')}</span>
                                                <MapPin size={13} />
                                            </div>
                                        )}
                                        {tx.toLocation && (
                                            <div className={clsx("flex items-center gap-1.5 text-muted-foreground", locale === 'ar' ? "justify-start" : "justify-end")}>
                                                <span className="text-[11px] uppercase font-bold">{t('labels.to')}</span>
                                                <span className="font-medium text-foreground">{tx.toLocation?.name}</span>
                                                <MapPin size={13} className="text-green-500" />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}

                {/* Pagination Controls */}
                {pagination.pages > 1 && (
                    <div className="flex justify-center gap-2 pt-4">
                        <button
                            onClick={handlePrevPage}
                            disabled={page === 1}
                            className="px-4 py-2 rounded-lg border border-border hover:bg-secondary disabled:opacity-30"
                        >
                            {t('pagination.prev')}
                        </button>
                        <span className="px-4 py-2 text-sm text-muted-foreground self-center">
                            {t('pagination.status', { page: page.toLocaleString(locale), total: pagination.pages.toLocaleString(locale) })}
                        </span>
                        <button
                            onClick={handleNextPage}
                            disabled={page === pagination.pages}
                            className="px-4 py-2 rounded-lg border border-border hover:bg-secondary disabled:opacity-30"
                        >
                            {t('pagination.next')}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
