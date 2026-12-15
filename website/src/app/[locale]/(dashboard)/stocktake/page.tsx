'use client';

import { Modal } from '@/components/ui/Modal';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { useState, useEffect, useCallback, useMemo, useDeferredValue, useRef } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { ClipboardCheck, RefreshCcw, Save, Filter, AlertCircle, CheckCircle2, X } from 'lucide-react';
import { getStocktakeItems, reconcileStock, StockAdjustment } from '@/app/actions/stocktake';
import clsx from 'clsx';
import { SearchInput } from '@/components/ui/SearchInput';
import { sliceVisibleItems } from '@/lib/mobile-erp';

function countHint(locale: string) {
  return locale === 'ar'
    ? 'أدخل الكمية الفعلية لأي صنف لإظهار زر مراجعة الفروق.'
    : 'Change an actual count to review adjustments before saving.';
}

function reviewHint(locale: string) {
  return locale === 'ar' ? 'راجع التغييرات قبل تحديث المخزون.' : 'Review the counts before updating stock.';
}

const PAGE_SIZE = 50;

interface Product {
  id: string;
  name: string;
  stock: number;
  warehouseId: string | null;
  inventoryId: string | null;
  revision: number | null;
  category: string;
  price: number;
  locations: { id: string; name: string; quantity: number }[];
}

