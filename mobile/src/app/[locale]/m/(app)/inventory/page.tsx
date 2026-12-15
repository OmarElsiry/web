'use client';
import { generateSku } from '@/lib/sku';
import { LoadingRows, LoadError } from '@/components/LoadState';
import { localizedText } from '@/lib/localized-text';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';

import { Link } from '@/i18n/routing';
import { BulkPriceForm } from '@/components/BulkPriceForm';
import { DEFAULT_LOW_STOCK_THRESHOLD, isLowStock, validThreshold } from '@/lib/stock-alerts';
import { ArchivedProducts } from '@/components/ArchivedProducts';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import {
  Plus,
  Edit3,
  Trash2,
  Tags,
  ClipboardCheck,
  ArrowLeftRight,
  Download,
  Loader2,
  CheckCircle2,
  FolderPlus,
  FileDown,
  Minus,
  Percent,
  RotateCw,
  ChevronDown,
  ChevronUp,
  MapPin,
  ArrowUpDown,
  Calendar,
  X,
  RotateCcw,
} from 'lucide-react';
import clsx from 'clsx';
import {
  getUnifiedProducts,
  getCategories,
  createProduct,
  updateProduct,
  deleteProduct,
  createCategory,
  deleteCategory,
} from '@/app/actions/inventory';
import { getStocktakeItems, reconcileStock } from '@/app/actions/stocktake';
import { getStockMovements } from '@/app/actions/transactions';
import { getIncomingTransactions, getIncomingWarehouse, createIncomingStock } from '@/app/actions/incoming';
import { formatEgp, formatShortDate, sliceVisibleItems } from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { BottomSheet } from '@/components/mobile/BottomSheet';
import { useMobileSession } from '@/components/mobile/MobileShell';
import { useMobileToast } from '@/components/mobile/ToastProvider';
import { SearchInput } from '@/components/ui/SearchInput';

type InvTab = 'products' | 'pricing' | 'stocktake' | 'movements';
type SortMode = 'name' | 'stock_asc' | 'stock_desc' | 'price_desc' | 'margin_desc';

interface UnifiedProduct {
  id: string;
  name: string;
  sku: string;
  unit: string;
  categoryId: string;
  categoryName: string;
  costPrice: number;
  baseSellingPrice: number;
  retailPrice: number;
  lowestRetailPrice: number;
  wholesalePrice: number;
  lowestWholesalePrice: number;
  totalStock: number;
  lowStockThreshold: number;
  percentOfTotal?: number;
  locationBreakdown: {
    locationId: string;
    locationName: string;
    locationType: string;
    quantity: number;
  }[];
}

interface CategoryItem {
  id: string;
  name: string;
  _count?: { products: number };
}

interface StocktakeItem {
  id: string;
  name: string;
  sku: string;
  category: string;
  price: number;
  stock: number;
  warehouseId: string | null;
  inventoryId: string | null;
  revision: number | null;
}

interface MovementRow {
  id: string;
  type: string;
  date: string | Date;
  notes?: string | null;
  fromLocation?: { name: string } | null;
  toLocation?: { name: string } | null;
  items: { id: string; quantity: number; product?: { name: string; sku: string } | null }[];
}

interface MovementsCachePayload {
  movements: MovementRow[];
  pages: number;
  total: number;
}

interface IncomingRow {
  id: string;
  transactionId: string;
  productName: string;
  quantity: number;
  supplier: string;
  costPrice: number;
  date: string | Date;
}

interface IncomingWarehouse {
  id: string;
  name: string;
}

const arabicUnits: Record<string, string> = {
  piece: 'قطعة',
  kg: 'كجم',
  carton: 'كرتونة',
  liter: 'لتر',
};

function calcMarginPct(cost: number, sell: number): number {
  if (sell <= 0) return 0;
  return ((sell - cost) / sell) * 100;
}

function getStockBadgeClass(product: UnifiedProduct): string {
  if (product.totalStock <= 0) return 'text-red-700 dark:text-red-400';
  if (isLowStock(product)) return 'text-amber-800 dark:text-amber-400';
  return 'text-emerald-700 dark:text-emerald-400';
}

function sortProductsList(list: UnifiedProduct[], sortMode: SortMode): UnifiedProduct[] {
  return [...list].sort((a, b) => {
    if (sortMode === 'stock_asc') return a.totalStock - b.totalStock;
    if (sortMode === 'stock_desc') return b.totalStock - a.totalStock;
    if (sortMode === 'price_desc') return b.baseSellingPrice - a.baseSellingPrice;
    if (sortMode === 'margin_desc') {
      return calcMarginPct(b.costPrice, b.baseSellingPrice) - calcMarginPct(a.costPrice, a.baseSellingPrice);
    }
    return a.name.localeCompare(b.name);
  });
}

function invalidateAllInventory() {
  mobileCache.invalidateTags([
    MOBILE_CACHE_TAGS.PRODUCTS,
    MOBILE_CACHE_TAGS.CATEGORIES,
    MOBILE_CACHE_TAGS.INVENTORY,
    MOBILE_CACHE_TAGS.STOCKTAKE,
    MOBILE_CACHE_TAGS.MOVEMENTS,
    MOBILE_CACHE_TAGS.INCOMING,
    MOBILE_CACHE_TAGS.SALES,
    MOBILE_CACHE_TAGS.DASHBOARD,
    MOBILE_CACHE_TAGS.PROFITS,
  ]);
}

async function fetchProductsBundle(force: boolean): Promise<{ prods: UnifiedProduct[]; cats: CategoryItem[] }> {
  const [prods, cats] = await Promise.all([
    mobileCache.getOrFetch<UnifiedProduct[]>(
      'inv:products',
      async () => (await getUnifiedProducts()) as UnifiedProduct[],
      { ttlMs: 30_000, tags: [MOBILE_CACHE_TAGS.PRODUCTS, MOBILE_CACHE_TAGS.INVENTORY], force },
    ),
    mobileCache.getOrFetch<CategoryItem[]>(
      'inv:categories',
      async () => (await getCategories()) as CategoryItem[],
      { ttlMs: 60_000, tags: [MOBILE_CACHE_TAGS.CATEGORIES], force },
    ),
  ]);
  return { prods, cats };
}

async function fetchStocktakeList(force: boolean): Promise<StocktakeItem[]> {
  return mobileCache.getOrFetch<StocktakeItem[]>(
    'inv:stocktake',
    async () => (await getStocktakeItems()) as StocktakeItem[],
    { ttlMs: 20_000, tags: [MOBILE_CACHE_TAGS.STOCKTAKE, MOBILE_CACHE_TAGS.INVENTORY], force },
  );
}

async function fetchMovementsBundle(params: {
  page: number;
  typeFilter: string;
  startDate: string;
  endDate: string;
  movementsSub: 'ledger' | 'incoming';
  force: boolean;
}) {
  const { page, typeFilter, startDate, endDate, movementsSub, force } = params;
  const movKey = `inv:movements:${page}:${typeFilter}:${startDate}:${endDate}`;
  const [movData, incData, warehouseData] = await Promise.all([
    mobileCache.getOrFetch<MovementsCachePayload>(
      movKey,
      async () => {
        const res = await getStockMovements(page, 25, {
          type: typeFilter,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        });
        return {
          movements: ((res as { movements?: MovementRow[] }).movements || []) as MovementRow[],
          pages: (res as { pagination?: { pages?: number } }).pagination?.pages || 1,
          total: (res as { pagination?: { total?: number } }).pagination?.total || 0,
        };
      },
      { ttlMs: 20_000, tags: [MOBILE_CACHE_TAGS.MOVEMENTS], force },
    ),
    movementsSub === 'incoming' || force
      ? mobileCache.getOrFetch<IncomingRow[]>(
          'inv:incoming',
          async () => (await getIncomingTransactions()) as IncomingRow[],
          { ttlMs: 25_000, tags: [MOBILE_CACHE_TAGS.INCOMING, MOBILE_CACHE_TAGS.MOVEMENTS], force },
        )
      : Promise.resolve(mobileCache.peek<IncomingRow[]>('inv:incoming') ?? null),
    mobileCache.getOrFetch<IncomingWarehouse | null>('inv:incoming-warehouse', getIncomingWarehouse, {
      ttlMs: 60_000,
      tags: [MOBILE_CACHE_TAGS.LOCATIONS],
      force,
    }),
  ]);
  return { movData, incData, warehouseData, movKey };
}

