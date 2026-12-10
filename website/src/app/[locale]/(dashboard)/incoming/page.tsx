'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Truck, Plus, Loader2, X, Check, AlertCircle } from 'lucide-react';
import { getIncomingTransactions, getLocations, createIncomingStock } from '@/app/actions/incoming';
import { getProducts } from '@/app/actions/sales';
import { useTranslations, useLocale } from 'next-intl';
import clsx from 'clsx';
import { Link } from '@/i18n/routing';
import { sliceVisibleItems } from '@/lib/mobile-erp';

const PAGE_SIZE = 40;

interface IncomingItem {
    id: string;
    productName: string;
    quantity: number;
    supplier: string;
    costPrice: number;
    status: 'pending' | 'received' | 'rejected';
    date?: Date;
}

interface Product {
    id: string;
    name: string;
    sku: string;
}

interface Location {
    id: string;
    name: string;
}

function IncomingLocationField({ locations, value, onChange }: {
    locations: Location[];
    value: string;
    onChange: (event: React.ChangeEvent<HTMLSelectElement>) => void;
}) {
    const t = useTranslations('Incoming');
    if (locations.length === 1) {
        return (
            <div className="space-y-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{t('modal.location')}</p>
                <p className="w-full p-2.5 rounded-xl border border-border bg-background font-bold text-sm">{locations[0].name}</p>
                <input type="hidden" name="locationId" value={locations[0].id} />
            </div>
        );
    }

    return (
        <label className="block space-y-1">
            <span className="block text-[10px] font-black uppercase tracking-wider text-muted-foreground">{t('modal.location')}</span>
            <select
                className="w-full p-2.5 rounded-xl border border-border bg-background focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none transition-colors font-bold text-sm"
                required
                name="locationId"
                value={value}
                onChange={onChange}
            >
                <option value="">{t('modal.selectBranch')}</option>
                {locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
        </label>
    );
}

export default function IncomingStockPage() {
    const t = useTranslations('Incoming');
    const ts = useTranslations('Sales');
    const locale = useLocale();
    const isRtl = locale === 'ar';
    
    const [items, setItems] = useState<IncomingItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    // Form State
    const [products, setProducts] = useState<Product[]>([]);
    const [locations, setLocations] = useState<Location[]>([]);
    const [optionsLoaded, setOptionsLoaded] = useState(false);
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
    const [formData, setFormData] = useState({
        productId: '',
        quantity: 1,
        locationId: '',
        notes: ''
    });

    const refreshData = useCallback(async () => {
        setLoading(true);
        try {
            const data = await getIncomingTransactions();
            setItems(Array.isArray(data) ? (data as IncomingItem[]) : []);
        } catch {
            setItems([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        getIncomingTransactions()
            .then((data) => {
                if (!cancelled) setItems(Array.isArray(data) ? (data as IncomingItem[]) : []);
            })
            .catch(() => {
                if (!cancelled) setItems([]);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const visibleSlice = useMemo(
        () => sliceVisibleItems(items, visibleCount),
        [items, visibleCount],
    );

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const locationId = String(new FormData(e.currentTarget).get('locationId') ?? '');
        if (!formData.productId || !locationId || formData.quantity <= 0) return;

        setSubmitting(true);
        setFormError(null);
        try {
            await createIncomingStock({ ...formData, locationId });
            await refreshData();
            setIsModalOpen(false);
            setFormData({ productId: '', quantity: 1, locationId: '', notes: '' });
        } catch (error) {
            console.error("Failed to add purchase:", error);
            setFormError(t('alerts.failed'));
        } finally {
            setSubmitting(false);
        }
    };

    const handleOpenModal = useCallback(() => {
        setFormError(null);
        setIsModalOpen(true);
        if (!optionsLoaded) {
            Promise.all([getProducts(), getLocations()])
                .then(([prods, locs]) => {
                    setProducts(prods);
                    setLocations(locs);
                    setOptionsLoaded(true);
                })
                .catch(() => {
                    setProducts([]);
                    setLocations([]);
                });
        }
    }, [optionsLoaded]);
    const handleCloseModal = useCallback(() => {
        setFormError(null);
        setIsModalOpen(false);
    }, []);
    
    const handleProductIdChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
        setFormData(prev => ({ ...prev, productId: e.target.value }));
    }, []);
    
    const handleQuantityChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setFormData(prev => ({ ...prev, quantity: parseInt(e.target.value) || 0 }));
    }, []);
    
    const handleLocationIdChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
        setFormData(prev => ({ ...prev, locationId: e.target.value }));
    }, []);
    
    const handleNotesChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setFormData(prev => ({ ...prev, notes: e.target.value }));
    }, []);

    return (
        <div className="space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className={clsx("text-[clamp(1.125rem,1.2vw+0.45rem,1.5rem)] font-black tracking-tight uppercase leading-tight", isRtl ? "text-right" : "text-left")}>{t('title')}</h2>
                <div className="flex flex-wrap gap-2">
                <Link href="/suppliers" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-bold hover:bg-secondary">
                    <Truck size={15} />
                    {isRtl ? 'استلام من مورد' : 'Receive from a supplier'}
                </Link>
                <button
                    onClick={handleOpenModal}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg transition-colors shadow-xs font-bold text-xs whitespace-nowrap shrink-0"
                >
                    <Plus size={15} />
                    {t('newOrder')}
                </button>
                </div>
            </div>

            <div className="flex flex-wrap gap-3">
                <div className="bg-card px-4 py-3 rounded-xl border border-border shadow-xs group hover:border-primary/50 transition-colors inline-flex items-center gap-3 min-w-[200px]">
                    <div className="p-2 bg-blue-100 text-blue-700 rounded-lg dark:bg-blue-900/30 dark:text-blue-300 shrink-0">
                        <Truck size={18} />
                    </div>
                    <div className={isRtl ? "text-right" : "text-left"}>
                        <div className="text-[10px] font-black text-muted-foreground uppercase tracking-wider">{t('metrics.totalShipments')}</div>
                        <div className="text-lg font-black">{t('metrics.records', { count: items.length.toLocaleString(locale) })}</div>
                    </div>
                </div>
            </div>

            <div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-secondary/30 text-muted-foreground border-b border-border">
                            <tr>
                                <th className={clsx("px-4 py-2.5 font-black text-[10px] uppercase tracking-wider whitespace-nowrap", isRtl ? "text-right" : "text-left")}>{t('table.product')}</th>
                                <th className="px-4 py-2.5 font-black text-[10px] uppercase tracking-wider text-center whitespace-nowrap">{t('table.quantity')}</th>
                                <th className={clsx("px-4 py-2.5 font-black text-[10px] uppercase tracking-wider whitespace-nowrap", isRtl ? "text-right" : "text-left")}>{t('table.supplier')}</th>
                                <th className={clsx("px-4 py-2.5 font-black text-[10px] uppercase tracking-wider whitespace-nowrap", isRtl ? "text-left" : "text-right")}>{t('table.totalCost')}</th>
                                <th className={clsx("px-4 py-2.5 font-black text-[10px] uppercase tracking-wider whitespace-nowrap", isRtl ? "text-right" : "text-left")}>{t('table.date')}</th>
                                <th className={clsx("px-4 py-2.5 font-black text-[10px] uppercase tracking-wider whitespace-nowrap", isRtl ? "text-left" : "text-right")}>{t('table.status')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {loading ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                                        <div className="flex flex-col items-center justify-center gap-2.5">
                                            <Loader2 className="animate-spin text-primary" size={26} />
                                            <span className="font-bold uppercase text-xs tracking-widest">{t('table.loading')}</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : items.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                                        <div className="flex flex-col items-center gap-2">
                                            <Truck size={34} className="mb-1 opacity-20" />
                                            <p className="text-base font-black uppercase tracking-tight">{t('table.empty')}</p>
                                            <p className="text-xs font-medium opacity-60">{t('table.emptyDescription')}</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                visibleSlice.items.map(item => (
                                    <tr key={item.id} className="cv-row hover:bg-muted/50 transition-colors group">
                                        <td className={clsx("px-4 py-2.5 font-bold text-foreground text-xs sm:text-sm", isRtl ? "text-right" : "text-left")}>{item.productName}</td>
                                        <td className="px-4 py-2.5 font-black text-center tabular-nums text-xs sm:text-sm">{item.quantity.toLocaleString(locale)}</td>
                                        <td className={clsx("px-4 py-2.5 text-muted-foreground truncate max-w-[180px] font-medium text-xs", isRtl ? "text-right" : "text-left")}>{item.supplier}</td>
                                        <td className={clsx("px-4 py-2.5 font-black text-primary tabular-nums text-xs sm:text-sm whitespace-nowrap", isRtl ? "text-left" : "text-right")}>{ts('currency')} {item.costPrice.toLocaleString(locale)}</td>
                                        <td className={clsx("px-4 py-2.5 text-muted-foreground font-medium text-xs whitespace-nowrap", isRtl ? "text-right" : "text-left")}>{item.date ? new Date(item.date).toLocaleDateString(locale) : '-'}</td>
                                        <td className={clsx("px-4 py-2.5 whitespace-nowrap", isRtl ? "text-left" : "text-right")}>
                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 border border-green-200 dark:border-green-800">
                                                <Check size={10} />
                                                {t(`table.statuses.${item.status}`)}
                                            </span>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
                {visibleSlice.hasMore && (
                    <div className="p-4 border-t border-border flex justify-center bg-secondary/10">
                        <button
                            type="button"
                            onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
                            className="px-5 py-2 rounded-xl border border-border bg-background hover:bg-secondary text-xs font-bold"
                        >
                            {isRtl ? `عرض المزيد (${visibleSlice.remainingCount})` : `Load more (${visibleSlice.remainingCount})`}
                        </button>
                    </div>
                )}
            </div>

            {/* Modal Overlay */}
            {isModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
                    <div className="bg-card w-full max-w-md rounded-2xl border border-border shadow-md overflow-hidden zone-sheet-in">
                        <div className="p-4 border-b border-border flex items-center justify-between bg-secondary/20">
                            <h3 className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
                                <Truck className="text-primary" size={20} />
                                {t('modal.title')}
                            </h3>
                            <button onClick={handleCloseModal} className="p-1.5 hover:bg-secondary rounded-full transition-colors">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className={clsx("p-4 space-y-3", isRtl ? "text-right" : "text-left")}>
                            {formError && (
                                <div role="alert" className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-2">
                                    <AlertCircle size={15} className="shrink-0" />
                                    <span>{formError}</span>
                                </div>
                            )}
                            <div className="space-y-1">
                                <label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{t('modal.product')}</label>
                                <select
                                    className="w-full p-2.5 rounded-xl border border-border bg-background focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none transition-colors font-bold text-sm"
                                    required
                                    value={formData.productId}
                                    onChange={handleProductIdChange}
                                >
                                    <option value="">{t('modal.chooseItem')}</option>
                                    {products.map(p => (
                                        <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                                    ))}
                                </select>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{t('modal.quantity')}</label>
                                    <input
                                        type="number"
                                        min="1"
                                        className="w-full p-2.5 rounded-xl border border-border bg-background focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none transition-colors font-black text-sm"
                                        required
                                        value={formData.quantity}
                                        onChange={handleQuantityChange}
                                    />
                                </div>
                                <IncomingLocationField
                                    locations={locations}
                                    value={formData.locationId}
                                    onChange={handleLocationIdChange}
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{t('modal.notes')}</label>
                                <textarea
                                    className="w-full p-3 rounded-xl border border-border bg-background focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none transition-colors resize-none h-20 font-medium text-sm"
                                    placeholder={t('modal.notesPlaceholder')}
                                    value={formData.notes}
                                    onChange={handleNotesChange}
                                />
                            </div>

                            <div className="pt-2 flex gap-2.5">
                                <button
                                    type="button"
                                    onClick={handleCloseModal}
                                    className="flex-1 px-4 py-2.5 rounded-xl border border-border hover:bg-secondary font-black text-xs uppercase tracking-wider transition-colors"
                                >
                                    {t('modal.cancel')}
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="flex-1 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground font-black text-xs uppercase tracking-wider hover:bg-primary/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 shadow-xs"
                                >
                                    {submitting ? <Loader2 className="animate-spin" size={16} /> : <Check size={16} />}
                                    {t('modal.add')}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
