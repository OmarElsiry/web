'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { TrendingUp, TrendingDown, DollarSign, Calendar, Loader2 } from 'lucide-react';
import { getInvoices } from '@/app/actions/invoices';
import { getInventory } from '@/app/actions/inventory';
import { useTranslations, useLocale } from 'next-intl';
import clsx from 'clsx';

interface Invoice {
    id: string;
    date: string | Date;
    customerName?: string | null;
    totalAmount: number | string;
    items?: { productId: string; quantity: number }[];
}

interface InventoryProduct {
    product?: {
        id: string;
        costPrice?: number | string;
    };
}

export default function ProfitsPage() {
    const t = useTranslations('Profits');
    const ts = useTranslations('Sales');
    const locale = useLocale();
    const isRtl = locale === 'ar';

    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const [inventory, setInventory] = useState<InventoryProduct[]>([]);
    const [loading, setLoading] = useState(true);

    // Date Filter
    const [showDateFilter, setShowDateFilter] = useState(false);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    useEffect(() => {
        let cancelled = false;
        Promise.all([getInvoices(), getInventory()])
            .then(([inv, stock]) => {
                if (!cancelled) {
                    setInvoices(inv);
                    setInventory(stock);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setInvoices([]);
                    setInventory([]);
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const inventoryCostMap = useMemo(() => {
        const map = new Map<string, number>();
        for (const item of inventory) {
            if (item.product?.id) {
                map.set(item.product.id, Number(item.product.costPrice || 0));
            }
        }
        return map;
    }, [inventory]);

    const filteredInvoices = useMemo(() => {
        const startTs = startDate ? new Date(startDate).getTime() : null;
        const endTs = endDate ? new Date(endDate).setHours(23, 59, 59) : null;
        if (startTs === null && endTs === null) return invoices;
        return invoices.filter(inv => {
            const invTs = new Date(inv.date).getTime();
            return (startTs === null || invTs >= startTs) && (endTs === null || invTs <= endTs);
        });
    }, [invoices, startDate, endDate]);

    const { totalRevenue, estimatedCost, profit, margin } = useMemo(() => {
        let rev = 0;
        let cost = 0;
        for (const inv of filteredInvoices) {
            rev += Number(inv.totalAmount);
            const invItems = inv.items || [];
            for (const item of invItems) {
                const unitCost = inventoryCostMap.get(item.productId) || 0;
                cost += unitCost * item.quantity;
            }
        }
        const net = rev - cost;
        const pct = rev > 0 ? (net / rev) * 100 : 0;
        return { totalRevenue: rev, estimatedCost: cost, profit: net, margin: pct };
    }, [filteredInvoices, inventoryCostMap]);

    const handleToggleDateFilter = useCallback(() => setShowDateFilter(prev => !prev), []);
    const handleStartDateChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setStartDate(e.target.value), []);
    const handleEndDateChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setEndDate(e.target.value), []);
    const handleClearDates = useCallback(() => { setStartDate(''); setEndDate(''); }, []);

    return (
        <div className="space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
            <div className="flex flex-col @xl:flex-row items-start @xl:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2.5 bg-primary/10 text-primary rounded-xl shadow-sm shrink-0">
                        <TrendingUp size={22} />
                    </div>
                    <div className={clsx("min-w-0", isRtl ? "text-right" : "text-left")}>
                        <h2 className="text-[clamp(1.125rem,1.2vw+0.45rem,1.5rem)] font-black tracking-tighter uppercase text-foreground leading-tight">
                            {t('title')}
                        </h2>
                        <p className="text-xs sm:text-sm text-muted-foreground">{t('subtitle')}</p>
                    </div>
                </div>
                <button
                    onClick={handleToggleDateFilter}
                    className={clsx(
                        "flex items-center gap-2 h-9 px-3.5 border rounded-xl transition-colors font-bold text-xs uppercase tracking-widest whitespace-nowrap shrink-0",
                        showDateFilter ? "bg-primary text-primary-foreground border-primary shadow-sm" : "bg-card border-border hover:bg-secondary text-muted-foreground hover:text-foreground"
                    )}
                >
                    <Calendar size={15} />
                    {t('dateRange')}
                </button>
            </div>

            {/* Date Range Inputs */}
            {showDateFilter && (
                <div className="flex flex-wrap items-center gap-3 p-3.5 bg-secondary/20 rounded-xl border border-border shadow-sm zone-fade-in">
                    <div className="flex items-center gap-2">
                        <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{t('from')}</label>
                        <input
                            type="date"
                            value={startDate}
                            onChange={handleStartDateChange}
                            className="bg-card border border-border rounded-xl px-2.5 py-1.5 text-sm font-bold focus:ring-2 focus:ring-primary/10 outline-none"
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{t('to')}</label>
                        <input
                            type="date"
                            value={endDate}
                            onChange={handleEndDateChange}
                            className="bg-card border border-border rounded-xl px-2.5 py-1.5 text-sm font-bold focus:ring-2 focus:ring-primary/10 outline-none"
                        />
                    </div>
                    <button
                        onClick={handleClearDates}
                        className={clsx("text-[10px] font-black uppercase tracking-widest text-red-500 hover:text-red-600 transition-colors", isRtl ? "mr-auto" : "ml-auto")}
                    >
                        {t('clearFilter')}
                    </button>
                </div>
            )}

            <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div className="bg-card border border-border rounded-xl p-2.5 sm:p-4 shadow-sm group hover:border-green-500/50 transition-colors min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 mb-1">
                        <div className="p-1 sm:p-1.5 bg-green-50 text-green-800 dark:text-green-300 rounded-lg dark:bg-green-950/20 shrink-0">
                            <DollarSign size={14} />
                        </div>
                        <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider text-muted-foreground truncate">{t('stats.totalRevenue')}</span>
                    </div>
                    <div className={clsx("text-[clamp(0.95rem,1.2vw+0.45rem,1.6rem)] font-black text-green-800 dark:text-green-300 tabular-nums flex items-center gap-1 truncate", isRtl ? "flex-row-reverse" : "flex-row")}>
                        <span className="text-[10px] sm:text-xs font-bold shrink-0">{ts('currency')}</span>
                        <span className="truncate">{loading ? '...' : totalRevenue.toLocaleString(locale)}</span>
                    </div>
                </div>

                <div className="bg-card border border-border rounded-xl p-2.5 sm:p-4 shadow-sm group hover:border-red-500/50 transition-colors min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 mb-1">
                        <div className="p-1 sm:p-1.5 bg-red-50 text-red-700 dark:text-red-300 rounded-lg dark:bg-red-950/20 shrink-0">
                            <TrendingDown size={14} />
                        </div>
                        <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider text-muted-foreground truncate">{t('stats.estimatedCost')}</span>
                    </div>
                    <div className={clsx("text-[clamp(0.95rem,1.2vw+0.45rem,1.6rem)] font-black text-red-700 dark:text-red-300 tabular-nums flex items-center gap-1 truncate", isRtl ? "flex-row-reverse" : "flex-row")}>
                        <span className="text-[10px] sm:text-xs font-bold shrink-0">{ts('currency')}</span>
                        <span className="truncate">{loading ? '...' : estimatedCost.toLocaleString(locale)}</span>
                    </div>
                </div>

                <div className="bg-card border border-border rounded-xl p-2.5 sm:p-4 shadow-sm group hover:border-primary/50 transition-colors min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 mb-1">
                        <div className="p-1 sm:p-1.5 bg-primary/10 text-primary rounded-lg shrink-0">
                            <TrendingUp size={14} />
                        </div>
                        <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider text-muted-foreground truncate">
                            {t('stats.netProfit', { margin: margin.toLocaleString(locale, { maximumFractionDigits: 1 }) })}
                        </span>
                    </div>
                    <div className={clsx("text-[clamp(0.95rem,1.2vw+0.45rem,1.6rem)] font-black text-primary tabular-nums flex items-center gap-1 truncate", isRtl ? "flex-row-reverse" : "flex-row")}>
                        <span className="text-[10px] sm:text-xs font-bold shrink-0">{ts('currency')}</span>
                        <span className="truncate">{loading ? '...' : profit.toLocaleString(locale)}</span>
                    </div>
                </div>
            </div>

            <div className="bg-card border border-border rounded-xl p-4 sm:p-5 shadow-sm">
                <h3 className={clsx("text-lg font-black uppercase tracking-tighter mb-6 flex items-center gap-2", isRtl ? "text-right" : "text-left")}>
                    <Calendar size={20} className="text-primary" />
                    {t('recentSales')}
                </h3>
                <div className="space-y-4">
                    {loading ? (
                        <div className="flex items-center justify-center p-8 text-muted-foreground font-bold uppercase text-xs tracking-widest">
                            <Loader2 className="animate-spin mr-2" size={16} />
                            {t('loading')}
                        </div>
                    ) : filteredInvoices.length === 0 ? (
                        <div className="flex items-center justify-center p-8 text-muted-foreground font-bold uppercase text-xs tracking-widest">
                            {t('empty')}
                        </div>
                    ) : (
                        filteredInvoices.slice(0, 5).map(inv => (
                            <div key={inv.id} className="cv-row flex items-center justify-between p-4 bg-secondary/10 rounded-xl border border-transparent hover:border-border transition-colors group">
                                <div className={isRtl ? "text-right" : "text-left"}>
                                    <div className="font-bold text-sm tracking-tight group-hover:text-primary transition-colors">{inv.customerName || t('customer')}</div>
                                    <div className="text-[10px] font-mono text-muted-foreground uppercase">{new Date(inv.date).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' })}</div>
                                </div>
                                <div className={clsx("font-black text-green-800 dark:text-green-300 tabular-nums flex items-center gap-1", isRtl ? "flex-row-reverse" : "flex-row")}>
                                    <span className="text-xs">+</span>
                                    <span className="text-xs font-bold">{ts('currency')}</span>
                                    <span>{Number(inv.totalAmount).toLocaleString(locale)}</span>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}
