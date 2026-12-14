'use client';

import { useState, useEffect, useCallback, useMemo, useDeferredValue } from 'react';
import { Tag, Edit, Percent, Loader2, X, Check, RefreshCw } from 'lucide-react';
import { BulkPriceForm } from '@/components/BulkPriceForm';
import { getUnifiedProducts, updateProduct } from '@/app/actions/inventory';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { sliceVisibleItems } from '@/lib/mobile-erp';
import { useTranslations, useLocale } from 'next-intl';
import clsx from 'clsx';
import { SearchInput } from '@/components/ui/SearchInput';

interface InventoryPricingItem {
    id: string;
    product: {
        id: string;
        name: string;
        sku: string;
        categoryId: string;
        costPrice: number | string;
        baseSellingPrice: number | string;
        unit?: string | null;
    };
}

async function fetchPricingProducts(): Promise<InventoryPricingItem[]> {
    const products = await getUnifiedProducts();
    return products.map(product => ({ id: product.id, product }));
}

export default function PricingPage() {
    const t = useTranslations('Pricing');
    const ts = useTranslations('Sales');
    const locale = useLocale();
    const isRtl = locale === 'ar';

    const cached = mobileCache.peek<InventoryPricingItem[]>('desktop:pricing');
    const [products, setProducts] = useState<InventoryPricingItem[]>(cached ?? []);
    const [loading, setLoading] = useState(!cached);
    const [refreshing, setRefreshing] = useState(false);
    const [search, setSearch] = useState('');
    const deferredSearch = useDeferredValue(search);
    const [visibleCount, setVisibleCount] = useState(50);

    const [editingItem, setEditingItem] = useState<InventoryPricingItem | null>(null);
    const [editCost, setEditCost] = useState('');
    const [editSell, setEditSell] = useState('');

    const [isBulkOpen, setIsBulkOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const loadInventory = useCallback(async (force = false) => {
        if (force) setRefreshing(true);
        try {
            const data = await mobileCache.getOrFetch(
                'desktop:pricing',
                fetchPricingProducts,
                {
                    force,
                    ttlMs: 30_000,
                    tags: [MOBILE_CACHE_TAGS.INVENTORY, MOBILE_CACHE_TAGS.PRODUCTS],
                },
            );
            setProducts(data);
        } catch {
            if (!mobileCache.peek('desktop:pricing')) setProducts([]);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        mobileCache
            .getOrFetch(
                'desktop:pricing',
                fetchPricingProducts,
                {
                    ttlMs: 30_000,
                    tags: [MOBILE_CACHE_TAGS.INVENTORY, MOBILE_CACHE_TAGS.PRODUCTS],
                },
            )
            .then((data) => {
                if (active) setProducts(data);
            })
            .catch(() => {
                if (active && !mobileCache.peek('desktop:pricing')) setProducts([]);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, []);

    const filteredProducts = useMemo(() => {
        const q = deferredSearch.trim().toLowerCase();
        if (!q) return products;
        return products.filter(
            (item) =>
                item.product.name.toLowerCase().includes(q) ||
                item.product.sku.toLowerCase().includes(q),
        );
    }, [products, deferredSearch]);

    const { items: visibleProducts, remainingCount: remainingProducts } = useMemo(
        () => sliceVisibleItems(filteredProducts, visibleCount),
        [filteredProducts, visibleCount],
    );

    const handleSearchInput = useCallback((val: string) => {
        setSearch(val);
        setVisibleCount(50);
    }, []);

    const openEdit = useCallback((item: InventoryPricingItem) => {
        setEditingItem(item);
        setEditCost(String(Number(item.product.costPrice) || 0));
        setEditSell(String(Number(item.product.baseSellingPrice) || 0));
        setFeedback(null);
    }, []);

    const handleSaveEdit = useCallback(async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingItem) return;
        const costPrice = Number(editCost);
        const baseSellingPrice = Number(editSell);
        if (!Number.isFinite(costPrice) || costPrice < 0 || !Number.isFinite(baseSellingPrice) || baseSellingPrice < 0) {
            setFeedback({ type: 'error', message: isRtl ? 'يرجى إدخال أسعار صالحة.' : 'Please enter valid non-negative prices.' });
            return;
        }
        setSaving(true);
        setFeedback(null);
        try {
            const res = await updateProduct(editingItem.product.id, {
                name: editingItem.product.name,
                sku: editingItem.product.sku,
                categoryId: editingItem.product.categoryId,
                costPrice,
                baseSellingPrice,
                unit: editingItem.product.unit || 'piece',
            });
            if (res.success) {
                mobileCache.invalidateTags([
                    MOBILE_CACHE_TAGS.INVENTORY,
                    MOBILE_CACHE_TAGS.PRODUCTS,
                    MOBILE_CACHE_TAGS.SALES,
                ]);
                setEditingItem(null);
                setFeedback({ type: 'success', message: isRtl ? 'تم تحديث السعر بنجاح.' : 'Price updated successfully.' });
                await loadInventory(true);
            } else {
                setFeedback({ type: 'error', message: res.error || (isRtl ? 'تعذر تحديث السعر.' : 'Failed to update price.') });
            }
        } catch {
            setFeedback({ type: 'error', message: isRtl ? 'تعذر تحديث السعر.' : 'Failed to update price.' });
        } finally {
            setSaving(false);
        }
    }, [editingItem, editCost, editSell, isRtl, loadInventory]);

    const handleBulkApply = (count: number, percent: number) => {
        mobileCache.invalidateTags([MOBILE_CACHE_TAGS.INVENTORY, MOBILE_CACHE_TAGS.PRODUCTS, MOBILE_CACHE_TAGS.SALES]);
        setIsBulkOpen(false);
        setFeedback({
            type: 'success',
            message: isRtl ? `تم تحديث أسعار ${count} صنف بنسبة ${percent}%.` : `Updated prices for ${count} products by ${percent}%.`,
        });
        void loadInventory(true);
    };

    const avgMargin = useMemo(() => {
        if (products.length === 0) return 0;
        const total = products.reduce((acc, item) => {
            const cost = Number(item.product.costPrice) || 0;
            const sell = Number(item.product.baseSellingPrice) || 0;
            return acc + (sell > 0 ? ((sell - cost) / sell) * 100 : 0);
        }, 0);
        return total / products.length;
    }, [products]);

    return (
        <div className="space-y-4 max-w-7xl mx-auto" dir={isRtl ? 'rtl' : 'ltr'}>
            {/* Header */}
            <div className="flex flex-col @3xl:flex-row items-start @3xl:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Tag size={18} />
                    </div>
                    <div className={clsx('min-w-0', isRtl ? 'text-right' : 'text-left')}>
                        <h1 className="text-[clamp(1.125rem,1.2vw+0.45rem,1.5rem)] font-extrabold tracking-tight text-foreground leading-tight">
                            {t('title')}
                        </h1>
                        <p className="text-xs text-muted-foreground truncate">{t('subtitle')}</p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full @3xl:w-auto">
                    <SearchInput
                        variant="desktop"
                        value={search}
                        onChange={handleSearchInput}
                        placeholder={isRtl ? 'بحث بالاسم أو الكود...' : 'Search name or SKU...'}
                        clearLabel={isRtl ? 'مسح البحث' : 'Clear search'}
                        className="flex-1 sm:flex-initial sm:w-52"
                    />

                    <button
                        type="button"
                        onClick={() => void loadInventory(true)}
                        disabled={refreshing}
                        aria-label={isRtl ? 'تحديث القائمة' : 'Refresh pricing'}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors shrink-0 disabled:opacity-50"
                    >
                        <RefreshCw size={15} className={refreshing ? 'animate-spin text-primary' : ''} />
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setFeedback(null);
                            setIsBulkOpen(true);
                        }}
                        disabled={products.length === 0}
                        className="h-9 inline-flex items-center gap-1.5 px-3.5 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50 transition-colors font-bold text-xs shadow-xs whitespace-nowrap shrink-0"
                    >
                        <Percent size={15} />
                        <span>{t('bulkUpdate')}</span>
                    </button>
                </div>
            </div>

            {/* Summary Strip */}
            <PricingSummaryStrip
                uniqueCount={products.length}
                avgMargin={avgMargin}
                filteredCount={filteredProducts.length}
                isRtl={isRtl}
                locale={locale}
            />

            {feedback && (
                <div
                    className={clsx(
                        'flex items-center justify-between px-4 py-3 rounded-xl border text-sm font-medium',
                        feedback.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800/60 dark:text-emerald-300'
                            : 'bg-red-50 border-red-200 text-red-700 dark:bg-red-950/40 dark:border-red-800/60 dark:text-red-300',
                    )}
                >
                    <span>{feedback.message}</span>
                    <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss" className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10">
                        <X size={16} />
                    </button>
                </div>
            )}

            {/* Pricing Table */}
            <PricingTable
                loading={loading}
                filteredCount={filteredProducts.length}
                visibleProducts={visibleProducts}
                remainingProducts={remainingProducts}
                isRtl={isRtl}
                locale={locale}
                currency={ts('currency')}
                t={t}
                onOpenEdit={openEdit}
                onLoadMore={() => setVisibleCount((c) => c + 50)}
            />

            {editingItem && (
                <EditPriceModal
                    editingItem={editingItem}
                    editCost={editCost}
                    editSell={editSell}
                    saving={saving}
                    isRtl={isRtl}
                    currency={ts('currency')}
                    t={t}
                    onChangeCost={setEditCost}
                    onChangeSell={setEditSell}
                    onClose={() => setEditingItem(null)}
                    onSubmit={handleSaveEdit}
                />
            )}

            {isBulkOpen && (
                <div className="fixed inset-0 bg-black/55 z-50 flex items-center justify-center p-4 zone-fade-in">
                    <div role="dialog" aria-modal="true" aria-label={t('bulkUpdate')}
                        className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-2xl bg-card border border-border p-5 shadow-lg space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-lg font-bold">{t('bulkUpdate')}</h3>
                            <button type="button" onClick={() => setIsBulkOpen(false)} aria-label={isRtl ? 'إغلاق' : 'Close'}>
                                <X size={18} />
                            </button>
                        </div>
                        <BulkPriceForm isAr={isRtl} onApplied={handleBulkApply} onCancel={() => setIsBulkOpen(false)} />
                    </div>
                </div>
            )}
        </div>
    );
}

function EditPriceModal({
    editingItem,
    editCost,
    editSell,
    saving,
    isRtl,
    currency,
    t,
    onChangeCost,
    onChangeSell,
    onClose,
    onSubmit,
}: {
    editingItem: InventoryPricingItem;
    editCost: string;
    editSell: string;
    saving: boolean;
    isRtl: boolean;
    currency: string;
    t: ReturnType<typeof useTranslations>;
    onChangeCost: (val: string) => void;
    onChangeSell: (val: string) => void;
    onClose: () => void;
    onSubmit: (e: React.FormEvent) => void;
}) {
    return (
        <div className="fixed inset-0 bg-black/55 z-50 flex items-center justify-center p-4 zone-fade-in">
            <form onSubmit={onSubmit} className="w-full max-w-md rounded-2xl bg-card border border-border p-5 shadow-lg space-y-4">
                <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <h3 className="text-base font-bold text-foreground truncate">{editingItem.product.name}</h3>
                        <p className="text-xs font-mono text-muted-foreground">{editingItem.product.sku}</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                    >
                        <X size={17} />
                    </button>
                </div>
                <div className="space-y-3">
                    <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-1">
                            {t('table.cost', { currency })}
                        </label>
                        <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={editCost}
                            onChange={(e) => onChangeCost(e.target.value)}
                            className="w-full h-9 px-3 rounded-lg border border-border bg-background text-sm font-semibold text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 m3-num"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-1">
                            {t('table.selling', { currency })}
                        </label>
                        <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={editSell}
                            onChange={(e) => onChangeSell(e.target.value)}
                            className="w-full h-9 px-3 rounded-lg border border-border bg-background text-sm font-semibold text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 m3-num"
                        />
                    </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                    <button
                        type="button"
                        onClick={onClose}
                        className="h-9 px-3.5 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                        {isRtl ? 'إلغاء' : 'Cancel'}
                    </button>
                    <button
                        type="submit"
                        disabled={saving}
                        className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 disabled:opacity-50 transition-colors"
                    >
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                        <span>{isRtl ? 'حفظ' : 'Save'}</span>
                    </button>
                </div>
            </form>
        </div>
    );
}

function getMarginToneClass(margin: number): string {
    if (margin >= 20) return 'text-emerald-800 dark:text-emerald-400';
    if (margin > 0) return 'text-amber-800 dark:text-amber-400';
    return 'text-red-700 dark:text-red-400';
}

function PricingSummaryStrip({
    uniqueCount,
    avgMargin,
    filteredCount,
    isRtl,
    locale,
}: {
    uniqueCount: number;
    avgMargin: number;
    filteredCount: number;
    isRtl: boolean;
    locale: string;
}) {
    return (
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-xl border border-border bg-card p-2.5 sm:px-4 sm:py-3 min-w-0">
                <p className="text-[10.5px] sm:text-[11px] font-medium text-muted-foreground truncate">
                    {isRtl ? 'إجمالي المنتجات المسعّرة' : 'Priced Products'}
                </p>
                <p className="text-[clamp(1rem,1.2vw+0.45rem,1.4rem)] font-extrabold text-foreground mt-0.5 m3-num truncate">
                    {uniqueCount.toLocaleString(locale)}
                </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-2.5 sm:px-4 sm:py-3 min-w-0">
                <p className="text-[10.5px] sm:text-[11px] font-medium text-muted-foreground truncate">
                    {isRtl ? 'متوسط هامش الربح' : 'Average Margin'}
                </p>
                <p className="text-[clamp(1rem,1.2vw+0.45rem,1.4rem)] font-extrabold text-emerald-800 dark:text-emerald-400 mt-0.5 m3-num truncate">
                    {avgMargin.toLocaleString(locale, { maximumFractionDigits: 1 })}%
                </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-2.5 sm:px-4 sm:py-3 min-w-0">
                <p className="text-[10.5px] sm:text-[11px] font-medium text-muted-foreground truncate">
                    {isRtl ? 'النتائج المعروضة' : 'Showing'}
                </p>
                <p className="text-[clamp(1rem,1.2vw+0.45rem,1.4rem)] font-extrabold text-foreground mt-0.5 m3-num truncate">
                    {filteredCount.toLocaleString(locale)}
                </p>
            </div>
        </div>
    );
}

function PricingTable({
    loading,
    filteredCount,
    visibleProducts,
    remainingProducts,
    isRtl,
    locale,
    currency,
    t,
    onOpenEdit,
    onLoadMore,
}: {
    loading: boolean;
    filteredCount: number;
    visibleProducts: InventoryPricingItem[];
    remainingProducts: number;
    isRtl: boolean;
    locale: string;
    currency: string;
    t: ReturnType<typeof useTranslations>;
    onOpenEdit: (item: InventoryPricingItem) => void;
    onLoadMore: () => void;
}) {
    const startAlign = isRtl ? 'text-right' : 'text-left';
    const numAlign = isRtl ? 'text-left' : 'text-right';

    return (
        <div className="rounded-xl border border-border bg-card shadow-xs overflow-x-auto">
            <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-muted-foreground border-b border-border">
                    <tr>
                        <th className={clsx('px-4 py-2.5 font-semibold text-xs whitespace-nowrap', startAlign)}>{t('table.product')}</th>
                        <th className={clsx('px-4 py-2.5 font-semibold text-xs whitespace-nowrap', numAlign)}>{t('table.cost', { currency })}</th>
                        <th className={clsx('px-4 py-2.5 font-semibold text-xs whitespace-nowrap', numAlign)}>{t('table.selling', { currency })}</th>
                        <th className={clsx('px-4 py-2.5 font-semibold text-xs whitespace-nowrap', numAlign)}>{t('table.margin')}</th>
                        <th className={clsx('px-4 py-2.5 font-semibold text-xs whitespace-nowrap', startAlign)}>{t('table.actions')}</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-border">
                    {loading ? (
                        <tr>
                            <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                                <div className="flex flex-col items-center justify-center gap-2.5">
                                    <Loader2 className="animate-spin text-primary" size={26} />
                                    <span className="font-medium text-xs">{t('table.loading')}</span>
                                </div>
                            </td>
                        </tr>
                    ) : filteredCount === 0 ? (
                        <tr>
                            <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                                <div className="flex flex-col items-center gap-2">
                                    <Tag size={32} className="mb-1 opacity-25" />
                                    <p className="text-sm font-bold text-foreground">{t('table.noResults')}</p>
                                </div>
                            </td>
                        </tr>
                    ) : (
                        <>
                            {visibleProducts.map((item) => {
                                const cost = Number(item.product.costPrice) || 0;
                                const sell = Number(item.product.baseSellingPrice) || 0;
                                const margin = sell > 0 ? ((sell - cost) / sell) * 100 : 0;
                                return (
                                    <tr key={item.product.id} className="hover:bg-secondary/35 transition-colors cv-row">
                                        <td className={clsx('px-4 py-2.5 font-semibold text-foreground', startAlign)}>
                                            <div className="flex flex-col">
                                                <span className="text-xs sm:text-sm">{item.product.name}</span>
                                                <span className="text-[11px] font-mono text-muted-foreground">{item.product.sku}</span>
                                            </div>
                                        </td>
                                        <td className={clsx('px-4 py-2.5 text-muted-foreground m3-num text-xs sm:text-sm whitespace-nowrap', numAlign)}>
                                            {cost.toLocaleString(locale)}
                                        </td>
                                        <td className={clsx('px-4 py-2.5 font-bold text-foreground m3-num text-xs sm:text-sm whitespace-nowrap', numAlign)}>
                                            {sell.toLocaleString(locale)}
                                        </td>
                                        <td className={clsx('px-4 py-2.5 font-bold m3-num text-xs sm:text-sm whitespace-nowrap', numAlign)}>
                                            <span className={getMarginToneClass(margin)}>
                                                {margin.toLocaleString(locale, { maximumFractionDigits: 1 })}%
                                            </span>
                                        </td>
                                        <td className={clsx('px-4 py-2.5 whitespace-nowrap', startAlign)}>
                                            <button
                                                type="button"
                                                onClick={() => onOpenEdit(item)}
                                                aria-label={`Edit price for ${item.product.name}`}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                                            >
                                                <Edit size={13} />
                                                <span>{isRtl ? 'تعديل' : 'Edit'}</span>
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                            {remainingProducts > 0 && (
                                <tr>
                                    <td colSpan={5} className="p-3 text-center">
                                        <button
                                            type="button"
                                            onClick={onLoadMore}
                                            className="px-5 py-2 rounded-xl bg-secondary hover:bg-secondary/80 text-xs font-bold text-foreground transition-colors"
                                        >
                                            {isRtl ? `عرض المزيد (${remainingProducts} متبقي)` : `Load more (${remainingProducts} remaining)`}
                                        </button>
                                    </td>
                                </tr>
                            )}
                        </>
                    )}
                </tbody>
            </table>
        </div>
    );
}
