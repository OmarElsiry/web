'use client';

import { localizedText } from '@/lib/localized-text';
import React, { useState, useEffect, useCallback, useMemo, useDeferredValue } from 'react';
import {
  Printer,
  Search,
  RefreshCw,
  Layers,
  TrendingUp,
  MapPin,
  ArrowLeft,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { isLowStock } from '@/lib/stock-alerts';
import { printElement } from '@/components/ui/PrintExport';

interface LocationBreakdown {
  locationName: string;
  quantity: number;
}

interface ProductReportItem {
  id: string;
  name: string;
  sku: string;
  unit: string;
  category: string;
  costPrice: number;
  baseSellingPrice: number;
  totalStock: number;
  lowStockThreshold: number;
  locations: LocationBreakdown[];
}

type SortField = 'name' | 'sku' | 'category' | 'costPrice' | 'baseSellingPrice' | 'totalStock';

function filterAndSortReportProducts(
  products: ProductReportItem[],
  deferredSearch: string,
  selectedCategory: string,
  sortField: SortField,
  sortOrder: 'asc' | 'desc',
): ProductReportItem[] {
  const q = deferredSearch.trim().toLowerCase();
  const result = products.filter((p) => {
    const matchesSearch = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
    const matchesCategory = selectedCategory === 'all' || p.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  result.sort((a, b) => {
    let aVal: string | number = a[sortField];
    let bVal: string | number = b[sortField];
    if (typeof aVal === 'string') {
      aVal = aVal.toLowerCase();
      bVal = (bVal as string).toLowerCase();
    }
    if (aVal < bVal) return sortOrder === 'asc' ? -1 : 1;
    if (aVal > bVal) return sortOrder === 'asc' ? 1 : -1;
    return 0;
  });

  return result;
}

function InventoryReportRow({ p, isRtl }: { p: ProductReportItem; isRtl: boolean }) {
  const margin = p.baseSellingPrice > 0 ? ((p.baseSellingPrice - p.costPrice) / p.baseSellingPrice) * 100 : 0;
  function resolveMargin() {
    if (margin >= 10) return 'text-amber-800 dark:text-amber-400';
    return 'text-rose-400';
  }
  const marginClass = margin >= 20 ? 'text-emerald-800 dark:text-emerald-400' : resolveMargin();
  const alignCell = isRtl ? 'text-left' : 'text-right';

  return (
    <React.Fragment>
      <tr className="cv-row hover:bg-card transition-colors group print:hover:bg-transparent">
        <td className="px-6 py-4 whitespace-nowrap">
          <div className="font-semibold text-foreground print:text-slate-900 text-sm max-w-[200px] truncate">
            {p.name}
          </div>
        </td>
        <td className="px-6 py-4 whitespace-nowrap font-mono text-xs text-muted-foreground print:text-slate-500">
          {p.sku}
        </td>
        <td className="px-6 py-4 whitespace-nowrap">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-card text-foreground print:bg-slate-100 print:text-slate-800">
            {p.category}
          </span>
        </td>
        <td className={`px-6 py-4 font-mono text-sm text-foreground print:text-slate-800 ${alignCell}`}>
          {p.costPrice.toFixed(2)}
        </td>
        <td
          className={`px-6 py-4 font-mono text-sm font-semibold text-foreground print:text-slate-900 ${alignCell}`}
        >
          {p.baseSellingPrice.toFixed(2)}
          <span className={`text-[10px] block font-sans ${marginClass} print:text-slate-500`}>
            ({margin.toFixed(0)}% Margin)
          </span>
        </td>
        <td className="px-6 py-4 text-center text-xs text-muted-foreground capitalize print:text-slate-700">
          {p.unit}
        </td>
        <td className={`px-6 py-4 font-semibold whitespace-nowrap ${alignCell}`}>
          <span className={isLowStock(p) ? 'text-rose-400 font-bold' : 'text-foreground print:text-slate-900'}>
            {p.totalStock.toLocaleString()}
          </span>
        </td>
      </tr>
      {p.locations.length > 1 && (
        <tr className="bg-card print:bg-slate-50/50">
          <td colSpan={7} className="px-6 py-2">
            <div
              className={`flex flex-wrap gap-4 text-xs text-muted-foreground py-1 print:text-slate-600 ${isRtl ? 'pr-4' : 'pl-4'}`}
            >
              {p.locations.map((loc, index) => (
                <div key={index} className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>
                    {loc.locationName}: <strong>{loc.quantity}</strong>
                  </span>
                </div>
              ))}
            </div>
          </td>
        </tr>
      )}
    </React.Fragment>
  );
}

async function loadInventoryReportProducts(): Promise<ProductReportItem[]> {
  const res = await fetch('/api/reports/inventory');
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Unauthorized access. Please log in first.');
    }
    throw new Error('Failed to fetch inventory report data.');
  }
  const data = await res.json();
  return data.products || [];
}

function SortableReportHeader({
  field,
  labelEn,
  labelAr,
  alignClass = '',
  sortField,
  sortOrder,
  isRtl,
  onSort,
}: {
  field: SortField;
  labelEn: string;
  labelAr: string;
  alignClass?: string;
  sortField: SortField;
  sortOrder: 'asc' | 'desc';
  isRtl: boolean;
  onSort: (field: SortField) => void;
}) {
  const isCurrent = sortField === field;
  const label = isRtl ? labelAr : labelEn;
  function resolveSortOrder() {
    if (sortOrder === 'asc') return <ArrowUp className="w-3.5 h-3.5 text-blue-800 dark:text-blue-400" />;
    return <ArrowDown className="w-3.5 h-3.5 text-blue-800 dark:text-blue-400" />;
  }
  const icon = isCurrent ? (
    resolveSortOrder()
  ) : (
    <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground opacity-40 group-hover:opacity-100" />
  );

  function handleOnSort() {
    return onSort(field);
  }
  return (
    <th
      onClick={handleOnSort}
      className={`px-6 py-4 cursor-pointer hover:bg-secondary transition-colors select-none text-xs font-semibold uppercase tracking-wider print:bg-slate-100 print:text-slate-700 ${alignClass}`}
    >
      <div
        className={`flex items-center gap-1.5 ${alignClass.includes('text-right') || isRtl ? 'justify-start flex-row-reverse' : 'justify-start'}`}
      >
        <span>{label}</span>
        {icon}
      </div>
    </th>
  );
}

export default function InventoryReportPage() {
  const locale = useLocale();
  const isRtl = locale === 'ar';

  const [products, setProducts] = useState<ProductReportItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Sorting state
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const list = await loadInventoryReportProducts();
      setProducts(list);
    } catch (e: unknown) {
      console.error(e);
      setError(e instanceof Error ? e.message : 'Failed to fetch inventory report data.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadInventoryReportProducts()
      .then((list) => {
        if (!cancelled) {
          setProducts(list);
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          console.error(e);
          setError(e instanceof Error ? e.message : 'Failed to fetch inventory report data.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['all', ...Array.from(set)];
  }, [products]);

  const handleSort = useCallback((field: SortField) => {
    setSortField((prev) => {
      if (prev === field) {
        setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
        return prev;
      }
      setSortOrder('asc');
      return field;
    });
  }, []);

  const filteredAndSortedProducts = useMemo(
    () => filterAndSortReportProducts(products, deferredSearch, selectedCategory, sortField, sortOrder),
    [products, deferredSearch, selectedCategory, sortField, sortOrder],
  );

  const filteredSummary = useMemo(() => {
    return filteredAndSortedProducts.reduce(
      (acc, p) => {
        acc.totalUniqueItems += 1;
        acc.totalStockQuantity += p.totalStock;
        return acc;
      },
      { totalUniqueItems: 0, totalStockQuantity: 0 },
    );
  }, [filteredAndSortedProducts]);

  function handlePrintElement() {
    return printElement(
      isRtl ? 'تقرير الجرد والمخازن' : 'Inventory Report',
      'print-inventory-report',
      selectedCategory !== 'all'
        ? `<p>${localizedText(isRtl, 'التصنيف', 'Category')}: ${selectedCategory}</p>`
        : undefined,
      locale,
    );
  }
  function handleSetSearchQuery(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setSearchQuery(e.target.value);
  }
  function handleSetSelectedCategory(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return setSelectedCategory(e.target.value);
  }
  return (
    <div
      className="min-h-screen bg-background text-foreground p-6 md:p-10 font-sans print:bg-white print:text-black"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="max-w-7xl mx-auto mb-6 flex justify-between items-center print:hidden">
        <Link
          href={`/${locale}/dashboard`}
          className="flex items-center gap-2 text-muted-foreground hover:text-white transition-colors text-sm font-semibold"
        >
          <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
          <span>{isRtl ? 'العودة للوحة التحكم' : 'Back to Dashboard'}</span>
        </Link>
      </div>

      <div className="max-w-7xl mx-auto mb-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-6 print:hidden">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent">
            {isRtl ? 'تقرير الجرد والمخازن' : 'Inventory Report'}
          </h1>
          <p className="text-muted-foreground mt-1">
            {isRtl
              ? 'جرد المخزون الفعلي، أسعار التكلفة، وأسعار البيع بالتفصيل.'
              : 'Real-time stock values and pricing breakdown.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={fetchData}
            disabled={isLoading}
            className="flex items-center gap-2 bg-card border border-border text-foreground px-4 py-2.5 rounded-xl hover:bg-secondary hover:text-white transition-colors shadow-sm disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isRtl ? 'تحديث البيانات' : 'Reload'}</span>
          </button>

          <button
            onClick={handlePrintElement}
            className="flex items-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white px-5 py-2.5 rounded-xl transition-colors shadow-sm font-bold"
          >
            <Printer className="w-4 h-4" />
            <span>{isRtl ? 'طباعة وحفظ التقرير (PDF)' : 'Print & Export PDF'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="max-w-7xl mx-auto p-4 mb-6 bg-red-950/40 border border-red-800 text-red-800 dark:text-red-300 rounded-2xl print:hidden">
          {error}
        </div>
      )}

      <div className="max-w-7xl mx-auto mb-8 grid grid-cols-1 sm:grid-cols-2 gap-6 print:grid-cols-2 print:gap-4 max-w-2xl">
        <div className="bg-card border border-border p-6 rounded-2xl shadow-sm flex items-center justify-between print:border-slate-300 print:bg-slate-50 print:p-4">
          <div>
            <span className="text-muted-foreground text-xs font-semibold uppercase tracking-wider print:text-slate-600">
              {isRtl ? 'أصناف فريدة' : 'Unique Items'}
            </span>
            <h3 className="text-2xl font-bold mt-1 text-foreground print:text-black">
              {isLoading ? '...' : filteredSummary.totalUniqueItems}
            </h3>
          </div>
          <div className="p-3 bg-blue-600/10 rounded-xl text-blue-800 dark:text-blue-400 print:hidden">
            <Layers className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-card border border-border p-6 rounded-2xl shadow-sm flex items-center justify-between print:border-slate-300 print:bg-slate-50 print:p-4">
          <div>
            <span className="text-muted-foreground text-xs font-semibold uppercase tracking-wider print:text-slate-600">
              {isRtl ? 'إجمالي المخزون' : 'Total Stock'}
            </span>
            <h3 className="text-2xl font-bold mt-1 text-foreground print:text-black">
              {isLoading ? '...' : filteredSummary.totalStockQuantity.toLocaleString()}
            </h3>
          </div>
          <div className="p-3 bg-indigo-600/10 rounded-xl text-indigo-800 dark:text-indigo-400 print:hidden">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto mb-8 flex flex-col sm:flex-row gap-4 print:hidden">
        <div className="flex-1 bg-card border border-border p-1.5 rounded-2xl shadow-sm flex items-center">
          <div className="px-3 text-muted-foreground">
            <Search className="w-5 h-5" />
          </div>
          <input
            type="text"
            placeholder={isRtl ? 'البحث بالاسم أو رمز SKU...' : 'Search by product name or SKU...'}
            value={searchQuery}
            onChange={handleSetSearchQuery}
            className="w-full bg-transparent border-none focus:ring-0 px-3 py-2 text-foreground placeholder-slate-500 outline-none text-sm"
          />
        </div>

        <div className="w-full sm:w-64 bg-card border border-border p-1.5 rounded-2xl shadow-sm flex items-center">
          <select
            value={selectedCategory}
            onChange={handleSetSelectedCategory}
            className="w-full bg-transparent border-none focus:ring-0 px-3 py-2 text-foreground outline-none text-sm"
          >
            <option value="all" className="bg-card text-foreground">
              {isRtl ? 'كل التصنيفات' : 'All Categories'}
            </option>
            {categories
              .filter((c) => c !== 'all')
              .map((cat) => (
                <option key={cat} value={cat} className="bg-card text-foreground">
                  {cat}
                </option>
              ))}
          </select>
        </div>
      </div>

      <InventoryReportTable
        isLoading={isLoading}
        isRtl={isRtl}
        sortField={sortField}
        sortOrder={sortOrder}
        products={filteredAndSortedProducts}
        totalStockQuantity={filteredSummary.totalStockQuantity}
        onSort={handleSort}
      />
    </div>
  );
}

function InventoryReportTable({
  isLoading,
  isRtl,
  sortField,
  sortOrder,
  products,
  totalStockQuantity,
  onSort,
}: {
  isLoading: boolean;
  isRtl: boolean;
  sortField: SortField;
  sortOrder: 'asc' | 'desc';
  products: ProductReportItem[];
  totalStockQuantity: number;
  onSort: (field: SortField) => void;
}) {
  function resolveProducts() {
    if (products.length === 0)
      return (
        <tr>
          <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
            No matching items found.
          </td>
        </tr>
      );
    return products.map((p) => <InventoryReportRow key={p.id} p={p} isRtl={isRtl} />);
  }
  return (
    <div className="max-w-7xl mx-auto bg-card border border-border rounded-3xl shadow-sm overflow-hidden print:shadow-none print:border-slate-300 print:bg-white">
      <div className="hidden print:block p-8 text-center border-b border-slate-200">
        <h2 className="text-2xl font-bold text-slate-900">
          {isRtl ? 'تقرير الجرد والكميات للمخازن' : 'Inventory Status & Quantity Report'}
        </h2>
        <p className="text-muted-foreground mt-1" suppressHydrationWarning>
          Generated: {new Date().toLocaleString()}
        </p>
      </div>

      <div id="print-inventory-report" className="overflow-x-auto">
        <table className="w-full text-foreground print:text-black">
          <thead>
            <tr className="bg-card border-b border-border print:bg-slate-100 print:border-slate-300">
              <SortableReportHeader
                field="name"
                labelEn="Item"
                labelAr="الصنف"
                sortField={sortField}
                sortOrder={sortOrder}
                isRtl={isRtl}
                onSort={onSort}
              />
              <SortableReportHeader
                field="sku"
                labelEn="SKU"
                labelAr="رمز SKU"
                sortField={sortField}
                sortOrder={sortOrder}
                isRtl={isRtl}
                onSort={onSort}
              />
              <SortableReportHeader
                field="category"
                labelEn="Category"
                labelAr="التصنيف"
                sortField={sortField}
                sortOrder={sortOrder}
                isRtl={isRtl}
                onSort={onSort}
              />
              <SortableReportHeader
                field="costPrice"
                labelEn="Cost (EGP)"
                labelAr="التكلفة (ج.م)"
                alignClass="text-right"
                sortField={sortField}
                sortOrder={sortOrder}
                isRtl={isRtl}
                onSort={onSort}
              />
              <SortableReportHeader
                field="baseSellingPrice"
                labelEn="Selling price (EGP)"
                labelAr="سعر البيع (ج.م)"
                alignClass="text-right"
                sortField={sortField}
                sortOrder={sortOrder}
                isRtl={isRtl}
                onSort={onSort}
              />
              <th className="px-6 py-4 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground print:text-slate-700">
                {isRtl ? 'الوحدة' : 'Unit'}
              </th>
              <SortableReportHeader
                field="totalStock"
                labelEn="Stock"
                labelAr="الكمية"
                alignClass="text-right"
                sortField={sortField}
                sortOrder={sortOrder}
                isRtl={isRtl}
                onSort={onSort}
              />
            </tr>
          </thead>
          <tbody className="divide-y divide-border print:divide-slate-200">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                  <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                  Loading inventory data...
                </td>
              </tr>
            ) : (
              resolveProducts()
            )}
          </tbody>
          {!isLoading && products.length > 0 && (
            <tfoot className="bg-card border-t border-border print:bg-slate-100 print:border-slate-300">
              <tr className="font-bold text-sm text-foreground print:text-slate-900">
                <td colSpan={3} className="px-6 py-5">
                  {isRtl ? 'الإجمالي العام' : 'General Totals'}
                </td>
                <td colSpan={3}></td>
                <td className={`px-6 py-5 text-base ${isRtl ? 'text-left' : 'text-right'}`}>
                  {totalStockQuantity.toLocaleString()}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
