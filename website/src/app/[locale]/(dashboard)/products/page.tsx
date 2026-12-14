'use client';

import React, { useState, useEffect, useMemo, useCallback, useDeferredValue } from 'react';
import { Package, Plus, RefreshCcw, Loader2, X, Check, Edit, Trash2, AlertCircle, FolderPlus, Settings, ArrowUpDown, ArrowUp, ArrowDown, ChevronLeft, ChevronRight, ChevronDown, MapPin } from 'lucide-react';
import { getUnifiedProducts, getCategories, createProduct, updateProduct, createCategory, deleteCategory, deleteProduct } from '@/app/actions/inventory';
import clsx from 'clsx';
import { DEFAULT_LOW_STOCK_THRESHOLD, isLowStock, MAX_LOW_STOCK_THRESHOLD } from '@/lib/stock-alerts';
import { ArchivedProducts } from '@/components/ArchivedProducts';
import { useTranslations, useLocale } from 'next-intl';
import { SearchInput } from '@/components/ui/SearchInput';

type SortField = 'name' | 'sku' | 'category' | 'stock' | 'cost' | 'sell' | 'margin' | 'percent';
type SortOrder = 'asc' | 'desc';

interface LocationBreakdown {
    locationId: string;
    locationName: string;
    locationType: string;
    quantity: number;
}

interface Product {
    id: string;
    name: string;
    sku: string;
    categoryId: string;
    categoryName: string;
    costPrice: number;
    baseSellingPrice: number;
    unit: string;
    totalStock: number;
    lowStockThreshold: number;
    percentOfTotal: number;
    locationBreakdown: LocationBreakdown[];
}

interface Category {
    id: string;
    name: string;
    _count?: { products: number };
}

const ITEMS_PER_PAGE = 15;

function archiveError(reason: string | undefined, isAr: boolean) {
    if (reason === 'product_has_stock') {
        return isAr ? 'صفّر رصيد الصنف قبل أرشفته.' : 'The product must have zero stock before archiving.';
    }
    return isAr ? 'تعذر أرشفة الصنف.' : 'Could not archive this product.';
}