export default function StocktakePage() {
  const t = useTranslations('Stocktake');
  const locale = useLocale();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Map of productId -> actualStock
  const [counts, setCounts] = useState<Record<string, number>>({});
  useUnsavedChanges(
    products.some((p) => counts[p.id] !== p.stock),
    locale,
  );
  const submitted = useRef<{ key: string; id: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getStocktakeItems();
      setProducts(data);
      const initialCounts: Record<string, number> = {};
      data.forEach((p) => {
        initialCounts[p.id] = p.stock;
      });
      setCounts(initialCounts);
    } catch {
      setProducts([]);
      setCounts({});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    getStocktakeItems()
      .then((data) => {
        if (cancelled) return;
        setProducts(data);
        const initialCounts: Record<string, number> = {};
        data.forEach((p) => {
          initialCounts[p.id] = p.stock;
        });
        setCounts(initialCounts);
      })
      .catch(() => {
        if (cancelled) return;
        setProducts([]);
        setCounts({});
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCountChange = useCallback((id: string, value: string) => {
    const num = parseInt(value);
    if (!isNaN(num)) {
      setCounts((prev) => ({ ...prev, [id]: num }));
    }
  }, []);

  const handleCountChangeCb = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const id = e.target.dataset.id;
      if (id) {
        handleCountChange(id, e.target.value);
      }
    },
    [handleCountChange],
  );

  const handleFocusSelect = useCallback((e: React.FocusEvent<HTMLInputElement>) => e.target.select(), []);

  const adjustments = useMemo<StockAdjustment[]>(() => {
    const list: StockAdjustment[] = [];
    for (const p of products) {
      const actual = counts[p.id];
      if (actual !== undefined && actual !== p.stock) {
        list.push({
          productId: p.id,
          inventoryId: p.inventoryId,
          revision: p.revision,
          currentStock: p.stock,
          actualStock: actual,
        });
      }
    }
    return list;
  }, [products, counts]);
  const hasAdjustments = adjustments.length > 0;

  const handleSave = useCallback(() => {
    if (!hasAdjustments) return;
    setShowConfirmModal(true);
  }, [hasAdjustments]);

  const handleConfirmSave = useCallback(async () => {
    if (!hasAdjustments || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const warehouseId = products[0]?.warehouseId ?? null;
      const key = JSON.stringify({ warehouseId, adjustments });
      if (submitted.current?.key !== key) submitted.current = { key, id: crypto.randomUUID() };
      const result = await reconcileStock({ requestId: submitted.current.id, warehouseId, adjustments });
      if (!result.success) {
        if (result.error === 'stale_stocktake') {
          setShowConfirmModal(false);
          await loadData();
          setFeedback({
            type: 'error',
            message:
              locale === 'ar'
                ? 'المخزون اتغيّر. راجع الكميات وأعد العد قبل الاعتماد.'
                : 'Stock changed. Review the latest quantities and count again.',
          });
          return;
        }
        throw new Error(result.error);
      }
      submitted.current = null;
      setShowConfirmModal(false);
      setFeedback({ type: 'success', message: t('success') });
      await loadData();
    } catch (error) {
      setShowConfirmModal(false);
      setFeedback({ type: 'error', message: t('error') });
      console.error(error);
    } finally {
      setSaving(false);
    }
  }, [hasAdjustments, adjustments, loadData, locale, products, saving, t]);

  const handleSearchValueChange = useCallback((val: string) => {
    setSearch(val);
    setVisibleCount(PAGE_SIZE);
  }, []);
  const handleCategoryFilterChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    setCategoryFilter(e.target.value);
    setVisibleCount(PAGE_SIZE);
  }, []);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))).filter(Boolean),
    [products],
  );

  const filteredProducts = useMemo(() => {
    const lowerSearch = deferredSearch.toLowerCase();
    return products.filter((p) => {
      const matchesSearch = !lowerSearch || p.name.toLowerCase().includes(lowerSearch);
      const matchesCategory = categoryFilter === 'all' || p.category === categoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [products, deferredSearch, categoryFilter]);

  const visibleSlice = useMemo(
    () => sliceVisibleItems(filteredProducts, visibleCount),
    [filteredProducts, visibleCount],
  );

  function handleSetFeedback() {
    return setFeedback(null);
  }
  function resolveFilteredProducts() {
    if (filteredProducts.length === 0)
      return (
        <tr>
          <td colSpan={5} className="px-4 py-10 text-center text-xs text-muted-foreground">
            {t('table.noResults')}
          </td>
        </tr>
      );
    return visibleSlice.items.map((product) => {
      const actual = counts[product.id] ?? product.stock;
      const diff = actual - product.stock;
      const hasDiff = diff !== 0;

      return (
        <tr
          key={product.id}
          className={clsx(
            'cv-row transition-colors',
            hasDiff ? 'bg-yellow-500/5 hover:bg-yellow-500/10' : 'hover:bg-muted/50',
          )}
        >
          <td className="px-4 py-2.5 font-semibold text-foreground text-xs sm:text-sm">
            <bdi className="block text-balance">{product.name}</bdi>
            {hasDiff && (
              <span
                className={clsx(
                  'inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-500',
                  locale === 'ar' ? 'mr-2' : 'ml-2',
                )}
              >
                {t('table.modified')}
              </span>
            )}
            {product.locations.length > 1 && (
              <div className="text-[11px] text-muted-foreground mt-0.5">
                {product.locations.map((l) => `${l.name}: ${l.quantity.toLocaleString(locale)}`).join(', ')}
              </div>
            )}
          </td>
          <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">
            <span className="px-2 py-0.5 bg-secondary rounded-md text-[11px]">
              {product.category || 'Uncategorized'}
            </span>
          </td>
          <td className="px-4 py-2.5 text-center font-medium text-xs sm:text-sm">
            {product.stock.toLocaleString(locale)}
          </td>
          <td className="px-4 py-2.5 text-center">
            <div className="flex items-center justify-center">
              <input
                type="number"
                inputMode="decimal"
                aria-label={`${t('table.actualCount')} · ${product.name}`}
                value={actual}
                data-id={product.id}
                onChange={handleCountChangeCb}
                className={clsx(
                  'w-24 min-h-[44px] px-2 py-2 text-center font-bold text-base rounded-xl border-2 outline-none focus:ring-2 transition-colors',
                  hasDiff
                    ? 'border-yellow-500 text-yellow-800 bg-background focus:ring-yellow-500/20'
                    : 'border-primary/70 bg-primary/5 text-foreground focus:bg-background focus:ring-primary/20 focus:border-primary',
                )}
                onFocus={handleFocusSelect}
              />
            </div>
          </td>
          <td className="px-4 py-2.5 text-center text-xs sm:text-sm">
            {diff === 0 ? (
              <span className="text-muted-foreground">0</span>
            ) : (
              <span className={clsx('font-bold', diff > 0 ? 'text-green-800' : 'text-red-500')}>
                {diff > 0 ? '+' : ''}
                {diff.toLocaleString(locale)}
              </span>
            )}
          </td>
        </tr>
      );
    });
  }
  function handleSetVisibleCount() {
    return setVisibleCount((c) => c + PAGE_SIZE);
  }
  function handleModalDismiss() {
    return !saving && setShowConfirmModal(false);
  }
  function handleSetShowConfirmModal() {
    return setShowConfirmModal(false);
  }
  return (
    <div className="workspace-content space-y-4" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[clamp(1.125rem,1.2vw+0.45rem,1.5rem)] font-bold tracking-tight text-foreground flex items-center gap-2.5 leading-tight">
            <ClipboardCheck size={20} className="text-primary shrink-0" />
            <span>{t('title')}</span>
          </h2>
          <p className="text-xs text-muted-foreground">{t('subtitle')}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={loadData}
            className="flex min-h-[44px] items-center gap-2 px-3 border border-border text-sm font-semibold hover:bg-secondary rounded-xl"
            title={t('refresh')}
          >
            <RefreshCcw size={17} className={clsx(loading && 'animate-spin')} />
            {t('refresh')}
          </button>
          {hasAdjustments && (
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors font-bold text-xs shadow-xs whitespace-nowrap"
            >
              {saving ? (
                <>
                  <RefreshCcw size={15} className="animate-spin" />
                  {t('saving')}
                </>
              ) : (
                <>
                  <Save size={15} />
                  {t('submit', {
                    count: adjustments.length,
                    plural: adjustments.length !== 1 ? 'other' : 'one',
                  })}
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {!hasAdjustments && !loading && (
        <p className="text-sm font-medium text-muted-foreground">{countHint(locale)}</p>
      )}

      {feedback && (
        <div
          role="alert"
          className={clsx(
            'flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium',
            feedback.type === 'error'
              ? 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
              : 'bg-green-500/10 border-green-500/30 text-green-700 dark:text-green-300',
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={handleSetFeedback}
            aria-label="Close"
            className="p-1 rounded hover:bg-black/10"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2.5 bg-card p-3 rounded-xl border border-border shadow-xs">
        <SearchInput
          variant="desktop"
          value={search}
          onChange={handleSearchValueChange}
          placeholder={t('searchPlaceholder')}
          clearLabel={locale === 'ar' ? 'مسح البحث' : 'Clear search'}
          className="flex-1 bg-background"
        />
        <div className="flex items-center gap-2 shrink-0">
          <Filter size={15} className="text-muted-foreground shrink-0" />
          <select
            aria-label={t('filterAll')}
            value={categoryFilter}
            onChange={handleCategoryFilterChange}
            className="h-9 px-3 bg-background border border-input rounded-lg text-xs font-medium focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
          >
            <option value="all">{t('filterAll')}</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className={clsx('w-full text-sm', locale === 'ar' ? 'text-right' : 'text-left')}>
            <thead className="bg-secondary/30 text-muted-foreground font-semibold border-b border-border text-xs">
              <tr>
                <th className="px-4 py-2.5 whitespace-nowrap">{t('table.product')}</th>
                <th className="px-4 py-2.5 whitespace-nowrap">{t('table.category')}</th>
                <th className="px-4 py-2.5 text-center whitespace-nowrap">{t('table.systemStock')}</th>
                <th className="px-4 py-2.5 text-center w-28 whitespace-nowrap">{t('table.actualCount')}</th>
                <th className="px-4 py-2.5 text-center whitespace-nowrap">{t('table.diff')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-muted-foreground">
                    {t('table.loading')}
                  </td>
                </tr>
              ) : (
                resolveFilteredProducts()
              )}
            </tbody>
          </table>
        </div>
        {visibleSlice.hasMore && (
          <div className="p-4 border-t border-border flex justify-center bg-secondary/10">
            <button
              type="button"
              onClick={handleSetVisibleCount}
              className="px-5 py-2 rounded-xl border border-border bg-background hover:bg-secondary text-xs font-bold"
            >
              {locale === 'ar'
                ? `عرض المزيد (${visibleSlice.remainingCount})`
                : `Load more (${visibleSlice.remainingCount})`}
            </button>
          </div>
        )}
      </div>

      {showConfirmModal && (
        <Modal
          onDismiss={handleModalDismiss}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
        >
          <div className="bg-card w-full max-w-md rounded-2xl border border-border shadow-md p-6 space-y-5 zone-sheet-in">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                <ClipboardCheck size={22} />
              </div>
              <p className="text-sm font-semibold text-foreground leading-relaxed">{reviewHint(locale)}</p>
            </div>
            <ul className="max-h-[35dvh] overflow-y-auto divide-y divide-border">
              {adjustments.map((change) => (
                <li
                  key={change.productId}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <bdi className="wrap-anywhere">{products.find((p) => p.id === change.productId)?.name}</bdi>
                  <strong className="flex flex-wrap gap-3 tabular-nums">
                    <span>{locale === 'ar' ? 'المسجل' : 'On hand'}: {change.currentStock}</span>
                    <span>{locale === 'ar' ? 'الفعلي' : 'Counted'}: {change.actualStock}</span>
                    <span>{locale === 'ar' ? 'الفرق' : 'Change'}: <bdi>{change.actualStock - change.currentStock}</bdi></span>
                  </strong>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={handleSetShowConfirmModal}
                disabled={saving}
                className="px-4 py-2 rounded-xl border border-border hover:bg-secondary text-sm font-bold"
              >
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmSave}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-sm font-bold flex items-center gap-2 disabled:opacity-60"
              >
                {saving && <RefreshCcw size={16} className="animate-spin" />}
                {locale === 'ar' ? 'تأكيد الجرد' : 'Update stock'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