function InventoryProductCard({
  product,
  isExpanded,
  isAr,
  locale,
  onToggleExpand,
  onEdit,
  onDelete,
}: {
  product: UnifiedProduct;
  isExpanded: boolean;
  isAr: boolean;
  locale: string;
  onToggleExpand: (id: string) => void;
  onEdit: (p: UnifiedProduct) => void;
  onDelete: (p: UnifiedProduct) => void;
}) {
  const marginPct = calcMarginPct(product.costPrice, product.baseSellingPrice);

  function handleOnToggleExpand() {
    return onToggleExpand(product.id);
  }
  function handleOnEdit() {
    return onEdit(product);
  }
  function handleOnDelete() {
    return onDelete(product);
  }
  return (
    <div className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={handleOnToggleExpand} className="min-w-0 flex-1 text-start">
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-50 wrap-anywhere">{product.name}</p>
          <p className="text-xs text-muted-foreground dark:text-neutral-400 mt-0.5">
            <span className="m3-mono">{product.sku}</span> · {product.categoryName} ·{' '}
            {isAr ? (arabicUnits[product.unit] ?? product.unit) : product.unit}
          </p>
        </button>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleOnEdit}
            aria-label={`${isAr ? 'تعديل' : 'Edit'} ${product.name}`}
            className="size-[44px] rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-700 dark:text-neutral-200"
          >
            <Edit3 size={15} />
          </button>
          <button
            type="button"
            onClick={handleOnDelete}
            aria-label={`${isAr ? 'أرشفة' : 'Archive'} ${product.name}`}
            className="size-[44px] rounded-xl bg-red-50 dark:bg-red-950/40 flex items-center justify-center text-red-700 dark:text-red-400"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="space-y-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted-foreground">{isAr ? 'التكلفة' : 'Cost'}</dt>
            <dd className="font-semibold tabular-nums">
              <bdi>{formatEgp(product.costPrice, locale)}</bdi>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{isAr ? 'سعر البيع' : 'Sell price'}</dt>
            <dd className="font-semibold tabular-nums">
              <bdi>{formatEgp(product.baseSellingPrice, locale)}</bdi>
            </dd>
          </div>
        </dl>
        <p className="text-sm text-muted-foreground">
          {isAr ? 'هامش الربح' : 'Margin'}{' '}
          <bdi dir="ltr" className="font-semibold text-foreground">
            {marginPct.toFixed(0)}%
          </bdi>
        </p>
        <button
          type="button"
          onClick={handleOnToggleExpand}
          aria-expanded={isExpanded}
          className={clsx(
            'min-h-12 rounded-xl bg-secondary px-3 w-full justify-between font-extrabold m3-num flex items-center gap-1',
            getStockBadgeClass(product),
          )}
        >
          <span>
            {product.totalStock} {isAr ? 'متاح' : 'stock'}
            <span className="ms-2 text-xs font-medium">
              {isAr ? '· حد التنبيه' : '· Alert at'} {product.lowStockThreshold}
            </span>
          </span>
          <span className="flex items-center gap-1 text-sm text-foreground">
            {isAr ? 'التفاصيل' : 'Details'}
            {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </span>
        </button>
      </div>

      {isExpanded && (
        <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-2 text-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="flex items-center gap-1 font-bold">
              <MapPin size={13} />
              {isAr ? 'توزيع المخازن والسيارات' : 'Location Breakdown'}
            </span>
            {product.percentOfTotal !== undefined && (
              <span className="m3-num">
                {product.percentOfTotal}% {isAr ? 'من الإجمالي' : 'of total stock'}
              </span>
            )}
          </div>
          {product.locationBreakdown.length === 0 ? (
            <p className="text-muted-foreground">
              {isAr ? 'لا يوجد رصيد مسجل في المخازن.' : 'No location stock recorded.'}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              {product.locationBreakdown.map((loc) => (
                <div
                  key={loc.locationId}
                  className="px-3 py-2 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] flex items-center justify-between gap-2"
                >
                  <span className="truncate font-medium">{loc.locationName}</span>
                  <span className="font-extrabold m3-num">{loc.quantity}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function InventoryProductsTab({
  productsCount,
  categories,
  selectedCategory,
  sortMode,
  filteredProducts,
  visibleCount,
  loadingProducts,
  expandedProductId,
  isAr,
  locale,
  onOpenNewProduct,
  onOpenCategories,
  onSelectCategory,
  onSortChange,
  onToggleExpand,
  onEdit,
  onDelete,
  onLoadMore,
}: {
  productsCount: number;
  categories: CategoryItem[];
  selectedCategory: string;
  sortMode: SortMode;
  filteredProducts: UnifiedProduct[];
  visibleCount: number;
  loadingProducts: boolean;
  expandedProductId: string | null;
  isAr: boolean;
  locale: string;
  onOpenNewProduct: () => void;
  onOpenCategories: () => void;
  onSelectCategory: (id: string) => void;
  onSortChange: (mode: SortMode) => void;
  onToggleExpand: (id: string) => void;
  onEdit: (p: UnifiedProduct) => void;
  onDelete: (p: UnifiedProduct) => void;
  onLoadMore: () => void;
}) {
  const visible = useMemo(
    () => sliceVisibleItems(filteredProducts, visibleCount),
    [filteredProducts, visibleCount],
  );

  function handleALLChange() {
    return onSelectCategory('ALL');
  }
  function handleOnSortChange(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return onSortChange(e.target.value as SortMode);
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <button
          type="button"
          onClick={onOpenNewProduct}
          className="col-span-2 min-h-[44px] px-4 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus size={16} />
          <span>{isAr ? 'صنف جديد' : 'New Product'}</span>
        </button>
        <button
          type="button"
          onClick={onOpenCategories}
          className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FolderPlus size={15} />
          <span>
            {isAr ? 'الفئات' : 'Categories'} ({categories.length})
          </span>
        </button>
        <a
          href="/api/reports/inventory/pdf"
          download
          className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FileDown size={15} />
          <span>{isAr ? 'تقرير الجرد PDF' : 'Stock PDF'}</span>
        </a>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={handleALLChange}
          className={clsx(
            'min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0',
            selectedCategory === 'ALL'
              ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
              : 'bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300',
          )}
        >
          {isAr ? 'الكل' : 'All'} ({productsCount})
        </button>
        {categories.map((cat) => {
          function handleOnSelectCategory2() {
            return onSelectCategory(cat.id);
          }
          return (
            <button
              key={cat.id}
              type="button"
              onClick={handleOnSelectCategory2}
              className={clsx(
                'min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0',
                selectedCategory === cat.id
                  ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                  : 'bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300',
              )}
            >
              {cat.name}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-muted-foreground">
          {filteredProducts.length} {isAr ? 'صنف معروض' : 'products shown'}
        </span>
        <div className="flex items-center gap-1.5 h-9 px-2.5 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 shrink-0 focus-within:border-[#EA580C] focus-within:ring-2 focus-within:ring-[#EA580C]/20">
          <ArrowUpDown size={13} className="text-muted-foreground shrink-0 pointer-events-none" />
          <select
            value={sortMode}
            onChange={handleOnSortChange}
            aria-label={isAr ? 'ترتيب الأصناف' : 'Sort products'}
            className="bg-transparent text-xs font-bold outline-none cursor-pointer"
          >
            <option value="name">{isAr ? 'ترتيب: الاسم' : 'Sort: Name'}</option>
            <option value="stock_asc">{isAr ? 'ترتيب: أقل مخزون' : 'Sort: Low Stock'}</option>
            <option value="stock_desc">{isAr ? 'ترتيب: أعلى مخزون' : 'Sort: High Stock'}</option>
            <option value="price_desc">{isAr ? 'ترتيب: الأعلى سعراً' : 'Sort: Highest Price'}</option>
            <option value="margin_desc">{isAr ? 'ترتيب: أعلى هامش' : 'Sort: Best Margin'}</option>
          </select>
        </div>
      </div>

      {loadingProducts ? (
        <LoadingRows />
      ) : (
        <div className="space-y-2.5">
          {visible.items.map((p) => (
            <InventoryProductCard
              key={p.id}
              product={p}
              isExpanded={expandedProductId === p.id}
              isAr={isAr}
              locale={locale}
              onToggleExpand={onToggleExpand}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
          {visible.hasMore && (
            <button
              type="button"
              onClick={onLoadMore}
              className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-primary dark:text-[#FB923C]"
            >
              {isAr
                ? `عرض المزيد (${visible.remainingCount} صنف متبقي)`
                : `Load more (${visible.remainingCount} remaining)`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function InventoryPricingTab({
  filteredProducts,
  visibleCount,
  isAr,
  locale,
  onOpenBulk,
  onEdit,
  onLoadMore,
}: {
  filteredProducts: UnifiedProduct[];
  visibleCount: number;
  isAr: boolean;
  locale: string;
  onOpenBulk: () => void;
  onEdit: (p: UnifiedProduct) => void;
  onLoadMore: () => void;
}) {
  const visible = useMemo(
    () => sliceVisibleItems(filteredProducts, visibleCount),
    [filteredProducts, visibleCount],
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-muted-foreground">
          {filteredProducts.length} {isAr ? 'صنف مسعّر' : 'priced items'}
        </p>
        <button
          type="button"
          onClick={onOpenBulk}
          className="min-h-[42px] px-4 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-bold flex items-center gap-1.5"
        >
          <Percent size={15} />
          <span>{isAr ? 'تعديل جماعي %' : 'Bulk % Adjust'}</span>
        </button>
      </div>

      <div className="space-y-2.5">
        {visible.items.map((p) => {
          const marginPct = calcMarginPct(p.costPrice, p.baseSellingPrice);
          function handleOnEdit2() {
            return onEdit(p);
          }
          return (
            <div
              key={p.id}
              className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{p.name}</p>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    <span className="m3-mono">{p.sku}</span> ·{' '}
                    <span className="font-bold text-emerald-700 dark:text-emerald-400 m3-num">
                      {isAr ? 'الهامش:' : 'Margin:'} {marginPct.toFixed(1)}%
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOnEdit2}
                  className="min-h-[40px] px-3 rounded-xl bg-orange-50 dark:bg-orange-500/15 text-primary dark:text-[#FB923C] text-sm font-bold flex items-center gap-1 shrink-0"
                >
                  <Tags size={14} />
                  <span>{isAr ? 'تعديل الأسعار' : 'Edit Prices'}</span>
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 text-sm">
                <div className="p-2 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115]">
                  <p className="text-sm font-medium text-foreground">{isAr ? 'التكلفة' : 'Cost'}</p>
                  <p className="font-bold m3-num mt-0.5">{formatEgp(p.costPrice, locale)}</p>
                </div>
                <div className="p-2 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115]">
                  <p className="text-sm font-medium text-foreground">{isAr ? 'قطاعي' : 'Retail'}</p>
                  <p className="font-bold m3-num mt-0.5">
                    {formatEgp(p.retailPrice || p.baseSellingPrice, locale)}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115]">
                  <p className="text-sm font-medium text-foreground">{isAr ? 'جملة' : 'Wholesale'}</p>
                  <p className="font-bold m3-num mt-0.5">{formatEgp(p.wholesalePrice, locale)}</p>
                </div>
              </div>
            </div>
          );
        })}
        {visible.hasMore && (
          <button
            type="button"
            onClick={onLoadMore}
            className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-primary dark:text-[#FB923C]"
          >
            {isAr
              ? `عرض المزيد (${visible.remainingCount} صنف متبقي)`
              : `Load more (${visible.remainingCount} remaining)`}
          </button>
        )}
      </div>
    </div>
  );
}

function InventoryStocktakeTab({
  filteredStocktake,
  visibleCount,
  countedMap,
  stocktakeReason,
  pendingCount,
  loadingStocktake,
  isAr,
  onReasonChange,
  onReset,
  onCountChange,
  onOpenConfirm,
  onLoadMore,
}: {
  filteredStocktake: StocktakeItem[];
  visibleCount: number;
  countedMap: Record<string, number>;
  stocktakeReason: string;
  pendingCount: number;
  loadingStocktake: boolean;
  isAr: boolean;
  onReasonChange: (v: string) => void;
  onReset: () => void;
  onCountChange: (id: string, val: number) => void;
  onOpenConfirm: () => void;
  onLoadMore: () => void;
}) {
  const visible = useMemo(
    () => sliceVisibleItems(filteredStocktake, visibleCount),
    [filteredStocktake, visibleCount],
  );

  function handleOnReasonChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onReasonChange(e.target.value);
  }
  return (
    <div className="space-y-3 pb-20">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={stocktakeReason}
          onChange={handleOnReasonChange}
          placeholder={isAr ? 'ملاحظة الجرد (مثال: جرد أسبوعي مخزن رئيسي)' : 'Stocktake note (e.g. Weekly count)'}
          className="min-w-0 flex-1 h-11 px-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-sm"
        />
        {pendingCount > 0 && (
          <button
            type="button"
            onClick={onReset}
            aria-label={isAr ? 'إعادة تعيين التعديلات' : 'Reset changes'}
            className="min-h-[44px] px-3 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-neutral-600 dark:text-neutral-300 flex items-center gap-1 shrink-0"
          >
            <RotateCcw size={14} />
            <span>{isAr ? 'إلغاء' : 'Reset'}</span>
          </button>
        )}
      </div>

      {pendingCount === 0 && (
        <p className="text-sm font-medium text-muted-foreground">
          {isAr
            ? 'عدّل الكمية الفعلية لمراجعة الفروق قبل اعتماد الجرد.'
            : 'Change a count to review and reconcile the difference.'}
        </p>
      )}

      {loadingStocktake ? (
        <div className="py-10 flex justify-center">
          <Loader2 size={24} className="animate-spin text-primary" />
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.items.map((item) => {
            const actual = countedMap[item.id] ?? item.stock;
            const diff = actual - item.stock;
            function handleOnCountChange() {
              return onCountChange(item.id, Math.max(0, actual - 1));
            }
            function handleOnCountChange2(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
              return onCountChange(item.id, Math.max(0, Number(e.target.value) || 0));
            }
            function handleOnCountChange3() {
              return onCountChange(item.id, actual + 1);
            }
            return (
              <div
                key={item.id}
                className={clsx(
                  'cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border flex items-center justify-between gap-3',
                  diff !== 0 ? 'border-[#EA580C]' : 'border-neutral-200 dark:border-neutral-800',
                )}
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{item.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5 m3-num">
                    {isAr ? 'الدفتري:' : 'System:'} {item.stock}
                    {diff !== 0 && (
                      <span
                        className={clsx(
                          'font-bold',
                          diff > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400',
                        )}
                      >
                        {' · '}
                        {diff > 0 ? `+${diff}` : diff}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleOnCountChange}
                    aria-label={`Decrease count for ${item.name}`}
                    className="size-11 rounded-xl bg-secondary text-foreground flex items-center justify-center"
                  >
                    <Minus size={15} />
                  </button>
                  <input
                    type="number"
                    min={0}
                    aria-label={`Actual count for ${item.name}`}
                    value={actual}
                    onChange={handleOnCountChange2}
                    className="w-16 h-10 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-center text-sm font-bold m3-num"
                  />
                  <button
                    type="button"
                    onClick={handleOnCountChange3}
                    aria-label={`Increase count for ${item.name}`}
                    className="size-11 rounded-xl bg-secondary text-foreground flex items-center justify-center"
                  >
                    <Plus size={15} />
                  </button>
                </div>
              </div>
            );
          })}
          {visible.hasMore && (
            <button
              type="button"
              onClick={onLoadMore}
              className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-primary dark:text-[#FB923C]"
            >
              {isAr
                ? `عرض المزيد (${visible.remainingCount} صنف متبقي)`
                : `Load more (${visible.remainingCount} remaining)`}
            </button>
          )}
        </div>
      )}

      {pendingCount > 0 && (
        <div className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] inset-x-3 z-30 max-w-2xl mx-auto">
          <button
            type="button"
            onClick={onOpenConfirm}
            className="w-full h-12 rounded-2xl bg-brand hover:bg-brand-hover text-white font-bold text-sm shadow-md flex items-center justify-center gap-2"
          >
            <ClipboardCheck size={18} />
            <span>
              {isAr
                ? `مراجعة واعتماد الجرد (${pendingCount} أصناف)`
                : `Review & Reconcile (${pendingCount} items)`}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function MovementsLedgerView({
  showMovDates,
  movStartDate,
  movEndDate,
  movementTypeFilter,
  loadingMovements,
  movements,
  movementsPage,
  movementsTotalPages,
  isAr,
  locale,
  onStartDateChange,
  onEndDateChange,
  onClearDates,
  onTypeChange,
  onPageChange,
}: {
  showMovDates: boolean;
  movStartDate: string;
  movEndDate: string;
  movementTypeFilter: string;
  loadingMovements: boolean;
  movements: MovementRow[];
  movementsPage: number;
  movementsTotalPages: number;
  isAr: boolean;
  locale: string;
  onStartDateChange: (v: string) => void;
  onEndDateChange: (v: string) => void;
  onClearDates: () => void;
  onTypeChange: (t: string) => void;
  onPageChange: (p: number) => void;
}) {
  function handleOnStartDateChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onStartDateChange(e.target.value);
  }
  function handleOnEndDateChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onEndDateChange(e.target.value);
  }
  function handleOnPageChange() {
    return onPageChange(Math.max(1, movementsPage - 1));
  }
  function handleOnPageChange2() {
    return onPageChange(Math.min(movementsTotalPages, movementsPage + 1));
  }
  return (
    <>
      {showMovDates && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={movStartDate}
              onChange={handleOnStartDateChange}
              aria-label={isAr ? 'من تاريخ' : 'From date'}
              className="h-10 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
            />
            <input
              type="date"
              value={movEndDate}
              onChange={handleOnEndDateChange}
              aria-label={isAr ? 'إلى تاريخ' : 'To date'}
              className="h-10 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs"
            />
          </div>
          {(movStartDate || movEndDate) && (
            <button
              type="button"
              onClick={onClearDates}
              className="text-xs font-bold text-red-700 dark:text-red-400 flex items-center gap-1"
            >
              <X size={13} />
              <span>{isAr ? 'مسح التاريخ' : 'Clear dates'}</span>
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-4 gap-2" role="group" aria-label={isAr ? 'نوع الحركة' : 'Movement type'}>
        {['ALL', 'SALE', 'IN', 'OUT', 'REFUND_RESTOCK', 'REFUND_DEFECTIVE'].map((t) => {
          function handleOnTypeChange() {
            return onTypeChange(t);
          }
          return (
            <button
              key={t}
              type="button"
              aria-pressed={movementTypeFilter === t}
              onClick={handleOnTypeChange}
              className={clsx(
                'min-h-[44px] rounded-xl px-2 py-1.5 text-sm font-semibold',
                t.startsWith('REFUND_') && 'col-span-2',
                movementTypeFilter === t
                  ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                  : 'bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300',
              )}
            >
              {movementLabels[t]?.[isAr ? 0 : 1] ?? t}
            </button>
          );
        })}
      </div>

      {loadingMovements ? (
        <div className="py-10 flex justify-center">
          <Loader2 size={24} className="animate-spin text-primary" />
        </div>
      ) : (
        <>
          <div className="space-y-2.5">
            {movements.length === 0 && (
              <p role="status" className="py-6 text-center text-sm">
                {isAr
                  ? 'لا توجد حركات مطابقة. جرّب تغيير النوع أو التاريخ.'
                  : 'No matching movements. Try another type or date range.'}
              </p>
            )}
            {movements.map((m) => (
              <div
                key={m.id}
                className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-primary dark:text-[#FB923C]">{m.type}</span>
                  <span className="text-muted-foreground">{formatShortDate(m.date, locale)}</span>
                </div>
                {(m.fromLocation || m.toLocation) && (
                  <p className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 flex items-center gap-1">
                    <MapPin size={12} />
                    <span>
                      {m.fromLocation?.name || '—'} → {m.toLocation?.name || '—'}
                    </span>
                  </p>
                )}
                <div className="space-y-1">
                  {m.items.map((it) => (
                    <p key={it.id} className="text-xs font-medium">
                      {it.product?.name || '—'} × <strong className="m3-num">{it.quantity}</strong>
                    </p>
                  ))}
                </div>
                {m.notes && <p className="text-[11px] text-muted-foreground">{m.notes}</p>}
              </div>
            ))}
          </div>

          {movementsTotalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={movementsPage <= 1}
                onClick={handleOnPageChange}
                className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold disabled:opacity-40"
              >
                {isAr ? 'السابق' : 'Previous'}
              </button>
              <span className="text-xs font-bold text-muted-foreground m3-num">
                {movementsPage} / {movementsTotalPages}
              </span>
              <button
                type="button"
                disabled={movementsPage >= movementsTotalPages}
                onClick={handleOnPageChange2}
                className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold disabled:opacity-40"
              >
                {isAr ? 'التالي' : 'Next'}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function MovementsIncomingView({
  incoming,
  visibleCount,
  isAr,
  locale,
  onLoadMore,
}: {
  incoming: IncomingRow[];
  visibleCount: number;
  isAr: boolean;
  locale: string;
  onLoadMore: () => void;
}) {
  const visible = useMemo(() => sliceVisibleItems(incoming, visibleCount), [incoming, visibleCount]);

  if (incoming.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground bg-white dark:bg-[#181B21] rounded-2xl border border-neutral-200 dark:border-neutral-800">
        {isAr ? 'لا توجد حركات وارد مسجلة.' : 'No incoming stock transactions yet.'}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {visible.items.map((row) => (
        <div
          key={row.id}
          className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-sm font-bold truncate">{row.productName}</p>
            <p className="text-xs text-muted-foreground truncate mt-0.5">
              {row.supplier} · {formatShortDate(row.date, locale)}
            </p>
          </div>
          <div className="text-end shrink-0">
            <p className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 m3-num">+{row.quantity}</p>
            <p className="text-[11px] text-muted-foreground m3-num">{formatEgp(row.costPrice, locale)}</p>
          </div>
        </div>
      ))}
      {visible.hasMore && (
        <button
          type="button"
          onClick={onLoadMore}
          className="w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-primary dark:text-[#FB923C]"
        >
          {isAr
            ? `عرض المزيد (${visible.remainingCount} حركة متبقية)`
            : `Load more (${visible.remainingCount} remaining)`}
        </button>
      )}
    </div>
  );
}

function ProductNumberField({
  id,
  label,
  value,
  bold,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  bold?: boolean;
  onChange: (val: string) => void;
}) {
  function handleOnChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onChange(e.target.value);
  }
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs font-bold text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        required={id === 'm-prod-threshold'}
        type="number"
        min={0}
        value={value}
        onChange={handleOnChange}
        className={clsx(
          'w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm m3-num',
          bold && 'font-bold',
        )}
      />
    </div>
  );
}

function ProductMetaInputs({
  fields,
  categories,
  isAr,
  onChangeField,
}: {
  fields: { name: string; sku: string; categoryId: string; unit: string };
  categories: CategoryItem[];
  isAr: boolean;
  onChangeField: (key: string, val: string) => void;
}) {
  function handleNameChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onChangeField('name', e.target.value);
  }
  function fillSku() { onChangeField('sku', generateSku()); }
  function handleSkuChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onChangeField('sku', e.target.value);
  }
  function handleUnitChange(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return onChangeField('unit', e.target.value);
  }
  function handleCategoryIdChange(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return onChangeField('categoryId', e.target.value);
  }
  return (
    <>
      <div className="space-y-1">
        <label htmlFor="m-prod-name" className="text-xs font-bold text-muted-foreground">
          {isAr ? 'اسم الصنف' : 'Product Name'} <span aria-hidden="true">*</span>
        </label>
        <input
          id="m-prod-name"
          required
          type="text"
          value={fields.name}
          onChange={handleNameChange}
          className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
        />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label htmlFor="m-prod-sku" className="text-xs font-bold text-muted-foreground">
            SKU <span aria-hidden="true">*</span>
          </label>
          <input
            id="m-prod-sku"
            required
            type="text"
            dir="ltr"
            value={fields.sku}
            onChange={handleSkuChange}
            className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm m3-mono"
          />
          {!fields.sku && (
            <button type="button" className="py-2 text-xs font-bold text-primary" onClick={fillSku}>
              {isAr ? 'توليد كود تلقائي' : 'Generate SKU'}
            </button>
          )}
        </div>
        <div className="space-y-1">
          <label htmlFor="m-prod-unit" className="text-xs font-bold text-muted-foreground">
            {isAr ? 'الوحدة' : 'Unit'}
          </label>
          <select
            id="m-prod-unit"
            value={fields.unit}
            onChange={handleUnitChange}
            className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          >
            <option value="piece">{isAr ? 'قطعة' : 'Piece'}</option>
            <option value="kg">{isAr ? 'كيلوجرام' : 'Kg'}</option>
            <option value="carton">{isAr ? 'كرتونة' : 'Carton'}</option>
            <option value="liter">{isAr ? 'لتر' : 'Liter'}</option>
          </select>
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="m-prod-cat" className="text-xs font-bold text-muted-foreground">
          {isAr ? 'الفئة' : 'Category'} <span aria-hidden="true">*</span>
        </label>
        <select
          id="m-prod-cat"
          required
          value={fields.categoryId}
          onChange={handleCategoryIdChange}
          className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

function ProductFormSheet({
  open,
  editingProduct,
  categories,
  fields,
  saving,
  isAr,
  onClose,
  onChangeField,
  onSave,
}: {
  open: boolean;
  editingProduct: UnifiedProduct | null;
  categories: CategoryItem[];
  fields: {
    name: string;
    sku: string;
    categoryId: string;
    unit: string;
    cost: string;
    sell: string;
    retail: string;
    lowestRetail: string;
    wholesale: string;
    lowestWholesale: string;
    lowStockThreshold: string;
    initialQty: string;
  };
  saving: boolean;
  isAr: boolean;
  onClose: () => void;
  onChangeField: (key: string, val: string) => void;
  onSave: () => void;
}) {
  const addTitle = isAr ? 'إضافة صنف جديد' : 'Add New Product';
  const editTitle = isAr ? 'تعديل الصنف والأسعار' : 'Edit Product & Pricing';
  const saveLabel = editingProduct
    ? localizedText(isAr, 'حفظ التغييرات', 'Save changes')
    : localizedText(isAr, 'حفظ الصنف', 'Save Product');
  const { title, maxHeightClass, spacing, grid } = editingProduct
    ? { title: editTitle, maxHeightClass: 'max-h-[98dvh]', spacing: 'space-y-2', grid: 'grid grid-cols-2 gap-x-2.5 gap-y-1.5' }
    : {
        title: addTitle,
        maxHeightClass: 'max-h-[98dvh]',
        spacing: 'space-y-2',
        grid: 'grid grid-cols-2 gap-x-2.5 gap-y-1.5',
      };

  function handleCostChange(v: string) {
    return onChangeField('cost', v);
  }
  function handleSellChange(v: string) {
    return onChangeField('sell', v);
  }
  function handleRetailChange(v: string) {
    return onChangeField('retail', v);
  }
  function handleLowestRetailChange(v: string) {
    return onChangeField('lowestRetail', v);
  }
  function handleWholesaleChange(v: string) {
    return onChangeField('wholesale', v);
  }
  function handleLowestWholesaleChange(v: string) {
    return onChangeField('lowestWholesale', v);
  }
  function handleLowStockThresholdChange(v: string) {
    return onChangeField('lowStockThreshold', v);
  }
  function handleInitialQtyChange(v: string) {
    return onChangeField('initialQty', v);
  }
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      maxHeightClass={maxHeightClass}
      footer={
        <button
          type="button"
          disabled={saving}
          onClick={onSave}
          className="w-full h-12 rounded-2xl bg-brand hover:bg-brand-hover text-white font-bold text-sm flex items-center justify-center gap-2"
        >
          {saving ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <>
              <CheckCircle2 size={18} />
              <span>{saveLabel}</span>
            </>
          )}
        </button>
      }
    >
      <div className={spacing}>
        <p className="text-sm font-medium text-muted-foreground">
          {isAr ? '* حقل مطلوب · الأسعار بالجنيه المصري' : '* Required · Prices in EGP'}
        </p>
        <ProductMetaInputs fields={fields} categories={categories} isAr={isAr} onChangeField={onChangeField} />
        <div className={grid}>
          <ProductNumberField
            id="m-prod-cost"
            label={isAr ? 'سعر التكلفة' : 'Cost Price'}
            value={fields.cost}
            bold
            onChange={handleCostChange}
          />
          <ProductNumberField
            id="m-prod-sell"
            label={isAr ? 'سعر البيع الافتراضي' : 'Default sale price'}
            value={fields.sell}
            bold
            onChange={handleSellChange}
          />
          <ProductNumberField
            id="m-prod-retail"
            label={isAr ? 'سعر القطاعي' : 'Retail Price'}
            value={fields.retail}
            onChange={handleRetailChange}
          />
          <ProductNumberField
            id="m-prod-lretail"
            label={isAr ? 'الحد الأدنى للتجزئة' : 'Retail minimum'}
            value={fields.lowestRetail}
            onChange={handleLowestRetailChange}
          />
          <ProductNumberField
            id="m-prod-wholesale"
            label={localizedText(isAr, 'سعر الجملة', 'Wholesale price')}
            value={fields.wholesale}
            onChange={handleWholesaleChange}
          />
          <ProductNumberField
            id="m-prod-lwholesale"
            label={isAr ? 'الحد الأدنى للجملة' : 'Wholesale minimum'}
            value={fields.lowestWholesale}
            onChange={handleLowestWholesaleChange}
          />
        </div>
        <ProductNumberField
          id="m-prod-threshold"
          label={isAr ? 'حد تنبيه نقص المخزون (عند هذا العدد أو أقل) *' : 'Low stock threshold (at or below) *'}
          value={fields.lowStockThreshold}
          onChange={handleLowStockThresholdChange}
        />
        {!editingProduct && (
          <ProductNumberField
            id="m-prod-qty"
            label={isAr ? 'رصيد أول المدة' : 'Opening Stock'}
            value={fields.initialQty}
            bold
            onChange={handleInitialQtyChange}
          />
        )}
      </div>
    </BottomSheet>
  );
}

function IncomingStockSheet({
  open,
  products,
  warehouse,
  incProductId,
  incQuantity,
  incNotes,
  savingIncoming,
  isAr,
  onClose,
  onProductChange,
  onQuantityChange,
  onNotesChange,
  onSave,
}: {
  open: boolean;
  products: UnifiedProduct[];
  warehouse: IncomingWarehouse | null;
  incProductId: string;
  incQuantity: string;
  incNotes: string;
  savingIncoming: boolean;
  isAr: boolean;
  onClose: () => void;
  onProductChange: (v: string) => void;
  onQuantityChange: (v: string) => void;
  onNotesChange: (v: string) => void;
  onSave: () => void;
}) {
  function resolveIsAr() {
    if (isAr) return 'تأكيد الإضافة للمخزون';
    return 'Add to Inventory';
  }
  function handleOnProductChange(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return onProductChange(e.target.value);
  }
  function handleOnQuantityChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onQuantityChange(e.target.value);
  }
  function handleOnNotesChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onNotesChange(e.target.value);
  }
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isAr ? 'وارد مباشر للمخزون' : 'Direct stock in'}
      footer={
        <button
          type="button"
          disabled={savingIncoming || !incProductId}
          onClick={onSave}
          className="w-full h-12 rounded-2xl bg-brand hover:bg-brand-hover text-white font-bold text-sm flex items-center justify-center gap-2"
        >
          {savingIncoming ? <Loader2 size={18} className="animate-spin" /> : resolveIsAr()}
        </button>
      }
    >
      <div className="space-y-3.5">
        <ReceiptGuide isAr={isAr} />
        <div className="space-y-1">
          <label htmlFor="inc-prod" className="text-xs font-bold text-muted-foreground">
            {isAr ? 'الصنف' : 'Product'}
          </label>
          <select
            id="inc-prod"
            value={incProductId}
            onChange={handleOnProductChange}
            className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          >
            <option value="">{isAr ? 'اختر الصنف' : 'Select a product'}</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-bold text-muted-foreground">{isAr ? 'المخزن' : 'Warehouse'}</p>
          <p className="flex min-h-11 items-center rounded-xl border border-neutral-200 px-3 text-sm font-semibold dark:border-neutral-700">
            {warehouse?.name ?? (isAr ? 'المخزن الرئيسي' : 'Main Warehouse')}
          </p>
        </div>
        <div className="space-y-1">
          <label htmlFor="inc-qty" className="text-xs font-bold text-muted-foreground">
            {isAr ? 'الكمية الواردة' : 'Quantity'}
          </label>
          <input
            id="inc-qty"
            type="number"
            min={1}
            value={incQuantity}
            onChange={handleOnQuantityChange}
            className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm font-bold m3-num"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="inc-notes" className="text-xs font-bold text-muted-foreground">
            {isAr ? 'ملاحظات' : 'Notes'}
          </label>
          <input
            id="inc-notes"
            type="text"
            value={incNotes}
            onChange={handleOnNotesChange}
            maxLength={500}
            placeholder={isAr ? 'سبب الإضافة أو رقم المرجع' : 'Reason or reference'}
            className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          />
        </div>
      </div>
    </BottomSheet>
  );
}

const INITIAL_PRODUCT_FIELDS = {
  name: '',
  sku: '',
  categoryId: '',
  unit: 'piece',
  cost: '',
  sell: '',
  retail: '',
  lowestRetail: '',
  wholesale: '',
  lowestWholesale: '',
  lowStockThreshold: String(DEFAULT_LOW_STOCK_THRESHOLD),
  initialQty: '0',
};

function mapProductToFormFields(p: UnifiedProduct) {
  return {
    name: p.name,
    sku: p.sku,
    categoryId: p.categoryId,
    unit: p.unit || 'piece',
    cost: String(p.costPrice),
    sell: String(p.baseSellingPrice),
    retail: String(p.retailPrice || 0),
    lowestRetail: String(p.lowestRetailPrice || 0),
    wholesale: String(p.wholesalePrice || 0),
    lowestWholesale: String(p.lowestWholesalePrice || 0),
    lowStockThreshold: String(p.lowStockThreshold),
    initialQty: '0',
  };
}

function buildProductSavePayload(fields: typeof INITIAL_PRODUCT_FIELDS) {
  return {
    name: fields.name.trim(),
    sku: fields.sku.trim(),
    categoryId: fields.categoryId,
    unit: fields.unit,
    lowStockThreshold: Number(fields.lowStockThreshold),
    costPrice: Number(fields.cost) || 0,
    baseSellingPrice: Number(fields.sell) || 0,
    retailPrice: Number(fields.retail) || 0,
    lowestRetailPrice: Number(fields.lowestRetail) || 0,
    wholesalePrice: Number(fields.wholesale) || 0,
    lowestWholesalePrice: Number(fields.lowestWholesale) || 0,
  };
}

function getInventoryTabs(allowed: {
  products: boolean;
  pricing: boolean;
  stocktake: boolean;
  movements: boolean;
}) {
  return [
    { id: 'products' as const, labelAr: 'الأصناف', labelEn: 'Products', allowed: allowed.products },
    { id: 'pricing' as const, labelAr: 'التسعير', labelEn: 'Pricing', allowed: allowed.pricing },
    { id: 'stocktake' as const, labelAr: 'الجرد', labelEn: 'Stocktake', allowed: allowed.stocktake },
    { id: 'movements' as const, labelAr: 'الحركات', labelEn: 'Movements', allowed: allowed.movements },
  ].filter((t) => t.allowed);
}

function filterInventoryProducts(
  products: UnifiedProduct[],
  deferredSearch: string,
  selectedCategory: string,
  sortMode: SortMode,
) {
  const q = deferredSearch.trim().toLowerCase();
  const list = products.filter((p) => {
    if (selectedCategory !== 'ALL' && p.categoryId !== selectedCategory) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.categoryName.toLowerCase().includes(q)
    );
  });
  return sortProductsList(list, sortMode);
}

const movementLabels: Record<string, [string, string]> = {
  ALL: ['الكل', 'All'],
  SALE: ['بيع', 'Sales'],
  IN: ['وارد', 'In'],
  OUT: ['صادر', 'Out'],
  REFUND_RESTOCK: ['مرتجع للمخزون', 'Restocked returns'],
  REFUND_DEFECTIVE: ['مرتجع تالف', 'Damaged returns'],
};

function InventoryMovementsTab({
  movementsSub,
  showMovDates,
  movStartDate,
  movEndDate,
  movementTypeFilter,
  loadingMovements,
  movements,
  movementsPage,
  movementsTotalPages,
  incoming,
  visibleCount,
  refreshing,
  isAr,
  locale,
  onSelectSub,
  onToggleDates,
  onRefresh,
  onOpenIncoming,
  onStartDateChange,
  onEndDateChange,
  onClearDates,
  onTypeChange,
  onPageChange,
  onLoadMoreIncoming,
}: {
  movementsSub: 'ledger' | 'incoming';
  showMovDates: boolean;
  movStartDate: string;
  movEndDate: string;
  movementTypeFilter: string;
  loadingMovements: boolean;
  movements: MovementRow[];
  movementsPage: number;
  movementsTotalPages: number;
  incoming: IncomingRow[];
  visibleCount: number;
  refreshing: boolean;
  isAr: boolean;
  locale: string;
  onSelectSub: (s: 'ledger' | 'incoming') => void;
  onToggleDates: () => void;
  onRefresh: () => void;
  onOpenIncoming: () => void;
  onStartDateChange: (v: string) => void;
  onEndDateChange: (v: string) => void;
  onClearDates: () => void;
  onTypeChange: (t: string) => void;
  onPageChange: (p: number) => void;
  onLoadMoreIncoming: () => void;
}) {
  const dateActive = showMovDates || Boolean(movStartDate) || Boolean(movEndDate);
  return (
    <div className="space-y-3">
      <div
        className="flex border-b border-border"
        role="group"
        aria-label={isAr ? 'عرض الحركات' : 'Movement view'}
      >
        {(['ledger', 'incoming'] as const).map((view) => {
          const Icon = view === 'ledger' ? ArrowLeftRight : Download;
          function handleOnSelectSub() {
            return onSelectSub(view);
          }
          return (
            <button
              key={view}
              type="button"
              onClick={handleOnSelectSub}
              aria-pressed={movementsSub === view}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 border-b-2 border-transparent text-base font-semibold text-muted-foreground aria-pressed:border-primary aria-pressed:text-foreground"
            >
              <Icon size={17} aria-hidden />
              {view === 'ledger'
                ? localizedText(isAr, 'سجل الحركات', 'Ledger')
                : localizedText(isAr, 'الوارد', 'Incoming')}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {movementsSub === 'ledger' && (
          <button
            type="button"
            onClick={onToggleDates}
            aria-expanded={showMovDates}
            aria-label={isAr ? 'تصفية بالتاريخ' : 'Filter by date'}
            className={clsx(
              'flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-sm font-semibold',
              dateActive ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-card',
            )}
          >
            <Calendar size={16} aria-hidden />
            {isAr ? 'التاريخ' : 'Dates'}
          </button>
        )}
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2 text-sm font-semibold"
        >
          <RotateCw size={16} aria-hidden className={refreshing ? 'animate-spin' : ''} />
          {isAr ? 'تحديث' : 'Refresh'}
        </button>
        <button
          type="button"
          aria-label={isAr ? 'وارد مباشر' : 'Direct stock in'}
          onClick={onOpenIncoming}
          className="ms-auto flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-brand px-3 text-sm font-bold text-white"
        >
          <Plus size={17} aria-hidden />
          {isAr ? 'إضافة وارد' : 'Add stock'}
        </button>
      </div>

      {movementsSub === 'incoming' && <ReceiptGuide isAr={isAr} />}
      {movementsSub === 'ledger' ? (
        <MovementsLedgerView
          showMovDates={showMovDates}
          movStartDate={movStartDate}
          movEndDate={movEndDate}
          movementTypeFilter={movementTypeFilter}
          loadingMovements={loadingMovements}
          movements={movements}
          movementsPage={movementsPage}
          movementsTotalPages={movementsTotalPages}
          isAr={isAr}
          locale={locale}
          onStartDateChange={onStartDateChange}
          onEndDateChange={onEndDateChange}
          onClearDates={onClearDates}
          onTypeChange={onTypeChange}
          onPageChange={onPageChange}
        />
      ) : (
        <MovementsIncomingView
          incoming={incoming}
          visibleCount={visibleCount}
          isAr={isAr}
          locale={locale}
          onLoadMore={onLoadMoreIncoming}
        />
      )}
    </div>
  );
}

function ConfirmStocktakeSheet({
  open,
  pendingAdjustments,
  savingStocktake,
  isAr,
  onClose,
  onConfirm,
}: {
  open: boolean;
  pendingAdjustments: {
    productId: string;
    name: string;
    actualStock: number;
    currentStock: number;
    diff: number;
  }[];
  savingStocktake: boolean;
  isAr: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const subtitle = isAr
    ? `${pendingAdjustments.length} أصناف معدلة`
    : `${pendingAdjustments.length} modified items`;
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isAr ? 'مراجعة فروق الجرد قبل الاعتماد' : 'Confirm Stocktake Variances'}
      subtitle={subtitle}
      footer={
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-12 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-xs font-bold"
          >
            {isAr ? 'تراجع' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={savingStocktake}
            onClick={onConfirm}
            className="h-12 rounded-2xl bg-brand text-white text-xs font-bold flex items-center justify-center gap-2"
          >
            {savingStocktake ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <>
                <CheckCircle2 size={16} />
                <span>{isAr ? 'تأكيد التسوية' : 'Confirm & Commit'}</span>
              </>
            )}
          </button>
        </div>
      }
    >
      <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
        {pendingAdjustments.map((adj) => (
          <div key={adj.productId} className="p-3 flex flex-wrap items-center justify-between text-sm gap-2">
            <div className="min-w-0">
              <p className="font-bold truncate">{adj.name}</p>
              <p className="text-muted-foreground m3-num">
                {isAr ? 'المسجل' : 'On hand'}: {adj.currentStock} · {isAr ? 'الفعلي' : 'Counted'}: {adj.actualStock}
              </p>
            </div>
            <span
              className={clsx(
                'font-extrabold m3-num shrink-0',
                adj.diff > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400',
              )}
            >
              {isAr ? 'الفرق' : 'Change'} {' '}{adj.diff > 0 ? `+${adj.diff}` : adj.diff}
            </span>
          </div>
        ))}
      </div>
    </BottomSheet>
  );
}

function ConfirmDeleteProductSheet({
  product,
  isAr,
  onClose,
  onConfirm,
}: {
  product: UnifiedProduct | null;
  isAr: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const promptText = isAr
    ? `أرشفة الصنف "${product?.name}" مع الاحتفاظ بحركاته؟`
    : `Archive "${product?.name}"? Its movement history will be kept.`;
  return (
    <BottomSheet
      open={!!product}
      onClose={onClose}
      title={isAr ? 'تأكيد أرشفة الصنف' : 'Confirm Product Archive'}
      footer={
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-12 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-xs font-bold"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-12 rounded-2xl bg-red-600 text-white text-xs font-bold"
          >
            {isAr ? 'أرشفة' : 'Archive'}
          </button>
        </div>
      }
    >
      <p className="text-sm text-neutral-600 dark:text-neutral-300">{promptText}</p>
    </BottomSheet>
  );
}

function ManageCategoriesSheet({
  open,
  categories,
  newCategoryName,
  savingCategory,
  isAr,
  onClose,
  onNameChange,
  onCreate,
  onDelete,
}: {
  open: boolean;
  categories: CategoryItem[];
  newCategoryName: string;
  savingCategory: boolean;
  isAr: boolean;
  onClose: () => void;
  onNameChange: (v: string) => void;
  onCreate: () => void;
  onDelete: (id: string) => void;
}) {
  function handleOnNameChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onNameChange(e.target.value);
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={isAr ? 'إدارة الفئات' : 'Manage Categories'}>
      <div className="space-y-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={newCategoryName}
            onChange={handleOnNameChange}
            placeholder={isAr ? 'اسم الفئة الجديدة...' : 'New category name...'}
            className="flex-1 h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          />
          <button
            type="button"
            disabled={savingCategory}
            onClick={onCreate}
            className="min-h-[44px] px-4 rounded-xl bg-brand text-white text-xs font-bold"
          >
            {isAr ? 'إضافة' : 'Add'}
          </button>
        </div>
        <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-2xl">
          {categories.map((cat) => {
            function handleOnDelete2() {
              return onDelete(cat.id);
            }
            return (
              <div key={cat.id} className="px-4 py-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold">{cat.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {cat._count?.products ?? 0} {isAr ? 'صنف' : 'products'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOnDelete2}
                  aria-label={`Delete ${cat.name}`}
                  className="min-w-11 min-h-11 px-3 gap-1 rounded-xl border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center justify-center"
                >
                  <Trash2 size={18} /> {isAr ? 'حذف' : 'Delete'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
}

function resolveInitialInvTab(tabParam: string | null): InvTab {
  if (tabParam === 'pricing' || tabParam === 'stocktake' || tabParam === 'movements') return tabParam;
  return 'products';
}

export default function MobileInventoryHubPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const searchParams = useSearchParams();
  const { navModel } = useMobileSession();
  const { showToast } = useMobileToast();

  const [activeTab, setActiveTab] = useState<InvTab>(() => resolveInitialInvTab(searchParams.get('tab')));
  const [movementsSub, setMovementsSub] = useState<'ledger' | 'incoming'>(() =>
    searchParams.get('sub') === 'incoming' ? 'incoming' : 'ledger',
  );

  const [products, setProducts] = useState<UnifiedProduct[]>(
    () => mobileCache.peek<UnifiedProduct[]>('inv:products') ?? [],
  );
  const [categories, setCategories] = useState<CategoryItem[]>(
    () => mobileCache.peek<CategoryItem[]>('inv:categories') ?? [],
  );
  const [stocktakeItems, setStocktakeItems] = useState<StocktakeItem[]>(
    () => mobileCache.peek<StocktakeItem[]>('inv:stocktake') ?? [],
  );
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [movementsPage, setMovementsPage] = useState(1);
  const [movementsTotalPages, setMovementsTotalPages] = useState(1);
  const [incoming, setIncoming] = useState<IncomingRow[]>(
    () => mobileCache.peek<IncomingRow[]>('inv:incoming') ?? [],
  );
  const [warehouse, setWarehouse] = useState<IncomingWarehouse | null>(
    () => mobileCache.peek<IncomingWarehouse>('inv:incoming-warehouse') ?? null,
  );

  const [productsLoaded, setProductsLoaded] = useState(() => Boolean(mobileCache.peek('inv:products')));
  const [stocktakeLoaded, setStocktakeLoaded] = useState(() => Boolean(mobileCache.peek('inv:stocktake')));
  const [loadedMovKey, setLoadedMovKey] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [lowOnly, setLowOnly] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('name');
  const [visibleCount, setVisibleCount] = useState(40);
  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);

  const [movementTypeFilter, setMovementTypeFilter] = useState('ALL');
  const [movStartDate, setMovStartDate] = useState('');
  const [movEndDate, setMovEndDate] = useState('');
  const [showMovDates, setShowMovDates] = useState(false);

  const [productSheetOpen, setProductSheetOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<UnifiedProduct | null>(null);
  const [prodFields, setProdFields] = useState(INITIAL_PRODUCT_FIELDS);
  const [savingProduct, setSavingProduct] = useState(false);
  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<UnifiedProduct | null>(null);

  const [categoriesSheetOpen, setCategoriesSheetOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);

  const [bulkPriceOpen, setBulkPriceOpen] = useState(false);
  const [countedMap, setCountedMap] = useState<Record<string, number>>({});
  const [stocktakeReason, setStocktakeReason] = useState('');
  useUnsavedChanges(Object.keys(countedMap).length > 0 || !!stocktakeReason, locale);
  const [confirmStocktakeOpen, setConfirmStocktakeOpen] = useState(false);
  const [savingStocktake, setSavingStocktake] = useState(false);

  const incomingRequest = useRef<string | null>(null);
  const [incomingSheetOpen, setIncomingSheetOpen] = useState(false);
  const [incProductId, setIncProductId] = useState('');
  const [incQuantity, setIncQuantity] = useState('1');
  const [incNotes, setIncNotes] = useState('');
  const [savingIncoming, setSavingIncoming] = useState(false);

  const movKey = `inv:movements:${movementsPage}:${movementTypeFilter}:${movStartDate}:${movEndDate}`;
  const [failedTab, setFailedTab] = useState<string>();
  const loadingProducts = !productsLoaded && !mobileCache.peek('inv:products');
  const loadingStocktake = !stocktakeLoaded && !mobileCache.peek('inv:stocktake');
  const loadingMovements = loadedMovKey !== movKey && !mobileCache.peek(movKey);

  const reloadProducts = useCallback(async (force = true) => {
    const { prods, cats } = await fetchProductsBundle(force);
    setProducts(prods);
    setCategories(cats);
    setProductsLoaded(true);
  }, []);

  const reloadStocktake = useCallback(async (force = true) => {
    const items = await fetchStocktakeList(force);
    setStocktakeItems(items);
    setStocktakeLoaded(true);
  }, []);

  const reloadMovements = useCallback(
    async (force = true) => {
      const res = await fetchMovementsBundle({
        page: movementsPage,
        typeFilter: movementTypeFilter,
        startDate: movStartDate,
        endDate: movEndDate,
        movementsSub,
        force,
      });
      setMovements(res.movData.movements);
      setMovementsTotalPages(res.movData.pages);
      if (res.incData) setIncoming(res.incData);
      setWarehouse(res.warehouseData);
      setLoadedMovKey(res.movKey);
    },
    [movementsPage, movementTypeFilter, movStartDate, movEndDate, movementsSub],
  );

  const loadProductsActive =
    activeTab === 'products' || activeTab === 'pricing' || (activeTab === 'movements' && products.length === 0);
  useEffect(() => {
    if (!loadProductsActive) return;
    let cancelled = false;
    fetchProductsBundle(false)
      .then(({ prods, cats }) => {
        if (cancelled) return;
        setProducts(prods);
        setCategories(cats);
        setFailedTab(tab => tab === 'products' ? undefined : tab);
      })
      .catch(() => { if (!cancelled) setFailedTab('products'); })
      .finally(() => {
        if (!cancelled) setProductsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [loadProductsActive]);

  useEffect(() => {
    if (activeTab !== 'stocktake') return;
    let cancelled = false;
    fetchStocktakeList(false)
      .then((items) => {
        if (!cancelled) {
          setStocktakeItems(items);
          setFailedTab(tab => tab === 'stocktake' ? undefined : tab);
        }
      })
      .catch(() => { if (!cancelled) setFailedTab('stocktake'); })
      .finally(() => {
        if (!cancelled) setStocktakeLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'movements') return;
    let cancelled = false;
    fetchMovementsBundle({
      page: movementsPage,
      typeFilter: movementTypeFilter,
      startDate: movStartDate,
      endDate: movEndDate,
      movementsSub,
      force: false,
    })
      .then((res) => {
        if (cancelled) return;
        setMovements(res.movData.movements);
        setMovementsTotalPages(res.movData.pages);
        if (res.incData) setIncoming(res.incData);
        setWarehouse(res.warehouseData);
        setLoadedMovKey(res.movKey);
        setFailedTab(tab => tab === 'movements' ? undefined : tab);
      })
      .catch(() => {
        if (!cancelled) { setFailedTab('movements'); setLoadedMovKey(movKey); }
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, movementsPage, movementTypeFilter, movStartDate, movEndDate, movementsSub, movKey]);

  async function handleRefreshCurrent() {
    setRefreshing(true);
    try {
      if (activeTab === 'stocktake') await reloadStocktake(true);
      else if (activeTab === 'movements') await reloadMovements(true);
      else await reloadProducts(true);
      setFailedTab(undefined);
    } catch {
      setFailedTab(activeTab);
    } finally {
      setRefreshing(false);
    }
  };

  const lowProducts = useMemo(() => products.filter(isLowStock), [products]);
  const productList = activeTab === 'products' && lowOnly ? lowProducts : products;
  const filteredProducts = useMemo(
    () => filterInventoryProducts(productList, deferredSearch, selectedCategory, sortMode),
    [productList, deferredSearch, selectedCategory, sortMode],
  );

  const filteredStocktake = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return stocktakeItems;
    return stocktakeItems.filter((i) => i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q));
  }, [stocktakeItems, deferredSearch]);

  const handleSearchChange = useCallback((val: string) => {
    setSearch(val);
    setVisibleCount(40);
  }, []);

  function openNewProductSheet() {
    setEditingProduct(null);
    setProdFields({ ...INITIAL_PRODUCT_FIELDS, categoryId: categories[0]?.id ?? '' });
    setProductSheetOpen(true);
  }

  function openEditProductSheet(p: UnifiedProduct) {
    setEditingProduct(p);
    setProdFields(mapProductToFormFields(p));
    setProductSheetOpen(true);
  }

  const handleSaveProduct = async () => {
    const valid = Boolean(prodFields.name.trim() && prodFields.sku.trim() && prodFields.categoryId);
    if (!valid || savingProduct) {
      showToast(isAr ? 'أكمل اسم الصنف والكود والفئة.' : 'Please fill name, SKU, and category.', 'error');
      return;
    }
    if (!prodFields.lowStockThreshold.trim() || !validThreshold(Number(prodFields.lowStockThreshold))) {
      showToast(
        isAr ? 'أدخل عددًا صحيحًا غير سالب لحد التنبيه.' : 'Enter a non-negative whole number for the threshold.',
        'error',
      );
      return;
    }
    setSavingProduct(true);
    try {
      const payload = buildProductSavePayload(prodFields);
      const res = editingProduct
        ? await updateProduct(editingProduct.id, payload)
        : await createProduct({ ...payload, initialQuantity: Number(prodFields.initialQty) || 0 });

      if (!res.success) {
        showToast(res.error || (isAr ? 'تعذر حفظ الصنف.' : 'Save failed.'), 'error');
        return;
      }

      invalidateAllInventory();
      setProductSheetOpen(false);
      showToast(isAr ? 'تم حفظ بيانات الصنف بنجاح.' : 'Product saved successfully.', 'success');
      await reloadProducts(true);
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProductConfirmed = async () => {
    if (!confirmDeleteProduct) return;
    const res = await deleteProduct(confirmDeleteProduct.id);
    setConfirmDeleteProduct(null);
    if (!res.success) {
      showToast(
        res.error === 'product_has_stock'
          ? localizedText(isAr, 'صفّر رصيد الصنف قبل أرشفته.', 'The product must have zero stock before archiving.')
          : localizedText(isAr, 'تعذر أرشفة الصنف.', 'Could not archive this product.'),
        'error',
      );
      return;
    }
    invalidateAllInventory();
    showToast(isAr ? 'تمت أرشفة الصنف.' : 'Product archived.', 'success');
    await reloadProducts(true);
  };

  const handleCreateCategory = async () => {
    if (!newCategoryName.trim() || savingCategory) return;
    setSavingCategory(true);
    try {
      const res = await createCategory(newCategoryName.trim());
      if (!res.success) {
        showToast(res.error || (isAr ? 'تعذر إضافة الفئة.' : 'Failed to create category.'), 'error');
        return;
      }
      invalidateAllInventory();
      setNewCategoryName('');
      showToast(isAr ? 'تم إضافة الفئة بنجاح.' : 'Category added.', 'success');
      await reloadProducts(true);
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    const res = await deleteCategory(id);
    if (!res.success) {
      showToast(res.error || (isAr ? 'تعذر حذف الفئة.' : 'Cannot delete category.'), 'error');
      return;
    }
    invalidateAllInventory();
    showToast(isAr ? 'تم حذف الفئة.' : 'Category deleted.', 'success');
    await reloadProducts(true);
  };

  function handleApplyBulkPricing(count: number, percent: number) {
    invalidateAllInventory();
    setBulkPriceOpen(false);
    showToast(
      isAr ? `تم تعديل أسعار ${count} صنف بنسبة ${percent}%.` : `Adjusted ${count} products by ${percent}%.`,
      'success',
    );
    void reloadProducts(true);
  }

  const stocktakeRequest = useRef<{ key: string; id: string } | null>(null);
  const defaultReason = isAr ? 'جرد موبايل' : 'Mobile stocktake';
  const pendingStockAdjustments = useMemo(
    () =>
      stocktakeItems
        .filter((item) => countedMap[item.id] !== undefined && countedMap[item.id] !== item.stock)
        .map((item) => ({
          productId: item.id,
          name: item.name,
          actualStock: countedMap[item.id],
          currentStock: item.stock,
          inventoryId: item.inventoryId,
          revision: item.revision,
          diff: countedMap[item.id] - item.stock,
          reason: stocktakeReason.trim() || defaultReason,
        })),
    [stocktakeItems, countedMap, stocktakeReason, defaultReason],
  );

  const handleReconcileStock = async () => {
    if (pendingStockAdjustments.length === 0 || savingStocktake) return;
    setSavingStocktake(true);
    try {
      const warehouseId = stocktakeItems[0]?.warehouseId ?? null;
      const adjustments = pendingStockAdjustments.map(
        ({ productId, actualStock, currentStock, reason, inventoryId, revision }) => ({
          productId,
          actualStock,
          currentStock,
          reason,
          inventoryId,
          revision,
        }),
      );
      const key = JSON.stringify({ warehouseId, adjustments });
      if (stocktakeRequest.current?.key !== key) stocktakeRequest.current = { key, id: crypto.randomUUID() };
      const result = await reconcileStock({ requestId: stocktakeRequest.current.id, warehouseId, adjustments });
      if (!result.success) {
        if (result.error === 'stale_stocktake') {
          setConfirmStocktakeOpen(false);
          setCountedMap({});
          invalidateAllInventory();
          await reloadStocktake(true);
          showToast(
            isAr ? 'المخزون اتغيّر. راجع الكميات وأعد العد.' : 'Stock changed. Review quantities and count again.',
            'error',
          );
          return;
        }
        throw new Error(result.error);
      }
      stocktakeRequest.current = null;
      invalidateAllInventory();
      setConfirmStocktakeOpen(false);
      setCountedMap({});
      setStocktakeReason('');
      showToast(
        isAr
          ? `تم اعتماد جرد ${pendingStockAdjustments.length} أصناف بنجاح.`
          : `Reconciled ${pendingStockAdjustments.length} stock adjustments.`,
        'success',
      );
      await reloadStocktake(true);
    } catch {
      showToast(isAr ? 'تعذر اعتماد الجرد.' : 'Stocktake reconciliation failed.', 'error');
    } finally {
      setSavingStocktake(false);
    }
  };

  const confirmIncomingDiscard = useUnsavedChanges(
    incomingSheetOpen && Boolean(incProductId || incNotes || incQuantity !== '1'),
    locale,
  );
  function openIncomingSheet() {
    setIncProductId('');
    setIncQuantity('1');
    setIncNotes('');
    setIncomingSheetOpen(true);
  }

  const handleSaveIncoming = async () => {
    const qty = Number(incQuantity);
    const valid = Boolean(incProductId && Number.isInteger(qty) && qty > 0);
    if (!valid || savingIncoming) {
      showToast(isAr ? 'اختر الصنف وأدخل كمية صحيحة.' : 'Choose a product and enter a valid quantity.', 'error');
      return;
    }
    setSavingIncoming(true);
    try {
      incomingRequest.current ??= crypto.randomUUID();
      await createIncomingStock({
        requestId: incomingRequest.current,
        productId: incProductId,
        quantity: qty,
        notes: incNotes.trim() || undefined,
      });
      incomingRequest.current = null;
      invalidateAllInventory();
      setIncomingSheetOpen(false);
      showToast(isAr ? 'تم تسجيل الوارد وزيادة المخزون بنجاح.' : 'Incoming stock recorded.', 'success');
      await Promise.all([reloadMovements(true), reloadProducts(true)]);
    } catch {
      showToast(isAr ? 'تعذر تسجيل المخزون الوارد.' : 'Failed to record incoming stock.', 'error');
    } finally {
      setSavingIncoming(false);
    }
  };

  const tabs = getInventoryTabs(navModel.inventoryTabs);

  function triggerRefreshCurrent() {
    return void handleRefreshCurrent();
  }
  function toggleLowStock() {
    setLowOnly(!lowOnly);
    setVisibleCount(40);
  }
  function handleSetCategoriesSheetOpen() {
    return setCategoriesSheetOpen(true);
  }
  function handleInventoryProductsTabSelectCategory(id: string) {
    setSelectedCategory(id);
    setVisibleCount(40);
  }
  function handleInventoryProductsTabSortChange(mode: SortMode) {
    setSortMode(mode);
    setVisibleCount(40);
  }
  function handleSetExpandedProductId(id: string) {
    return setExpandedProductId((prev) => (prev === id ? null : id));
  }
  function handleSetVisibleCount() {
    return setVisibleCount((prev) => prev + 40);
  }
  function handleSetBulkPriceOpen() {
    return setBulkPriceOpen(true);
  }
  function handleSetCountedMap() {
    return setCountedMap({});
  }
  function handleSetCountedMap2(id: string, val: number) {
    return setCountedMap((prev) => ({ ...prev, [id]: val }));
  }
  function handleSetConfirmStocktakeOpen() {
    return setConfirmStocktakeOpen(true);
  }
  function handleInventoryMovementsTabSelectSub(s: 'ledger' | 'incoming') {
    setMovementsSub(s);
    setVisibleCount(40);
  }
  function handleSetShowMovDates() {
    return setShowMovDates((v) => !v);
  }
  function handleInventoryMovementsTabStartDateChange(v: string) {
    setMovStartDate(v);
    setMovementsPage(1);
  }
  function handleInventoryMovementsTabEndDateChange(v: string) {
    setMovEndDate(v);
    setMovementsPage(1);
  }
  function handleInventoryMovementsTabClearDates() {
    setMovStartDate('');
    setMovEndDate('');
    setMovementsPage(1);
  }
  function handleInventoryMovementsTabTypeChange(t: string) {
    setMovementTypeFilter(t);
    setMovementsPage(1);
  }
  function handleSetProductSheetOpen() {
    return setProductSheetOpen(false);
  }
  function handleSetProdFields(k: string, v: string) {
    return setProdFields((prev) => ({ ...prev, [k]: v }));
  }
  function triggerSaveProduct() {
    return void handleSaveProduct();
  }
  function handleSetBulkPriceOpen2() {
    return setBulkPriceOpen(false);
  }
  function handleSetConfirmStocktakeOpen2() {
    return setConfirmStocktakeOpen(false);
  }
  function triggerReconcileStock() {
    return void handleReconcileStock();
  }
  async function handleArchivedProductsRestore() {
    invalidateAllInventory();
    await reloadProducts(true);
  }
  function handleSetConfirmDeleteProduct() {
    return setConfirmDeleteProduct(null);
  }
  function triggerDeleteProductConfirmed() {
    return void handleDeleteProductConfirmed();
  }
  function handleSetCategoriesSheetOpen2() {
    return setCategoriesSheetOpen(false);
  }
  function triggerCreateCategory() {
    return void handleCreateCategory();
  }
  function triggerDeleteCategory(id: string) {
    return void handleDeleteCategory(id);
  }
  function handleIncomingStockSheetClose() {
    if (!savingIncoming && confirmIncomingDiscard()) setIncomingSheetOpen(false);
  }
  function triggerSaveIncoming() {
    return void handleSaveIncoming();
  }
  return (
    <div className="workspace-content space-y-4">
      {failedTab === activeTab && <LoadError retry={handleRefreshCurrent} />}
      <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-neutral-200/75 dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 overflow-x-auto no-scrollbar">
        {tabs.map((tab) => {
          function selectTab() {
            setActiveTab(tab.id);
            setVisibleCount(40);
          }
          return (
            <button
              key={tab.id}
              aria-pressed={activeTab === tab.id}
              type="button"
              onClick={selectTab}
              className={clsx(
                'min-h-[44px] grow rounded-xl px-1.5 text-sm font-semibold whitespace-nowrap transition-colors',
                activeTab === tab.id
                  ? 'bg-white dark:bg-brand text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400',
              )}
            >
              {isAr ? tab.labelAr : tab.labelEn}
            </button>
          );
        })}
      </div>

      {activeTab !== 'movements' && (
        <div className="flex items-center gap-2">
          <SearchInput
            variant="mobile"
            value={search}
            onChange={handleSearchChange}
            placeholder={isAr ? 'الاسم أو الكود أو الفئة' : 'Name, SKU or category'}
            clearLabel={isAr ? 'مسح البحث' : 'Clear search'}
            className="flex-1"
          />
          <button
            type="button"
            onClick={triggerRefreshCurrent}
            disabled={refreshing}
            aria-label={isAr ? 'تحديث' : 'Refresh'}
            className="min-h-[48px] min-w-[48px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-neutral-600 dark:text-neutral-300 shrink-0"
          >
            <RotateCw size={18} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      )}

      {activeTab === 'products' && (
        <button
          type="button"
          aria-pressed={lowOnly}
          onClick={toggleLowStock}
          className="min-h-11 rounded-xl border border-border bg-card px-4 text-xs font-bold text-amber-800 dark:text-amber-300 aria-pressed:bg-amber-100 aria-pressed:text-amber-900"
        >
          {isAr ? 'نقص المخزون' : 'Low stock'} ({lowProducts.length}) {lowOnly && ' ×'}
        </button>
      )}
      {activeTab === 'products' && (
        <InventoryProductsTab
          productsCount={products.length}
          categories={categories}
          selectedCategory={selectedCategory}
          sortMode={sortMode}
          filteredProducts={filteredProducts}
          visibleCount={visibleCount}
          loadingProducts={loadingProducts}
          expandedProductId={expandedProductId}
          isAr={isAr}
          locale={locale}
          onOpenNewProduct={openNewProductSheet}
          onOpenCategories={handleSetCategoriesSheetOpen}
          onSelectCategory={handleInventoryProductsTabSelectCategory}
          onSortChange={handleInventoryProductsTabSortChange}
          onToggleExpand={handleSetExpandedProductId}
          onEdit={openEditProductSheet}
          onDelete={setConfirmDeleteProduct}
          onLoadMore={handleSetVisibleCount}
        />
      )}

      {activeTab === 'pricing' && (
        <InventoryPricingTab
          filteredProducts={filteredProducts}
          visibleCount={visibleCount}
          isAr={isAr}
          locale={locale}
          onOpenBulk={handleSetBulkPriceOpen}
          onEdit={openEditProductSheet}
          onLoadMore={handleSetVisibleCount}
        />
      )}

      {activeTab === 'stocktake' && (
        <InventoryStocktakeTab
          filteredStocktake={filteredStocktake}
          visibleCount={visibleCount}
          countedMap={countedMap}
          stocktakeReason={stocktakeReason}
          pendingCount={pendingStockAdjustments.length}
          loadingStocktake={loadingStocktake}
          isAr={isAr}
          onReasonChange={setStocktakeReason}
          onReset={handleSetCountedMap}
          onCountChange={handleSetCountedMap2}
          onOpenConfirm={handleSetConfirmStocktakeOpen}
          onLoadMore={handleSetVisibleCount}
        />
      )}

      {activeTab === 'movements' && (
        <InventoryMovementsTab
          movementsSub={movementsSub}
          showMovDates={showMovDates}
          movStartDate={movStartDate}
          movEndDate={movEndDate}
          movementTypeFilter={movementTypeFilter}
          loadingMovements={loadingMovements}
          movements={movements}
          movementsPage={movementsPage}
          movementsTotalPages={movementsTotalPages}
          incoming={incoming}
          visibleCount={visibleCount}
          refreshing={refreshing}
          isAr={isAr}
          locale={locale}
          onSelectSub={handleInventoryMovementsTabSelectSub}
          onToggleDates={handleSetShowMovDates}
          onRefresh={triggerRefreshCurrent}
          onOpenIncoming={openIncomingSheet}
          onStartDateChange={handleInventoryMovementsTabStartDateChange}
          onEndDateChange={handleInventoryMovementsTabEndDateChange}
          onClearDates={handleInventoryMovementsTabClearDates}
          onTypeChange={handleInventoryMovementsTabTypeChange}
          onPageChange={setMovementsPage}
          onLoadMoreIncoming={handleSetVisibleCount}
        />
      )}

      <ProductFormSheet
        open={productSheetOpen}
        editingProduct={editingProduct}
        categories={categories}
        fields={prodFields}
        saving={savingProduct}
        isAr={isAr}
        onClose={handleSetProductSheetOpen}
        onChangeField={handleSetProdFields}
        onSave={triggerSaveProduct}
      />

      <BottomSheet
        open={bulkPriceOpen}
        onClose={handleSetBulkPriceOpen2}
        title={isAr ? 'تعديل الأسعار جماعياً (%)' : 'Bulk Price Adjustment (%)'}
      >
        <BulkPriceForm isAr={isAr} onApplied={handleApplyBulkPricing} onCancel={handleSetBulkPriceOpen2} />
      </BottomSheet>

      <ConfirmStocktakeSheet
        open={confirmStocktakeOpen}
        pendingAdjustments={pendingStockAdjustments}
        savingStocktake={savingStocktake}
        isAr={isAr}
        onClose={handleSetConfirmStocktakeOpen2}
        onConfirm={triggerReconcileStock}
      />

      {activeTab === 'products' && <ArchivedProducts onRestore={handleArchivedProductsRestore} />}
      <ConfirmDeleteProductSheet
        product={confirmDeleteProduct}
        isAr={isAr}
        onClose={handleSetConfirmDeleteProduct}
        onConfirm={triggerDeleteProductConfirmed}
      />

      <ManageCategoriesSheet
        open={categoriesSheetOpen}
        categories={categories}
        newCategoryName={newCategoryName}
        savingCategory={savingCategory}
        isAr={isAr}
        onClose={handleSetCategoriesSheetOpen2}
        onNameChange={setNewCategoryName}
        onCreate={triggerCreateCategory}
        onDelete={triggerDeleteCategory}
      />

      <IncomingStockSheet
        open={incomingSheetOpen}
        products={products}
        warehouse={warehouse}
        incProductId={incProductId}
        incQuantity={incQuantity}
        incNotes={incNotes}
        savingIncoming={savingIncoming}
        isAr={isAr}
        onClose={handleIncomingStockSheetClose}
        onProductChange={setIncProductId}
        onQuantityChange={setIncQuantity}
        onNotesChange={setIncNotes}
        onSave={triggerSaveIncoming}
      />
    </div>
  );
}

function ReceiptGuide({ isAr }: { isAr: boolean }) {
  return (
    <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm leading-relaxed">
      <p>
        {isAr
          ? 'الوارد المباشر يزيد كمية المخزون فقط ولا يغيّر حساب المورد.'
          : 'Direct stock in increases stock only. Supplier balances stay unchanged.'}
      </p>
      <p>
        {isAr
          ? 'لو البضاعة من مورد، سجّلها مرة واحدة في التوريدات مع التكلفة والمدفوع.'
          : 'For a purchase, record the items, cost and payment once under supplier receipts.'}
      </p>
      <Link href="/m/suppliers/incoming" className="font-bold text-primary underline underline-offset-4">
        {isAr ? 'فتح توريدات الموردين' : 'Open supplier receipts'}
      </Link>
    </div>
  );
}