export default function ProductsPage() {
    const t = useTranslations('Products');
    const ts = useTranslations('Sales');
    const locale = useLocale();
    const isRtl = locale === 'ar';

    const [products, setProducts] = useState<Product[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearch = useDeferredValue(searchQuery);
    const [lowOnly, setLowOnly] = useState(false);
    const [categoryFilter, setCategoryFilter] = useState<string>('all');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [expandedRow, setExpandedRow] = useState<string | null>(null);
    const [productDeleteError, setProductDeleteError] = useState<string | null>(null);

    // Sorting state
    const [sortField, setSortField] = useState<SortField>('name');
    const [sortOrder, setSortOrder] = useState<SortOrder>('asc');

    // Pagination state
    const [currentPage, setCurrentPage] = useState(1);

    // Category modal state
    const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
    const [newCategoryName, setNewCategoryName] = useState('');
    const [categoryError, setCategoryError] = useState<string | null>(null);
    const [categorySubmitting, setCategorySubmitting] = useState(false);
    const [pendingDelete, setPendingDelete] = useState<{ type: 'product' | 'category'; id: string; label: string } | null>(null);

    const [formData, setFormData] = useState({
        name: '',
        sku: '',
        categoryId: '',
        costPrice: 0,
        baseSellingPrice: 0,
        unit: 'piece',
        lowStockThreshold: String(DEFAULT_LOW_STOCK_THRESHOLD), initialQuantity: 0
    });

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const [prods, cats] = await Promise.all([getUnifiedProducts(), getCategories()]);
            setProducts(prods);
            setCategories(cats);
        } catch {
            setProducts([]);
            setCategories([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        Promise.all([getUnifiedProducts(), getCategories()])
            .then(([prods, cats]) => {
                if (cancelled) return;
                setProducts(prods);
                setCategories(cats);
            })
            .catch(() => {
                if (cancelled) return;
                setProducts([]);
                setCategories([]);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const openAddModal = useCallback(() => {
        setIsEditMode(false);
        setEditingId(null);
        setFormData({ name: '', sku: '', categoryId: '', costPrice: 0, baseSellingPrice: 0, unit: 'piece', lowStockThreshold: String(DEFAULT_LOW_STOCK_THRESHOLD), initialQuantity: 0 });
        setError(null);
        setIsModalOpen(true);
    }, []);

    const openEditModal = useCallback((product: Product) => {
        setIsEditMode(true);
        setEditingId(product.id);
        setFormData({
            name: product.name,
            sku: product.sku,
            categoryId: product.categoryId,
            costPrice: product.costPrice,
            baseSellingPrice: product.baseSellingPrice,
            unit: product.unit,
            lowStockThreshold: String(product.lowStockThreshold),
            initialQuantity: product.totalStock
        });
        setError(null);
        setIsModalOpen(true);
    }, []);

    const handleSubmit = useCallback(async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.name || !formData.sku || !formData.categoryId) return;
        setSubmitting(true);
        setError(null);
        try {
            let result;
            const lowStockThreshold = Number(formData.lowStockThreshold);
            if (isEditMode && editingId) {
                const { name, sku, categoryId, costPrice, baseSellingPrice, unit } = formData;
                result = await updateProduct(editingId, { name, sku, categoryId, costPrice, baseSellingPrice, unit, lowStockThreshold });
            } else {
                result = await createProduct({ ...formData, lowStockThreshold });
            }
            if (!result.success) {
                setError(result.error || t('errors.operationFailed'));
                return;
            }
            await fetchData();
            setIsModalOpen(false);
        } catch {
            setError(t('errors.connectionError'));
        } finally {
            setSubmitting(false);
        }
    }, [formData, isEditMode, editingId, fetchData, t]);

    const handleAddCategory = useCallback(async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newCategoryName.trim()) return;
        setCategorySubmitting(true);
        setCategoryError(null);
        try {
            const result = await createCategory(newCategoryName.trim());
            if (!result.success) {
                setCategoryError(result.error || t('errors.categoryCreateFailed'));
                return;
            }
            setNewCategoryName('');
            await fetchData();
        } catch {
            setCategoryError(t('errors.connectionError'));
        } finally {
            setCategorySubmitting(false);
        }
    }, [newCategoryName, fetchData, t]);

    const handleDeleteCategory = useCallback((id: string) => {
        const cat = categories.find((c) => c.id === id);
        setPendingDelete({ type: 'category', id, label: cat?.name || '' });
    }, [categories]);

    const handleDeleteProduct = useCallback((id: string) => {
        const prod = products.find((p) => p.id === id);
        setPendingDelete({ type: 'product', id, label: prod?.name || '' });
    }, [products]);

    const handleConfirmDelete = useCallback(async () => {
        if (!pendingDelete) return;
        const target = pendingDelete;
        setPendingDelete(null);

        if (target.type === 'category') {
            setCategorySubmitting(true);
            setCategoryError(null);
            try {
                const result = await deleteCategory(target.id);
                if (!result.success) {
                    setCategoryError(result.error || t('errors.categoryDeleteFailed'));
                    return;
                }
                await fetchData();
            } catch {
                setCategoryError(t('errors.connectionError'));
            } finally {
                setCategorySubmitting(false);
            }
            return;
        }

        setLoading(true);
        setProductDeleteError(null);
        try {
            const result = await deleteProduct(target.id);
            if (!result.success) {
                setProductDeleteError(archiveError(result.error, isRtl));
            } else {
                await fetchData();
            }
        } catch {
            setProductDeleteError(t('errors.connectionError'));
        } finally {
            setLoading(false);
        }
    }, [pendingDelete, fetchData, isRtl, t]);

    const handleSort = useCallback((field: SortField) => {
        if (sortField === field) {
            setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
        } else {
            setSortField(field);
            setSortOrder('asc');
        }
        setCurrentPage(1);
    }, [sortField]);

    const handleCloseModal = useCallback(() => setIsModalOpen(false), []);
    const handleCloseCategoryModal = useCallback(() => setIsCategoryModalOpen(false), []);
    const handleOpenCategoryModal = useCallback(() => setIsCategoryModalOpen(true), []);
    const handleCategoryFilterChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
        setCategoryFilter(e.target.value);
        setCurrentPage(1);
    }, []);
    const handleFormNameChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setFormData(prev => ({ ...prev, name: e.target.value })), []);
    const handleFormSkuChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setFormData(prev => ({ ...prev, sku: e.target.value })), []);
    const handleFormCategoryChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => setFormData(prev => ({ ...prev, categoryId: e.target.value })), []);
    const handleFormCostChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setFormData(prev => ({ ...prev, costPrice: Number(e.target.value) })), []);
    const handleFormPriceChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setFormData(prev => ({ ...prev, baseSellingPrice: Number(e.target.value) })), []);
    const handleFormUnitChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => setFormData(prev => ({ ...prev, unit: e.target.value })), []);
    const handleFormQtyChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setFormData(prev => ({ ...prev, initialQuantity: Number(e.target.value) })), []);
    const handleNewCategoryNameChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setNewCategoryName(e.target.value), []);

    const handleToggleExpandRow = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const id = e.currentTarget.dataset.id;
        if (id) {
            setExpandedRow(prev => prev === id ? null : id);
        }
    }, []);

    const handleEditProductClick = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const id = e.currentTarget.dataset.id;
        if (id) {
            const product = products.find(p => p.id === id);
            if (product) openEditModal(product);
        }
    }, [products, openEditModal]);

    const handleDeleteProductClick = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const id = e.currentTarget.dataset.id;
        if (id) {
            void handleDeleteProduct(id);
        }
    }, [handleDeleteProduct]);

    const handlePageChange = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const pageStr = e.currentTarget.dataset.page;
        if (pageStr) {
            setCurrentPage(parseInt(pageStr, 10));
        }
    }, []);

    const handlePrevPage = useCallback(() => setCurrentPage(prev => Math.max(1, prev - 1)), []);
    const handleNextPage = useCallback(() => setCurrentPage(prev => prev + 1), []);

    const handleSortClick = useCallback((e: React.MouseEvent<HTMLTableCellElement>) => {
        const field = e.currentTarget.dataset.field as SortField;
        if (field) handleSort(field);
    }, [handleSort]);

    const handleDeleteCategoryClick = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const id = e.currentTarget.dataset.id;
        if (id) void handleDeleteCategory(id);
    }, [handleDeleteCategory]);

    const getSortIcon = (field: SortField) => {
        if (sortField !== field) return <ArrowUpDown size={14} className="opacity-30" />;
        return sortOrder === 'asc' ? <ArrowUp size={14} className="text-primary" /> : <ArrowDown size={14} className="text-primary" />;
    };

    const lowProducts = useMemo(() => products.filter(isLowStock), [products]);
    const productList = lowOnly ? lowProducts : products;
    const filteredAndSortedItems = useMemo(() => {
        const q = deferredSearch.trim().toLowerCase();
        const result = productList.filter(p => {
            const matchesSearch = !q || p.name.toLowerCase().includes(q) ||
                p.sku.toLowerCase().includes(q);
            const matchesCategory = categoryFilter === 'all' || p.categoryId === categoryFilter;
            return matchesSearch && matchesCategory;
        });
        result.sort((a, b) => compareProducts(a, b, sortField, sortOrder));
        return result;
    }, [productList, deferredSearch, categoryFilter, sortField, sortOrder]);

    // Pagination
    const totalPages = Math.ceil(filteredAndSortedItems.length / ITEMS_PER_PAGE);
    const paginatedItems = filteredAndSortedItems.slice(
        (currentPage - 1) * ITEMS_PER_PAGE,
        currentPage * ITEMS_PER_PAGE
    );

    const renderSortableHeader = (field: SortField, children: React.ReactNode, className = "") => (
        <th
            className={clsx("px-4 py-3 cursor-pointer hover:bg-secondary/50 transition-colors select-none text-xs", className)}
            data-field={field}
            onClick={handleSortClick}
        >
            <div className={clsx("flex items-center gap-1", isRtl ? "justify-end" : "justify-start")}>
                {children}
                {getSortIcon(field)}
            </div>
        </th>
    );

    return (
        <div className="space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
            <div className="flex flex-wrap items-start sm:items-center justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-[clamp(1.125rem,1.2vw+0.45rem,1.5rem)] font-bold tracking-tight text-foreground flex items-center gap-2.5">
                        <Package className="text-primary shrink-0" size={20} />
                        {t('title')}
                    </h2>
                    <p className="text-xs sm:text-sm text-muted-foreground">{t('subtitle')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button onClick={fetchData} disabled={loading} className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-secondary hover:bg-secondary/80 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap" aria-label={isRtl ? 'تحديث' : 'Refresh'}>
                        <RefreshCcw size={14} className={loading ? "animate-spin" : ""} />
                    </button>
                    <button onClick={handleOpenCategoryModal} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-secondary hover:bg-secondary/80 rounded-lg transition-colors whitespace-nowrap">
                        <Settings size={14} />
                        {t('categories')}
                    </button>
                    <button onClick={openAddModal} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg transition-colors shadow-sm whitespace-nowrap">
                        <Plus size={14} />
                        {t('newProduct')}
                    </button>
                </div>
            </div>

            <ArchivedProducts onRestore={fetchData} />
            {productDeleteError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm flex items-center gap-2">
                    <AlertCircle size={18} className="shrink-0" />
                    {productDeleteError}
                </div>
            )}

            {/* Filters Bar */}
            <div className="flex flex-wrap items-center gap-2.5 bg-card p-3 rounded-xl border border-border shadow-sm">
                <button type="button" aria-pressed={lowOnly}
                    onClick={() => { setLowOnly(!lowOnly); setCurrentPage(1); }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-300 aria-pressed:bg-amber-100 aria-pressed:text-amber-900">
                    <AlertCircle size={15} />{isRtl ? 'نقص المخزون' : 'Low stock'} ({lowProducts.length}) {lowOnly && <X size={14} />}
                </button>
                {/* Category Filter */}
                    <select
                        aria-label={t('table.category')}
                        value={categoryFilter}
                        onChange={handleCategoryFilterChange}
                        className="px-3 py-1.5 bg-background border border-input rounded-lg text-xs sm:text-sm"
                    >
                        <option value="all">{t('allCategories')}</option>
                        {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>

                    {/* Search */}
                    <SearchInput
                        variant="desktop"
                        value={searchQuery}
                        onChange={(val) => {
                            setSearchQuery(val);
                            setCurrentPage(1);
                        }}
                        placeholder={t('searchPlaceholder')}
                        clearLabel={isRtl ? 'مسح البحث' : 'Clear search'}
                        className="flex-1 min-w-[180px] bg-background"
                    />

                    {/* Results count */}
                    <div className="text-xs text-muted-foreground whitespace-nowrap">
                        {t('productsCount', { count: filteredAndSortedItems.length.toLocaleString(locale) })}
                    </div>
            </div>

            {/* Unified Table */}
            <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-start">
                        <thead className="bg-secondary/30 text-muted-foreground font-semibold border-b border-border">
                            <tr>
                                <th className="px-4 py-3 w-8"></th>
                                {renderSortableHeader('name', t('table.product'))}
                                {renderSortableHeader('sku', t('table.sku'))}
                                {renderSortableHeader('category', t('table.category'))}
                                <th className="px-4 py-3 text-xs">{t('table.unit')}</th>
                                {renderSortableHeader('cost', t('table.cost'), "text-end")}
                                {renderSortableHeader('sell', t('table.sell'), "text-end")}
                                {renderSortableHeader('margin', t('table.margin'), "text-end")}
                                {renderSortableHeader('stock', t('table.stock'), "text-end")}
                                {renderSortableHeader('percent', t('table.percentTotal'), "text-end")}
                                <th className="px-4 py-3 text-xs text-end">{t('table.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {loading ? (
                                <tr><td colSpan={11} className="px-6 py-12 text-center text-muted-foreground"><Loader2 className="animate-spin mx-auto" /></td></tr>
                            ) : paginatedItems.length === 0 ? (
                                <tr><td colSpan={11} className="px-6 py-12 text-center text-muted-foreground">{t('noProducts')}</td></tr>
                            ) : (
                                paginatedItems.map((p) => {
                                    const margin = p.baseSellingPrice > 0 ? ((p.baseSellingPrice - p.costPrice) / p.baseSellingPrice * 100).toFixed(1) : '0';
                                    const isExpanded = expandedRow === p.id;
                                    return (
                                        <React.Fragment key={p.id}>
                                            <tr className="hover:bg-muted/50 transition-colors group cv-row">
                                                <td className="px-4 py-3">
                                                    {p.locationBreakdown.length > 0 && (
                                                        <button
                                                            data-id={p.id}
                                                            onClick={handleToggleExpandRow}
                                                            className="p-1 rounded hover:bg-secondary transition-colors"
                                                        >
                                                            <ChevronDown size={14} className={clsx("transition-transform", isExpanded && "rotate-180")} />
                                                        </button>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 font-semibold">{p.name}</td>
                                                <td className="px-4 py-3 font-mono text-xs">{p.sku}</td>
                                                <td className="px-4 py-3"><span className="px-2 py-1 bg-secondary rounded text-[10px] font-bold">{p.categoryName}</span></td>
                                                <td className="px-4 py-3 text-xs capitalize text-muted-foreground">{t(`units.${p.unit}` as any)}</td>
                                                <td className="px-4 py-3 font-mono text-xs text-end">{ts('currency')} {p.costPrice.toLocaleString(locale)}</td>
                                                <td className="px-4 py-3 font-mono text-xs font-bold text-end">{ts('currency')} {p.baseSellingPrice.toLocaleString(locale)}</td>
                                                <td className="px-4 py-3 text-end">
                                                    <span className={clsx(
                                                        "px-2 py-0.5 rounded text-[10px] font-bold",
                                                        Number(margin) >= 20 ? "bg-green-100 text-green-700" : Number(margin) >= 10 ? "bg-yellow-100 text-yellow-700" : "bg-red-100 text-red-700"
                                                    )}>
                                                        {Number(margin).toLocaleString(locale)}%
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-end">
                                                    <span className={clsx("font-bold", isLowStock(p) ? "text-red-500" : "")}>{p.totalStock.toLocaleString(locale)}</span>
                                                    {isLowStock(p) && <AlertCircle size={12} className="inline mx-1 text-red-500" />}
                                                    <span className="block text-[11px] text-muted-foreground">{isRtl ? 'حد التنبيه' : 'Alert at'} {p.lowStockThreshold}</span>
                                                </td>
                                                <td className="px-4 py-3 text-end">
                                                    <div className={clsx("flex items-center gap-2", isRtl ? "justify-start" : "justify-end")}>
                                                        <div className="w-16 h-1.5 bg-secondary rounded-full overflow-hidden">
                                                            <div
                                                                className="h-full bg-primary rounded-full"
                                                                style={{ width: `${Math.min(p.percentOfTotal, 100)}%` } as React.CSSProperties}
                                                            />
                                                        </div>
                                                        <span className="text-xs font-mono w-12">{p.percentOfTotal.toLocaleString(locale)}%</span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 text-end">
                                                    <div className={clsx("flex items-center gap-1", isRtl ? "justify-start" : "justify-end")}>
                                                        <button data-id={p.id} onClick={handleEditProductClick} className="p-2 hover:bg-secondary rounded-lg text-muted-foreground hover:text-foreground" aria-label="Edit product"><Edit size={14} /></button>
                                                        <button data-id={p.id} onClick={handleDeleteProductClick} className="p-2 hover:bg-red-50 rounded-lg text-red-400 hover:text-red-600 transition-colors" aria-label={isRtl ? "أرشفة الصنف" : "Archive product"}><Trash2 size={14} /></button>
                                                    </div>
                                                </td>
                                            </tr>
                                            {/* Expanded Location Breakdown */}
                                            {isExpanded && (
                                                <tr className="bg-secondary/10">
                                                    <td colSpan={11} className="px-4 py-3">
                                                        <div className={clsx("space-y-1", isRtl ? "mr-8" : "ml-8")}>
                                                            <div className="text-[10px] font-bold uppercase text-muted-foreground mb-2">{t('stockByLocation')}</div>
                                                            {p.locationBreakdown.map((loc: LocationBreakdown) => (
                                                                <div key={loc.locationId} className="flex items-center gap-3 text-sm py-1.5 px-3 rounded-lg hover:bg-secondary/30">
                                                                    <MapPin size={14} className={loc.locationType === 'WAREHOUSE' ? 'text-blue-500' : 'text-orange-500'} />
                                                                    <span className="font-medium flex-1">{loc.locationName}</span>
                                                                    <span className={clsx(
                                                                        "px-2 py-0.5 rounded text-[10px] font-bold",
                                                                        loc.locationType === 'WAREHOUSE' ? 'bg-blue-100 text-blue-700' : 'bg-orange-100 text-orange-700'
                                                                    )}>
                                                                        {loc.locationType}
                                                                    </span>
                                                                    <span className="font-bold font-mono w-16 text-end">{loc.quantity.toLocaleString(locale)}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <ProductsPagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalItems={filteredAndSortedItems.length}
                        locale={locale}
                        isRtl={isRtl}
                        t={t}
                        onPrevPage={handlePrevPage}
                        onNextPage={handleNextPage}
                        onPageChange={handlePageChange}
                    />
                )}
            </div>

            {isModalOpen && (
                <ProductFormModal
                    isEditMode={isEditMode}
                    formData={formData}
                    categories={categories}
                    submitting={submitting}
                    error={error}
                    t={t}
                    onClose={handleCloseModal}
                    onSubmit={handleSubmit}
                    onNameChange={handleFormNameChange}
                    onSkuChange={handleFormSkuChange}
                    onCategoryChange={handleFormCategoryChange}
                    onUnitChange={handleFormUnitChange}
                    onCostChange={handleFormCostChange}
                    onPriceChange={handleFormPriceChange}
                    onThresholdChange={event => setFormData(prev => ({ ...prev, lowStockThreshold: event.target.value }))}
                    onQtyChange={handleFormQtyChange}
                />
            )}

            {isCategoryModalOpen && (
                <CategoryManagementModal
                    categories={categories}
                    newCategoryName={newCategoryName}
                    categoryError={categoryError}
                    categorySubmitting={categorySubmitting}
                    locale={locale}
                    t={t}
                    onClose={handleCloseCategoryModal}
                    onAddCategory={handleAddCategory}
                    onNewCategoryNameChange={handleNewCategoryNameChange}
                    onDeleteCategoryClick={handleDeleteCategoryClick}
                />
            )}

            {pendingDelete && (
                <ConfirmDeleteProductModal
                    pendingDelete={pendingDelete}
                    isRtl={isRtl}
                    t={t}
                    onClose={() => setPendingDelete(null)}
                    onConfirm={() => void handleConfirmDelete()}
                />
            )}
        </div>
    );
}

function getVisiblePageNumber(index: number, currentPage: number, totalPages: number): number {
    if (totalPages <= 5 || currentPage <= 3) return index + 1;
    if (currentPage >= totalPages - 2) return totalPages - 4 + index;
    return currentPage - 2 + index;
}

function ProductsPagination({
    currentPage,
    totalPages,
    totalItems,
    locale,
    isRtl,
    t,
    onPrevPage,
    onNextPage,
    onPageChange,
}: {
    currentPage: number;
    totalPages: number;
    totalItems: number;
    locale: string;
    isRtl: boolean;
    t: ReturnType<typeof useTranslations>;
    onPrevPage: () => void;
    onNextPage: () => void;
    onPageChange: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
    const pageCount = Math.min(5, totalPages);
    return (
        <div className="px-4 py-3 border-t border-border flex flex-col sm:flex-row items-center justify-between bg-secondary/10 gap-3">
            <div className="text-xs sm:text-sm text-muted-foreground text-center sm:text-left">
                {t('paginationInfo', {
                    start: (((currentPage - 1) * ITEMS_PER_PAGE) + 1).toLocaleString(locale),
                    end: (Math.min(currentPage * ITEMS_PER_PAGE, totalItems)).toLocaleString(locale),
                    total: totalItems.toLocaleString(locale)
                })}
            </div>
            <div className="flex items-center gap-2">
                <button
                    onClick={onPrevPage}
                    aria-label={isRtl ? 'الصفحة السابقة' : 'Previous page'}
                    disabled={currentPage === 1}
                    className="p-2 rounded-lg border border-border hover:bg-secondary disabled:opacity-30 disabled:cursor-not-allowed"
                >
                    {isRtl ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                </button>
                <div className="flex gap-1">
                    {Array.from({ length: pageCount }, (_, i) => {
                        const page = getVisiblePageNumber(i, currentPage, totalPages);
                        return (
                            <button
                                key={page}
                                aria-current={page === currentPage ? 'page' : undefined}
                                data-page={page}
                                onClick={onPageChange}
                                className={clsx(
                                    "w-8 h-8 rounded-lg text-xs font-medium",
                                    currentPage === page ? "bg-primary text-primary-foreground" : "hover:bg-secondary"
                                )}
                            >
                                {page.toLocaleString(locale)}
                            </button>
                        );
                    })}
                </div>
                <button
                    onClick={onNextPage}
                    aria-label={isRtl ? 'الصفحة التالية' : 'Next page'}
                    disabled={currentPage >= totalPages}
                    className="p-2 rounded-lg border border-border hover:bg-secondary disabled:opacity-30 disabled:cursor-not-allowed"
                >
                    {isRtl ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                </button>
            </div>
        </div>
    );
}

function getSortValue(p: Product, field: SortField): string | number {
    switch (field) {
        case 'name': return p.name.toLowerCase();
        case 'sku': return p.sku.toLowerCase();
        case 'category': return p.categoryName.toLowerCase();
        case 'stock': return p.totalStock;
        case 'cost': return p.costPrice;
        case 'sell': return p.baseSellingPrice;
        case 'percent': return p.percentOfTotal;
        case 'margin':
            return p.baseSellingPrice > 0 ? (p.baseSellingPrice - p.costPrice) / p.baseSellingPrice : 0;
    }
}

function compareProducts(a: Product, b: Product, field: SortField, order: SortOrder): number {
    const aVal = getSortValue(a, field);
    const bVal = getSortValue(b, field);
    if (aVal < bVal) return order === 'asc' ? -1 : 1;
    if (aVal > bVal) return order === 'asc' ? 1 : -1;
    return 0;
}

function ProductFormModal({
    isEditMode,
    formData,
    categories,
    submitting,
    error,
    t,
    onClose,
    onSubmit,
    onNameChange,
    onSkuChange,
    onCategoryChange,
    onUnitChange,
    onCostChange,
    onPriceChange,
    onThresholdChange,
    onQtyChange,
}: {
    isEditMode: boolean;
    formData: { name: string; sku: string; categoryId: string; costPrice: number; baseSellingPrice: number; unit: string; lowStockThreshold: string; initialQuantity: number };
    categories: Category[];
    submitting: boolean;
    error: string | null;
    t: ReturnType<typeof useTranslations>;
    onClose: () => void;
    onSubmit: (e: React.FormEvent) => void;
    onNameChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onSkuChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onCategoryChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
    onUnitChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
    onCostChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onPriceChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onThresholdChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onQtyChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
    const isAr = useLocale() === 'ar';
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 zone-fade-in">
            <div className="bg-card w-full max-w-lg rounded-2xl border border-border shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between bg-primary/5">
                    <h3 className="text-lg font-bold">{isEditMode ? t('modal.editTitle') : t('modal.addTitle')}</h3>
                    <button onClick={onClose} className="p-1 hover:bg-secondary rounded-full"><X size={18} /></button>
                </div>
                <form onSubmit={onSubmit} className="p-4 space-y-3 overflow-y-auto">
                    {error && <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-center gap-2"><AlertCircle size={15} />{error}</div>}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold uppercase text-muted-foreground">{t('modal.nameLabel')}</label>
                            <input type="text" className="w-full p-2.5 text-sm rounded-xl border border-border bg-background" required value={formData.name} onChange={onNameChange} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold uppercase text-muted-foreground">{t('modal.skuLabel')}</label>
                            <input type="text" className="w-full p-2.5 text-sm rounded-xl border border-border bg-background" required value={formData.sku} onChange={onSkuChange} />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold uppercase text-muted-foreground">{t('modal.categoryLabel')}</label>
                            <select aria-label={t('modal.categoryLabel')} className="w-full p-2.5 text-sm rounded-xl border border-border bg-background" required value={formData.categoryId} onChange={onCategoryChange}>
                                <option value="">{t('modal.selectCategory')}</option>
                                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold uppercase text-muted-foreground">{t('modal.unitLabel')}</label>
                            <select aria-label={t('modal.unitLabel')} className="w-full p-2.5 text-sm rounded-xl border border-border bg-background" value={formData.unit} onChange={onUnitChange}>
                                <option value="piece">{t('units.piece')}</option>
                                <option value="kg">{t('units.kg')}</option>
                                <option value="carton">{t('units.carton')}</option>
                                <option value="liter">{t('units.liter')}</option>
                            </select>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold uppercase text-muted-foreground">{t('modal.costLabel')}</label>
                            <input type="number" step="0.01" className="w-full p-2.5 text-sm rounded-xl border border-border bg-background" required value={formData.costPrice} onChange={onCostChange} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold uppercase text-muted-foreground">{t('modal.sellLabel')}</label>
                            <input type="number" step="0.01" className="w-full p-2.5 text-sm rounded-xl border border-border bg-background" required value={formData.baseSellingPrice} onChange={onPriceChange} />
                        </div>
                    </div>
                    <label className="block space-y-1 text-xs font-bold text-muted-foreground">
                        {isAr ? 'حد تنبيه نقص المخزون (عند هذا العدد أو أقل)' : 'Low stock threshold (at or below)'}
                        <input type="number" min="0" max={MAX_LOW_STOCK_THRESHOLD} step="1" required value={formData.lowStockThreshold}
                            onChange={onThresholdChange} className="block w-full p-2.5 rounded-xl border border-border bg-background text-foreground" />
                    </label>
                    {!isEditMode && (
                        <div className="space-y-1 p-3 bg-primary/5 rounded-xl border border-primary/20">
                            <label className="text-[11px] font-bold uppercase text-primary">{t('modal.openingStock')}</label>
                            <input type="number" className="w-full p-2.5 text-sm rounded-lg border border-border bg-background" required min="0" value={formData.initialQuantity} onChange={onQtyChange} />
                        </div>
                    )}
                    <div className="pt-2 flex gap-2.5">
                        <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 text-xs rounded-xl border border-border hover:bg-secondary font-semibold">{t('modal.cancel')}</button>
                        <button type="submit" disabled={submitting} className="flex-1 px-4 py-2.5 text-xs rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-1.5">
                            {submitting ? <Loader2 className="animate-spin" size={16} /> : (isEditMode ? <Check size={16} /> : <Plus size={16} />)}
                            {isEditMode ? t('modal.update') : t('modal.create')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

function CategoryManagementModal({
    categories,
    newCategoryName,
    categoryError,
    categorySubmitting,
    locale,
    t,
    onClose,
    onAddCategory,
    onNewCategoryNameChange,
    onDeleteCategoryClick,
}: {
    categories: Category[];
    newCategoryName: string;
    categoryError: string | null;
    categorySubmitting: boolean;
    locale: string;
    t: ReturnType<typeof useTranslations>;
    onClose: () => void;
    onAddCategory: (e: React.FormEvent) => void;
    onNewCategoryNameChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onDeleteCategoryClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 zone-fade-in">
            <div className="bg-card w-full max-w-md rounded-2xl border border-border shadow-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between bg-primary/5">
                    <h3 className="text-lg font-bold flex items-center gap-2">
                        <FolderPlus size={18} />
                        {t('manageCategories.title')}
                    </h3>
                    <button onClick={onClose} className="p-1 hover:bg-secondary rounded-full"><X size={18} /></button>
                </div>
                <div className="p-4 space-y-3">
                    {categoryError && (
                        <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-center gap-2"><AlertCircle size={15} />{categoryError}</div>
                    )}
                    <form onSubmit={onAddCategory} className="flex gap-2">
                        <input
                            type="text"
                            placeholder={t('manageCategories.newPlaceholder')}
                            value={newCategoryName}
                            onChange={onNewCategoryNameChange}
                            className="flex-1 p-2.5 text-sm rounded-xl border border-border bg-background min-w-0"
                        />
                        <button
                            type="submit"
                            disabled={categorySubmitting || !newCategoryName.trim()}
                            className="px-3.5 py-2.5 text-xs bg-primary text-primary-foreground rounded-xl font-bold hover:bg-primary/90 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                            {categorySubmitting ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />}
                            {t('manageCategories.add')}
                        </button>
                    </form>
                    <div className="space-y-1.5 max-h-[280px] overflow-y-auto custom-scrollbar">
                        {categories.length === 0 ? (
                            <div className="text-center py-6 text-sm text-muted-foreground">{t('manageCategories.noCategories')}</div>
                        ) : (
                            categories.map(cat => (
                                <div key={cat.id} className="flex items-center justify-between p-2.5 bg-secondary/30 rounded-xl group transition-colors hover:bg-secondary/50 cv-row">
                                    <div className="text-sm">
                                        <span className="font-semibold">{cat.name}</span>
                                        <span className="mx-2 text-xs text-muted-foreground">
                                            ({cat._count?.products?.toLocaleString(locale) || 0} {t('table.product').toLowerCase()})
                                        </span>
                                    </div>
                                    <button
                                        data-id={cat.id}
                                        onClick={onDeleteCategoryClick}
                                        disabled={categorySubmitting}
                                        className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg opacity-75 hover:opacity-100 transition-opacity disabled:opacity-30 disabled:cursor-not-allowed"
                                        title={t('manageCategories.deleteTooltip')}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

function ConfirmDeleteProductModal({
    pendingDelete,
    isRtl,
    t,
    onClose,
    onConfirm,
}: {
    pendingDelete: { type: 'product' | 'category'; id: string; label: string };
    isRtl: boolean;
    t: ReturnType<typeof useTranslations>;
    onClose: () => void;
    onConfirm: () => void;
}) {
    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 zone-fade-in">
            <div className="bg-card w-full max-w-sm rounded-2xl border border-border shadow-lg p-6 space-y-4">
                <h3 className="text-lg font-bold">
                    {pendingDelete.type === 'category'
                        ? isRtl ? 'حذف الفئة' : 'Delete Category'
                        : isRtl ? 'أرشفة الصنف' : 'Archive Product'}
                </h3>
                <p className="text-sm text-muted-foreground">
                    {pendingDelete.type === 'category'
                        ? t('manageCategories.deleteConfirm')
                        : isRtl
                          ? `أرشفة "${pendingDelete.label}" مع الاحتفاظ بحركاته؟`
                          : `Archive "${pendingDelete.label}" and keep its history?`}
                </p>
                <div className="flex justify-end gap-2 pt-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl border border-border text-sm font-semibold hover:bg-secondary"
                    >
                        {isRtl ? 'إلغاء' : 'Cancel'}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold hover:bg-red-700"
                    >
                        {pendingDelete.type === 'product' ? (isRtl ? 'أرشفة' : 'Archive') : (isRtl ? 'حذف' : 'Delete')}
                    </button>
                </div>
            </div>
        </div>
    );
}
