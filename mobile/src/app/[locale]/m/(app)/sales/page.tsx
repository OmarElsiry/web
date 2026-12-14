'use client';

import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import { Link } from '@/i18n/routing';
import {
  Plus,
  Minus,
  ShoppingBag,
  Trash2,
  UserPlus,
  UserCheck,
  CheckCircle2,
  Printer,
  FileDown,
  Loader2,
  X,
  AlertTriangle,
  Banknote,
  Smartphone,
  CreditCard,
  RotateCw,
  Filter,
  Lock,
} from 'lucide-react';
import clsx from 'clsx';
import { useInvoiceBalance } from '@/lib/use-invoice-balance';
import { getProducts, getCategories } from '@/app/actions/sales';
import { searchCustomers } from '@/app/actions/customers';
import {
  calculateMobileCartTotals,
  formatEgp,
  sliceVisibleItems,
  type DiscountType,
  type MobileCartItem,
  type CartTotalsResult,
  type PaymentMethodType,
} from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { tafqeet } from '@/lib/tafqeet';
import { normalizeSearch } from '@/lib/customer-search';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { BalanceAdjustment, CashTender, CheckoutStatus, FavoriteButton, useFavorites, useSaleCheckout } from '@/components/sales/CheckoutTools';
import WalkInPaymentDialog from '@/components/sales/WalkInPaymentDialog';
import { BottomSheet } from '@/components/mobile/BottomSheet';
import { useMobileSession } from '@/components/mobile/MobileShell';
import { useMobileToast } from '@/components/mobile/ToastProvider';
import { SearchInput } from '@/components/ui/SearchInput';

interface PosProduct {
  id: string;
  name: string;
  sku: string;
  baseSellingPrice: number;
  costPrice: number;
  categoryId: string;
  category?: { id: string; name: string } | null;
  stock: number;
  lowStockThreshold?: number;
}

interface PosCategory {
  id: string;
  name: string;
}

interface CustomerOption {
  id: string;
  name: string;
  phone: string;
  address: string;
  balance: number;
}

interface CompletedInvoice {
  change: number;
  id: string;
  totalAmount: number;
  paymentMethod: PaymentMethodType;
  customerName: string;
  amountPaid: number;
  currentBalance: number;
}

type NewCustomerField = 'name' | 'phone' | 'gov' | 'address';

function getStockStatusMeta(stock: number, isAr: boolean, threshold = 10): { text: string; colorClass: string } {
  if (stock <= 0) {
    return {
      text: isAr ? 'نفذت الكمية' : 'Out of stock',
      colorClass: 'text-red-700 dark:text-red-400',
    };
  }
  if (stock <= threshold) {
    return {
      text: isAr ? `متاح ${stock}` : `${stock} left`,
      colorClass: 'text-amber-800 dark:text-amber-400',
    };
  }
  return {
    text: isAr ? `متاح ${stock}` : `${stock} left`,
    colorClass: 'text-emerald-700 dark:text-emerald-400',
  };
}

function buildSaleBuyerInfo(params: {
  selectedCustomer: CustomerOption | null;
  isNewCustomerMode: boolean;
  newCustomerName: string;
  newCustomerPhone: string;
  newCustomerGov: string;
  newCustomerAddress: string;
}) {
  const {
    selectedCustomer,
    isNewCustomerMode,
    newCustomerName,
    newCustomerPhone,
    newCustomerGov,
    newCustomerAddress,
  } = params;

  if (selectedCustomer) {
    return {
      customerName: selectedCustomer.name,
      customerPhone: selectedCustomer.phone === 'N/A' ? '' : selectedCustomer.phone,
      customerAddress: selectedCustomer.address === 'N/A' ? '' : selectedCustomer.address,
    };
  }
  if (isNewCustomerMode && newCustomerName.trim()) {
    const fullAddress = [newCustomerGov.trim(), newCustomerAddress.trim()]
      .filter(Boolean)
      .join(' - ');
    return {
      customerName: newCustomerName.trim(),
      customerPhone: newCustomerPhone.trim(),
      customerAddress: fullAddress,
    };
  }
  return undefined;
}

async function fetchPosCatalog(force: boolean): Promise<[PosProduct[], PosCategory[]]> {
  return Promise.all([
    mobileCache.getOrFetch<PosProduct[]>(
      'pos:products',
      async () => (await getProducts()) as PosProduct[],
      {
        ttlMs: 30_000,
        tags: [MOBILE_CACHE_TAGS.SALES, MOBILE_CACHE_TAGS.PRODUCTS, MOBILE_CACHE_TAGS.INVENTORY],
        force,
      },
    ),
    mobileCache.getOrFetch<PosCategory[]>(
      'pos:categories',
      async () => (await getCategories()) as PosCategory[],
      { ttlMs: 60_000, tags: [MOBILE_CACHE_TAGS.CATEGORIES], force },
    ),
  ]);
}

function PosQtyControls({
  product,
  qty,
  outOfStock,
  isAr,
  onAdd,
  onDecrement,
}: {
  product: PosProduct;
  qty: number;
  outOfStock: boolean;
  isAr: boolean;
  onAdd: (p: PosProduct) => void;
  onDecrement: (id: string) => void;
}) {
  if (qty === 0) {
    return (
      <button
        type="button"
        disabled={outOfStock}
        onClick={() => onAdd(product)}
        aria-label={isAr ? `إضافة ${product.name}` : `Add ${product.name}`}
        className="w-full min-h-[44px] rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-orange-50 dark:hover:bg-orange-500/15 hover:text-primary dark:hover:text-[#FB923C] text-neutral-900 dark:text-neutral-100 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-colors disabled:opacity-40"
      >
        <Plus size={16} />
        <span>{isAr ? 'إضافة' : 'Add'}</span>
      </button>
    );
  }

  return (
    <div className="flex items-center justify-between gap-1 bg-orange-50 dark:bg-orange-500/15 rounded-xl p-1">
      <button
        type="button"
        onClick={() => onDecrement(product.id)}
        aria-label={isAr ? `إنقاص ${product.name}` : `Decrease ${product.name}`}
        className="w-10 h-10 rounded-lg bg-white dark:bg-[#181B21] text-neutral-800 dark:text-neutral-100 flex items-center justify-center shadow-xs active:scale-95"
      >
        <Minus size={16} />
      </button>
      <span className="text-sm font-extrabold text-primary dark:text-[#FB923C] m3-num px-1">
        {qty}
      </span>
      <button
        type="button"
        onClick={() => onAdd(product)}
        aria-label={isAr ? `زيادة ${product.name}` : `Increase ${product.name}`}
        className="w-10 h-10 rounded-lg bg-brand text-white flex items-center justify-center active:scale-95"
      >
        <Plus size={16} />
      </button>
    </div>
  );
}

const PosProductCard = React.memo(function PosProductCard({
  favorite,
  onToggleFavorite,
  product,
  qty,
  isAr,
  locale,
  onAdd,
  onDecrement,
}: {
  product: PosProduct;
  qty: number;
  isAr: boolean;
  locale: string;
  favorite: boolean;
  onToggleFavorite: (id: string) => void;
  onAdd: (p: PosProduct) => void;
  onDecrement: (id: string) => void;
}) {
  const outOfStock = product.stock <= 0;
  const stockMeta = getStockStatusMeta(product.stock, isAr, product.lowStockThreshold);

  return (
    <div
      className={clsx(
        'cv-auto rounded-2xl bg-white dark:bg-[#181B21] border p-3.5 flex flex-col justify-between gap-3 transition-colors',
        qty > 0 ? 'border-[#EA580C] dark:border-[#FB923C]' : 'border-neutral-200 dark:border-neutral-800',
      )}
    >
      <div className="space-y-1">
        <p className="text-sm font-bold text-neutral-900 dark:text-neutral-50 line-clamp-2 leading-snug">
          {product.name}
        </p>
        <p className="text-[11px] text-muted-foreground dark:text-neutral-400 m3-mono truncate">
          {product.sku}
          {' · '}
          <span className={clsx('font-sans font-semibold', stockMeta.colorClass)}>
            {stockMeta.text}
          </span>
        </p>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="min-w-0 break-words text-base font-extrabold text-neutral-900 dark:text-neutral-50 m3-num">
            {formatEgp(product.baseSellingPrice, locale)}
          </p>
          <FavoriteButton isAr={isAr} product={product} active={favorite} toggle={onToggleFavorite} />
        </div>

        <PosQtyControls
          product={product}
          qty={qty}
          outOfStock={outOfStock}
          isAr={isAr}
          onAdd={onAdd}
          onDecrement={onDecrement}
        />
      </div>
    </div>
  );
});

function PosProductGrid({
  loading,
  filteredProducts,
  visibleCount,
  cartQtyMap,
  favorites,
  isAr,
  locale,
  onResetFilters,
  onAdd,
  onDecrement,
  onLoadMore,
}: {
  loading: boolean;
  filteredProducts: PosProduct[];
  visibleCount: number;
  cartQtyMap: Map<string, number>;
  favorites: ReturnType<typeof useFavorites>;
  isAr: boolean;
  locale: string;
  onResetFilters: () => void;
  onAdd: (p: PosProduct) => void;
  onDecrement: (id: string) => void;
  onLoadMore: () => void;
}) {
  const visible = useMemo(
    () => sliceVisibleItems(filteredProducts, visibleCount),
    [filteredProducts, visibleCount],
  );

  if (loading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            className="h-36 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800"
          />
        ))}
      </div>
    );
  }

  if (filteredProducts.length === 0) {
    return (
      <div className="rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 p-10 text-center space-y-2">
        <p className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
          {isAr ? 'لا توجد أصناف مطابقة للبحث.' : 'No matching products found.'}
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="text-xs font-bold text-primary dark:text-[#FB923C]"
        >
          {isAr ? 'إعادة ضبط الفلتر' : 'Reset filters'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {visible.items.map((product) => (
          <PosProductCard
            key={product.id}
            product={product}
            qty={cartQtyMap.get(product.id) || 0}
            favorite={favorites.ids.has(product.id)}
            onToggleFavorite={favorites.toggle}
            isAr={isAr}
            locale={locale}
            onAdd={onAdd}
            onDecrement={onDecrement}
          />
        ))}
      </div>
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
  );
}

function PosSelectedCustomerCard({
  selectedCustomer,
  currentBalance,
  isAr,
  locale,
  onClearCustomer,
}: {
  selectedCustomer: CustomerOption;
  currentBalance: number;
  isAr: boolean;
  locale: string;
  onClearCustomer: () => void;
}) {
  return (
    <div className="p-3.5 rounded-2xl bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-900 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-sm font-bold text-neutral-900 dark:text-neutral-50 flex items-center gap-1.5 truncate">
          <UserCheck size={15} className="text-primary shrink-0" />
          <span>{selectedCustomer.name}</span>
        </p>
        <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 m3-num">
          {isAr ? 'سابق:' : 'Prev:'} {formatEgp(selectedCustomer.balance, locale)} ·{' '}
          <strong className="text-red-700 dark:text-red-400">
            {isAr ? 'جديد:' : 'New:'} {formatEgp(currentBalance, locale)}
          </strong>
        </p>
      </div>
      <button
        type="button"
        onClick={onClearCustomer}
        aria-label={isAr ? 'إزالة العميل' : 'Remove customer'}
        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-muted-foreground hover:bg-white/60 dark:hover:bg-neutral-800"
      >
        <X size={16} />
      </button>
    </div>
  );
}

function PosNewCustomerFields({
  newCustomerName,
  newCustomerPhone,
  newCustomerGov,
  newCustomerAddress,
  isAr,
  onNewCustomerField,
}: {
  newCustomerName: string;
  newCustomerPhone: string;
  newCustomerGov: string;
  newCustomerAddress: string;
  isAr: boolean;
  onNewCustomerField: (field: NewCustomerField, val: string) => void;
}) {
  return (
    <div className="space-y-2.5">
      <input
        type="text"
        value={newCustomerName}
        onChange={(e) => onNewCustomerField('name', e.target.value)}
        placeholder={isAr ? 'اسم العميل الجديد' : 'New customer name'}
        className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
      />
      <div className="grid grid-cols-2 gap-2">
        <input
          type="tel"
          dir="ltr"
          value={newCustomerPhone}
          onChange={(e) => onNewCustomerField('phone', e.target.value)}
          placeholder={isAr ? 'الهاتف' : 'Phone'}
          className="h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
        />
        <input
          type="text"
          value={newCustomerGov}
          onChange={(e) => onNewCustomerField('gov', e.target.value)}
          placeholder={isAr ? 'المحافظة' : 'Governorate'}
          className="h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
        />
      </div>
      <input
        type="text"
        value={newCustomerAddress}
        onChange={(e) => onNewCustomerField('address', e.target.value)}
        placeholder={isAr ? 'العنوان بالتفصيل' : 'Street address'}
        className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
      />
    </div>
  );
}

function PosCustomerSearchField({
  customerQuery,
  customerResults,
  searchingCustomers,
  isAr,
  locale,
  onCustomerQueryChange,
  onSelectCustomer,
}: {
  customerQuery: string;
  customerResults: CustomerOption[];
  searchingCustomers: boolean;
  isAr: boolean;
  locale: string;
  onCustomerQueryChange: (q: string) => void;
  onSelectCustomer: (c: CustomerOption) => void;
}) {
  const showResults = customerResults.length > 0 && customerQuery.trim().length >= 2;
  return (
    <div className="space-y-2">
      <SearchInput
        variant="mobile"
        value={customerQuery}
        onChange={onCustomerQueryChange}
        placeholder={isAr ? 'ابحث باسم العميل أو رقم الهاتف...' : 'Search customer name or phone...'}
        ariaLabel={isAr ? 'بحث عن عميل' : 'Search customer'}
        clearLabel={isAr ? 'مسح' : 'Clear'}
        className="h-11 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115]"
      />
      {searchingCustomers && (
        <p className="text-xs text-muted-foreground">{isAr ? 'جاري البحث...' : 'Searching...'}</p>
      )}
      {showResults && (
        <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl divide-y divide-neutral-100 dark:divide-neutral-800 max-h-40 overflow-y-auto">
          {customerResults.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectCustomer(c)}
              className="w-full px-3.5 py-2.5 text-start flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-neutral-800"
            >
              <div>
                <p className="text-sm font-bold">{c.name}</p>
                <p className="text-[11px] text-muted-foreground">{c.phone}</p>
              </div>
              <span className="text-xs font-bold m3-num text-neutral-600 dark:text-neutral-300">
                {formatEgp(c.balance, locale)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PosCustomerPicker({
  selectedCustomer,
  isNewCustomerMode,
  newCustomerName,
  newCustomerPhone,
  newCustomerGov,
  newCustomerAddress,
  customerQuery,
  customerResults,
  searchingCustomers,
  totals,
  isAr,
  locale,
  onToggleMode,
  onClearCustomer,
  onSelectCustomer,
  onNewCustomerField,
  onCustomerQueryChange,
}: {
  selectedCustomer: CustomerOption | null;
  isNewCustomerMode: boolean;
  newCustomerName: string;
  newCustomerPhone: string;
  newCustomerGov: string;
  newCustomerAddress: string;
  customerQuery: string;
  customerResults: CustomerOption[];
  searchingCustomers: boolean;
  totals: CartTotalsResult;
  isAr: boolean;
  locale: string;
  onToggleMode: () => void;
  onClearCustomer: () => void;
  onSelectCustomer: (c: CustomerOption) => void;
  onNewCustomerField: (field: NewCustomerField, val: string) => void;
  onCustomerQueryChange: (q: string) => void;
}) {
  const modeLabel = isNewCustomerMode
    ? isAr
      ? 'بحث عميل حالي'
      : 'Search existing'
    : isAr
      ? 'عميل جديد'
      : 'New customer';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-muted-foreground dark:text-neutral-400">
          {isAr ? 'العميل (اختياري)' : 'Customer (Optional)'}
        </h3>
        <button
          type="button"
          onClick={onToggleMode}
          className="text-xs font-bold text-primary dark:text-[#FB923C] flex items-center gap-1"
        >
          <UserPlus size={14} />
          <span>{modeLabel}</span>
        </button>
      </div>

      {selectedCustomer && (
        <PosSelectedCustomerCard
          selectedCustomer={{ ...selectedCustomer, balance: totals.previousBalance }}
          currentBalance={totals.currentBalance}
          isAr={isAr}
          locale={locale}
          onClearCustomer={onClearCustomer}
        />
      )}

      {!selectedCustomer && isNewCustomerMode && (
        <PosNewCustomerFields
          newCustomerName={newCustomerName}
          newCustomerPhone={newCustomerPhone}
          newCustomerGov={newCustomerGov}
          newCustomerAddress={newCustomerAddress}
          isAr={isAr}
          onNewCustomerField={onNewCustomerField}
        />
      )}

      {!selectedCustomer && !isNewCustomerMode && (
        <PosCustomerSearchField
          customerQuery={customerQuery}
          customerResults={customerResults}
          searchingCustomers={searchingCustomers}
          isAr={isAr}
          locale={locale}
          onCustomerQueryChange={onCustomerQueryChange}
          onSelectCustomer={onSelectCustomer}
        />
      )}
    </div>
  );
}

const PAYMENT_OPTIONS = [
  { id: 'CASH' as const, labelAr: 'كاش', labelEn: 'Cash', icon: Banknote },
  { id: 'INSTAPAY' as const, labelAr: 'إنستاباي', labelEn: 'InstaPay', icon: Smartphone },
  { id: 'CREDIT' as const, labelAr: 'آجل', labelEn: 'Credit', icon: CreditCard },
];

function PosCheckoutCartSection({
  cart,
  productMap,
  isAr,
  locale,
  onClearCart,
  onRemoveItem,
  onDecrement,
  onIncrementByProduct,
  onUpdateUnitPrice,
}: {
  cart: MobileCartItem[];
  productMap: Map<string, PosProduct>;
  isAr: boolean;
  locale: string;
  onClearCart: () => void;
  onRemoveItem: (id: string) => void;
  onDecrement: (id: string) => void;
  onIncrementByProduct: (p: PosProduct) => void;
  onUpdateUnitPrice: (id: string, price: number) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-muted-foreground dark:text-neutral-400">
          {isAr ? 'الأصناف المختارة' : 'Selected Items'}
        </h3>
        <button
          type="button"
          onClick={onClearCart}
          className="text-xs font-bold text-red-700 dark:text-red-400 flex items-center gap-1"
        >
          <Trash2 size={13} />
          <span>{isAr ? 'تفريغ السلة' : 'Clear cart'}</span>
        </button>
      </div>
      <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
        {cart.map((item) => (
          <div key={item.productId} className="p-3 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100 truncate">
                  {item.name}
                </p>
                <p className="text-[11px] text-muted-foreground m3-mono">
                  {item.sku} · {formatEgp(item.quantity * item.unitPrice, locale)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRemoveItem(item.productId)}
                aria-label={isAr ? `حذف ${item.name}` : `Remove ${item.name}`}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                <Trash2 size={16} />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onDecrement(item.productId)}
                  aria-label="Decrease quantity"
                  className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center"
                >
                  <Minus size={15} />
                </button>
                <span className="w-8 text-center text-sm font-bold m3-num">{item.quantity}</span>
                <button
                  type="button"
                  onClick={() => {
                    const prod = productMap.get(item.productId);
                    if (prod) onIncrementByProduct(prod);
                  }}
                  aria-label="Increase quantity"
                  className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center"
                >
                  <Plus size={15} />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <label className="text-[11px] text-muted-foreground" htmlFor={`price-${item.productId}`}>
                  {isAr ? 'السعر' : 'Price'}
                </label>
                <input
                  id={`price-${item.productId}`}
                  type="number"
                  min={0}
                  step="0.5"
                  value={item.unitPrice}
                  onChange={(e) => onUpdateUnitPrice(item.productId, Number(e.target.value))}
                  className="w-24 h-9 px-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-xs font-bold text-center m3-num"
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PosSalespersonBadge({
  userDisplayName,
  userRole,
  isAr,
}: {
  userDisplayName: string;
  userRole: string;
  isAr: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <span className="block text-xs font-bold text-muted-foreground dark:text-neutral-400">
        {isAr ? 'المندوب / البائع' : 'Salesperson'}
      </span>
      <div
        aria-readonly="true"
        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-neutral-100/90 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <UserCheck size={16} className="text-primary shrink-0" />
          <span className="text-sm font-bold text-neutral-900 dark:text-neutral-100 truncate">
            {userDisplayName}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted-foreground dark:text-neutral-400 shrink-0">
          <Lock size={12} />
          <span>{userRole}</span>
        </span>
      </div>
    </div>
  );
}

function PosPaymentSelector({
  paymentMethod,
  walkIn,
  isAr,
  onSelectPaymentMethod,
}: {
  paymentMethod: PaymentMethodType;
  walkIn: boolean;
  isAr: boolean;
  onSelectPaymentMethod: (m: PaymentMethodType) => void;
}) {
  return (
    <div className="space-y-1.5">
      <span className="block text-xs font-bold text-muted-foreground dark:text-neutral-400">
        {isAr ? 'طريقة الدفع' : 'Payment Method'}
      </span>
      <div className="grid grid-cols-3 gap-2">
        {PAYMENT_OPTIONS.map((m) => {
          const Icon = m.icon;
          const active = paymentMethod === m.id;
          return (
            <button
              key={m.id}
              type="button"
              disabled={walkIn && m.id === 'CREDIT'}
              onClick={() => onSelectPaymentMethod(m.id)}
              className={clsx(
                'min-h-[46px] rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40',
                active
                  ? 'bg-brand border-[#EA580C] text-white'
                  : 'bg-[#F8F9FA] dark:bg-[#0F1115] border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300',
              )}
            >
              <Icon size={15} />
              <span>{isAr ? m.labelAr : m.labelEn}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PosDiscountPaidGrid({
  discountType,
  discountInput,
  customPaidInput,
  walkIn,
  totals,
  isAr,
  onToggleDiscountType,
  onDiscountInputChange,
  onCustomPaidChange,
}: {
  discountType: DiscountType;
  discountInput: string;
  customPaidInput: string;
  walkIn: boolean;
  totals: CartTotalsResult;
  isAr: boolean;
  onToggleDiscountType: () => void;
  onDiscountInputChange: (v: string) => void;
  onCustomPaidChange: (v: string) => void;
}) {
  const paidBtnLabel =
    totals.amountPaid === 0 ? (isAr ? 'كامل المبلغ' : 'Pay full') : isAr ? 'تصفير' : 'Set 0';
  const discountUnitLabel = discountType === 'FIXED' ? (isAr ? 'ج.م' : 'EGP') : '%';

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="m-pos-discount" className="text-xs font-bold text-muted-foreground">
            {isAr ? 'الخصم' : 'Discount'}
          </label>
          <button
            type="button"
            onClick={onToggleDiscountType}
            className="text-[11px] font-bold text-primary dark:text-[#FB923C]"
          >
            {discountUnitLabel}
          </button>
        </div>
        <input
          id="m-pos-discount"
          type="number"
          min={0}
          value={discountInput}
          onChange={(e) => onDiscountInputChange(e.target.value)}
          placeholder="0"
          className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm font-bold m3-num"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="m-pos-paid" className="text-xs font-bold text-muted-foreground">
            {isAr ? 'المدفوع الآن' : 'Paid Now'}
          </label>
          {!walkIn && <button
            type="button"
            onClick={() =>
              onCustomPaidChange(totals.amountPaid === 0 ? String(totals.netTotal) : '0')
            }
            className="text-[11px] font-bold text-primary dark:text-[#FB923C]"
          >
            {paidBtnLabel}
          </button>}
        </div>
        <input
          id="m-pos-paid"
          type="number"
          min={0}
          value={walkIn || customPaidInput === '' ? String(totals.amountPaid) : customPaidInput}
          readOnly={walkIn}
          onChange={(e) => onCustomPaidChange(e.target.value)}
          className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm font-bold m3-num"
        />
      </div>
    </div>
  );
}

function PosTotalsSummary({
  balance,
  totals,
  isAr,
  locale,
}: {
  balance?: ReturnType<typeof useInvoiceBalance>;
  totals: CartTotalsResult;
  isAr: boolean;
  locale: string;
}) {
  return (
    <div className="p-4 rounded-2xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 space-y-2 text-xs">
      <div className="flex justify-between">
        <span className="text-muted-foreground">{isAr ? 'الإجمالي الفرعي' : 'Subtotal'}</span>
        <span className="font-bold m3-num">{formatEgp(totals.subtotal, locale)}</span>
      </div>
      {totals.discountAmount > 0 && (
        <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
          <span>{isAr ? 'الخصم' : 'Discount'}</span>
          <span className="font-bold m3-num">- {formatEgp(totals.discountAmount, locale)}</span>
        </div>
      )}
      <div className="flex justify-between">
        <span className="text-muted-foreground">{isAr ? 'الرصيد السابق' : 'Previous Balance'}</span>
        {balance ? <input type="number" step="0.01" aria-label={isAr ? 'الرصيد السابق' : 'Previous Balance'}
          className="w-24 p-2 border rounded-lg bg-transparent font-bold text-end"
          value={balance.previousInput} onFocus={e => e.target.select()}
          onChange={e => balance.editPrevious(e.target.value)} /> : formatEgp(totals.previousBalance, locale)}
      </div>
      <div className="flex items-center justify-between gap-1 pt-2 border-t border-neutral-200 dark:border-neutral-800">
        <span className="font-bold">{isAr ? 'الرصيد الحالي' : 'New Balance'}</span>
        {balance ? <input type="number" step="0.01" aria-label={isAr ? 'الرصيد الحالي' : 'New Balance'}
          className="w-24 p-2 border rounded-lg bg-transparent font-bold text-end"
          value={balance.currentInput} onFocus={e => e.target.select()}
          onChange={e => balance.editCurrent(e.target.value)} /> : formatEgp(totals.currentBalance, locale)}
      </div>
      {balance && <BalanceAdjustment balance={balance} isAr={isAr} />}
      {totals.netTotal > 0 && (
        <p className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400 pt-1.5 border-t border-neutral-200/70 dark:border-neutral-800">
          {tafqeet(totals.netTotal)}
        </p>
      )}
    </div>
  );
}

function PosCheckoutSheet({
  balance,
  open,
  cart,
  productMap,
  totals,
  checkout,
  walkIn,
  paymentMethod,
  discountType,
  discountInput,
  customPaidInput,
  customerPickerProps,
  userDisplayName,
  userRole,
  isAr,
  locale,
  onClose,
  onClearCart,
  onDecrement,
  onIncrementByProduct,
  onUpdateUnitPrice,
  onRemoveItem,
  onSelectPaymentMethod,
  onToggleDiscountType,
  onDiscountInputChange,
  onCustomPaidChange,
  onConfirmSale,
}: {
  open: boolean;
  cart: MobileCartItem[];
  productMap: Map<string, PosProduct>;
  totals: CartTotalsResult;
  checkout: ReturnType<typeof useSaleCheckout>;
  walkIn: boolean;
  paymentMethod: PaymentMethodType;
  discountType: DiscountType;
  discountInput: string;
  customPaidInput: string;
  balance: ReturnType<typeof useInvoiceBalance>;
  customerPickerProps: Omit<React.ComponentProps<typeof PosCustomerPicker>, 'totals' | 'isAr' | 'locale'>;
  userDisplayName: string;
  userRole: string;
  isAr: boolean;
  locale: string;
  onClose: () => void;
  onClearCart: () => void;
  onDecrement: (id: string) => void;
  onIncrementByProduct: (p: PosProduct) => void;
  onUpdateUnitPrice: (id: string, price: number) => void;
  onRemoveItem: (id: string) => void;
  onSelectPaymentMethod: (m: PaymentMethodType) => void;
  onToggleDiscountType: () => void;
  onDiscountInputChange: (v: string) => void;
  onCustomPaidChange: (v: string) => void;
  onConfirmSale: () => void;
}) {
  const unitLabel = isAr ? 'وحدة' : 'units';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isAr ? 'إتمام الأوردر والدفع' : 'Order Checkout'}
      subtitle={`${totals.itemCount} ${unitLabel} · ${formatEgp(totals.netTotal, locale)}`}
      footer={
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground dark:text-neutral-400">
            <span>{isAr ? 'الإجمالي النهائي' : 'Net Total'}</span>
            <span className="text-base font-extrabold text-neutral-900 dark:text-neutral-50 m3-num">
              {formatEgp(totals.netTotal, locale)}
            </span>
          </div>
          <CheckoutStatus checkout={checkout} onRetry={onConfirmSale} />
          <button
            type="button"
            disabled={checkout.locked || checkout.invalid || cart.length === 0}
            onClick={onConfirmSale}
            className="w-full h-12 rounded-2xl bg-brand hover:bg-brand-hover text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-colors disabled:opacity-60"
          >
            {checkout.saving ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <>
                <CheckCircle2 size={18} />
                <span>{isAr ? 'تأكيد الأوردر وإصدار الفاتورة' : 'Confirm Order & Issue Invoice'}</span>
              </>
            )}
          </button>
        </div>
      }
    >
      <div inert={checkout.locked} className="space-y-5">
        <PosCheckoutCartSection
          cart={cart}
          productMap={productMap}
          isAr={isAr}
          locale={locale}
          onClearCart={onClearCart}
          onRemoveItem={onRemoveItem}
          onDecrement={onDecrement}
          onIncrementByProduct={onIncrementByProduct}
          onUpdateUnitPrice={onUpdateUnitPrice}
        />
        <PosCustomerPicker {...customerPickerProps} totals={totals} isAr={isAr} locale={locale} />
        <PosSalespersonBadge userDisplayName={userDisplayName} userRole={userRole} isAr={isAr} />
        {walkIn && (
          <p className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            {isAr ? 'البيع بدون عميل يتطلب سداد كامل المبلغ. اختار عميل أو سجّل عميل جديد للبيع الآجل.' : 'A sale without a customer must be paid in full. Select or add a customer to sell on credit.'}
          </p>
        )}
        <PosPaymentSelector
          walkIn={walkIn}
          paymentMethod={paymentMethod}
          isAr={isAr}
          onSelectPaymentMethod={onSelectPaymentMethod}
        />
        <PosDiscountPaidGrid
          walkIn={walkIn}
          discountType={discountType}
          discountInput={discountInput}
          customPaidInput={customPaidInput}
          totals={totals}
          isAr={isAr}
          onToggleDiscountType={onToggleDiscountType}
          onDiscountInputChange={onDiscountInputChange}
          onCustomPaidChange={onCustomPaidChange}
        />
        <CashTender checkout={checkout} total={totals.netTotal} />
        <PosTotalsSummary balance={walkIn ? undefined : balance} totals={totals} isAr={isAr} locale={locale} />
      </div>
    </BottomSheet>
  );
}

function PosOrderSuccessSheet({
  completedInvoice,
  isAr,
  locale,
  onClose,
}: {
  completedInvoice: CompletedInvoice | null;
  isAr: boolean;
  locale: string;
  onClose: () => void;
}) {
  return (
    <BottomSheet
      open={!!completedInvoice}
      onClose={onClose}
      title={isAr ? 'تم إنشاء الأوردر بنجاح' : 'Order Created Successfully'}
      subtitle={completedInvoice ? `#${completedInvoice.id.slice(0, 8).toUpperCase()}` : undefined}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="w-full h-12 rounded-2xl bg-brand hover:bg-brand-hover text-white font-bold text-sm"
        >
          {isAr ? 'بدء أوردر جديد' : 'Start New Order'}
        </button>
      }
    >
      {completedInvoice && (
        <div className="space-y-4 text-center py-2">
          <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle2 size={30} />
          </div>
          <div>
            <p className="text-2xl font-extrabold text-neutral-900 dark:text-neutral-50 m3-num">
              {formatEgp(completedInvoice.totalAmount, locale)}
            </p>
            <p className="text-xs text-muted-foreground dark:text-neutral-400 mt-1">
              {completedInvoice.customerName} · {completedInvoice.paymentMethod}
            </p>
          </div>

          {completedInvoice.change > 0 && <p className="font-bold">
            {isAr ? 'الباقي للعميل' : 'Change due'} {formatEgp(completedInvoice.change, locale)}
          </p>}
          {completedInvoice.currentBalance > 0 && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-2">
              <AlertTriangle size={15} />
              <span>
                {isAr ? 'المتبقي على العميل:' : 'Remaining balance:'}{' '}
                {formatEgp(completedInvoice.currentBalance, locale)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <Link
              href={`/invoices/${completedInvoice.id}/print` as any}
              className="min-h-[46px] rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0F1115] text-xs font-bold flex items-center justify-center gap-2"
            >
              <Printer size={16} />
              <span>{isAr ? 'طباعة الفاتورة' : 'Print Receipt'}</span>
            </Link>
            <a
              href={`/api/invoices/${completedInvoice.id}/pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[46px] rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0F1115] text-xs font-bold flex items-center justify-center gap-2"
            >
              <FileDown size={16} />
              <span>{isAr ? 'تحميل PDF' : 'Download PDF'}</span>
            </a>
          </div>

          <Link
            href={`/m/invoices?open=${completedInvoice.id}` as any}
            className="block text-xs font-bold text-primary dark:text-[#FB923C] pt-1"
          >
            {isAr ? 'عرض الفاتورة في سجل الفواتير' : 'View in Invoices History'}
          </Link>
        </div>
      )}
    </BottomSheet>
  );
}

function filterPosProducts(
  products: PosProduct[],
  deferredSearch: string,
  selectedCategory: string,
  inStockOnly: boolean,
  favorites: Set<string>,
) {
  const q = normalizeSearch(deferredSearch);
  return products.filter((p) => {
    if (inStockOnly && p.stock <= 0) return false;
    const matchesCat = selectedCategory === 'FAVORITES'
      ? favorites.has(p.id)
      : selectedCategory === 'ALL' || p.categoryId === selectedCategory;
    if (!matchesCat) return false;
    if (!q) return true;
    return normalizeSearch(p.name).includes(q) || normalizeSearch(p.sku).includes(q);
  });
}

function invalidatePosSaleCaches() {
  mobileCache.invalidateTags([
    MOBILE_CACHE_TAGS.DASHBOARD,
    MOBILE_CACHE_TAGS.SALES,
    MOBILE_CACHE_TAGS.INVOICES,
    MOBILE_CACHE_TAGS.INVENTORY,
    MOBILE_CACHE_TAGS.PRODUCTS,
    MOBILE_CACHE_TAGS.STOCKTAKE,
    MOBILE_CACHE_TAGS.MOVEMENTS,
    MOBILE_CACHE_TAGS.CUSTOMERS,
    MOBILE_CACHE_TAGS.DEBTS,
    MOBILE_CACHE_TAGS.ANALYTICS,
    MOBILE_CACHE_TAGS.PROFITS,
    MOBILE_CACHE_TAGS.STAFF,
    MOBILE_CACHE_TAGS.LOGS,
  ]);
}

function PosFilterBar({
  inStockOnly,
  selectedCategory,
  productsCount,
  categories,
  isAr,
  onToggleInStock,
  onSelectCategory,
}: {
  inStockOnly: boolean;
  selectedCategory: string;
  productsCount: number;
  categories: PosCategory[];
  isAr: boolean;
  onToggleInStock: () => void;
  onSelectCategory: (catId: string) => void;
}) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
      <button
        type="button"
        onClick={onToggleInStock}
        className={clsx(
          'min-h-[40px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors border',
          inStockOnly
            ? 'bg-emerald-700 border-emerald-600 text-white'
            : 'bg-white dark:bg-[#181B21] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300',
        )}
      >
        <Filter size={13} />
        <span>{isAr ? 'المتاح فقط' : 'In stock'}</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectCategory('ALL')}
        className={clsx(
          'min-h-[40px] px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors',
          selectedCategory === 'ALL'
            ? 'bg-brand text-white'
            : 'bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300',
        )}
      >
        {isAr ? 'كل الأصناف' : 'All items'} ({productsCount})
      </button>

      <button type="button" onClick={() => onSelectCategory('FAVORITES')}
        aria-pressed={selectedCategory === 'FAVORITES'}
        className="min-h-[40px] shrink-0 rounded-xl border border-neutral-200 bg-white px-4 text-xs font-bold aria-pressed:bg-brand aria-pressed:text-white dark:border-neutral-800 dark:bg-[#181B21]">
        {isAr ? 'المفضلة' : 'Favorites'}
      </button>
      {categories.map((cat) => (
        <button
          key={cat.id}
          type="button"
          onClick={() => onSelectCategory(cat.id)}
          className={clsx(
            'min-h-[40px] px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors',
            selectedCategory === cat.id
              ? 'bg-brand text-white'
              : 'bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300',
          )}
        >
          {cat.name}
        </button>
      ))}
    </div>
  );
}

function PosFloatingCartBar({
  cartLength,
  itemCount,
  netTotal,
  isAr,
  locale,
  onClearCart,
  onOpenCheckout,
}: {
  cartLength: number;
  itemCount: number;
  netTotal: number;
  isAr: boolean;
  locale: string;
  onClearCart: () => void;
  onOpenCheckout: () => void;
}) {
  return (
    <div className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] inset-x-3 z-30 max-w-2xl mx-auto flex items-center gap-2">
      <button
        type="button"
        onClick={onClearCart}
        aria-label={isAr ? 'تفريغ السلة' : 'Clear cart'}
        className="min-h-[56px] min-w-[52px] rounded-2xl bg-white dark:bg-[#181B21] border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 shadow-md flex items-center justify-center active:scale-95 transition-transform shrink-0"
      >
        <Trash2 size={18} />
      </button>
      <button
        type="button"
        onClick={onOpenCheckout}
        className="flex-1 min-h-[56px] px-4 py-3 rounded-2xl bg-brand hover:bg-brand-hover text-white shadow-md flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
      >
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center font-extrabold text-sm m3-num">
            {itemCount}
          </span>
          <div className="text-start">
            <p className="text-xs font-bold text-white/90">
              {isAr ? 'مراجعة وإتمام الأوردر' : 'Review & Checkout'}
            </p>
            <p className="text-[11px] text-white/80">
              {cartLength} {isAr ? 'أصناف في السلة' : 'items in cart'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-base font-extrabold m3-num">{formatEgp(netTotal, locale)}</span>
          <ShoppingBag size={18} />
        </div>
      </button>
    </div>
  );
}

function nextCartWithProduct(
  prev: MobileCartItem[],
  product: PosProduct,
  onLimitHit: () => void,
): MobileCartItem[] {
  const existing = prev.find((i) => i.productId === product.id);
  if (!existing) {
    return [
      ...prev,
      {
        productId: product.id,
        name: product.name,
        sku: product.sku,
        quantity: 1,
        unitPrice: product.baseSellingPrice,
        maxStock: product.stock,
      },
    ];
  }
  if (existing.quantity >= product.stock) {
    onLimitHit();
    return prev;
  }
  return prev.map((i) =>
    i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i,
  );
}

export default function MobilePosSalesPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const { user } = useMobileSession();
  const { showToast } = useMobileToast();

  const cachedProducts = mobileCache.peek<PosProduct[]>('pos:products');
  const cachedCategories = mobileCache.peek<PosCategory[]>('pos:categories');

  const [products, setProducts] = useState<PosProduct[]>(cachedProducts ?? []);
  const [categories, setCategories] = useState<PosCategory[]>(cachedCategories ?? []);
  const [loading, setLoading] = useState(() => !cachedProducts);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [visibleCount, setVisibleCount] = useState(40);
  const [cart, setCart] = useState<MobileCartItem[]>([]);

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const favorites = useFavorites(user?.id);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('CASH');
  const [discountType, setDiscountType] = useState<DiscountType>('FIXED');
  const [discountInput, setDiscountInput] = useState('');
  const [customPaidInput, setCustomPaidInput] = useState('');

  const [customerQuery, setCustomerQuery] = useState('');
  const [customerResults, setCustomerResults] = useState<CustomerOption[]>([]);
  const [searchingCustomers, setSearchingCustomers] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerOption | null>(null);
  const [isNewCustomerMode, setIsNewCustomerMode] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newCustomerGov, setNewCustomerGov] = useState('');
  const [newCustomerAddress, setNewCustomerAddress] = useState('');

  const [confirmWalkIn, setConfirmWalkIn] = useState(false);
  const [completedInvoice, setCompletedInvoice] = useState<CompletedInvoice | null>(null);

  const refreshPosData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [prods, cats] = await fetchPosCatalog(true);
      setProducts(prods);
      setCategories(cats);
    } catch {
      showToast(isAr ? 'تعذر تحميل بيانات الأصناف.' : 'Failed to load catalog.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAr, showToast]);

  useEffect(() => {
    let cancelled = false;
    fetchPosCatalog(true)
      .then(([prods, cats]) => {
        if (cancelled) return;
        setProducts(prods);
        setCategories(cats);
      })
      .catch(() => {
        if (!cancelled) {
          showToast(isAr ? 'تعذر تحميل بيانات الأصناف.' : 'Failed to load catalog.', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAr, showToast]);

  useEffect(() => {
    const q = customerQuery.trim();
    if (q.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearchingCustomers(true);
      searchCustomers(q)
        .then((res) => {
          if (!cancelled) setCustomerResults(res as CustomerOption[]);
        })
        .catch(() => {
          if (!cancelled) setCustomerResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingCustomers(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [customerQuery]);

  const handleCustomerQueryChange = useCallback((val: string) => {
    setCustomerQuery(val);
    setCustomerResults([]);
    if (val.trim().length < 2) {
      setSearchingCustomers(false);
    }
  }, []);

  const filteredProducts = useMemo(
    () => filterPosProducts(products, deferredSearch, selectedCategory, inStockOnly, favorites.ids),
    [products, selectedCategory, deferredSearch, inStockOnly, favorites.ids],
  );

  const productMap = useMemo(() => {
    const map = new Map<string, PosProduct>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    cart.forEach((item) => map.set(item.productId, item.quantity));
    return map;
  }, [cart]);

  const handleSearchChange = useCallback((val: string) => {
    setSearch(val);
    setVisibleCount(40);
  }, []);

  const addOrIncrement = useCallback(
    (product: PosProduct) => {
      if (product.stock <= 0) {
        showToast(isAr ? 'نفذت الكمية من المخزون.' : 'This item is out of stock.', 'error');
        return;
      }
      const limitMsg = isAr
        ? `الحد الأقصى المتاح في المخزون ${product.stock}`
        : `Maximum stock available is ${product.stock}`;
      setCart((prev) =>
        nextCartWithProduct(prev, product, () => showToast(limitMsg, 'info')),
      );
    },
    [isAr, showToast],
  );

  const decrementOrRemove = useCallback((productId: string) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId ? { ...item, quantity: item.quantity - 1 } : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }, []);

  const updateCartUnitPrice = useCallback((productId: string, nextPrice: number) => {
    if (!Number.isFinite(nextPrice) || nextPrice < 0) return;
    setCart((prev) =>
      prev.map((item) =>
        item.productId === productId ? { ...item, unitPrice: nextPrice } : item,
      ),
    );
  }, []);

  const removeCartItem = useCallback((productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  }, []);

  const walkIn = !selectedCustomer && !(isNewCustomerMode && newCustomerName.trim());
  const checkoutMethod = walkIn && paymentMethod === 'CREDIT' ? 'CASH' : paymentMethod;
  const totals = useMemo(() => {
    const parsedPaid = walkIn || customPaidInput.trim() === '' ? null : Number(customPaidInput);
    return calculateMobileCartTotals({
      items: cart,
      discountType,
      discountValue: Number(discountInput) || 0,
      paymentMethod: checkoutMethod,
      previousBalance: selectedCustomer?.balance || 0,
      customAmountPaid: parsedPaid,
    });
  }, [cart, discountType, discountInput, checkoutMethod, selectedCustomer, customPaidInput, walkIn]);

  const balance = useInvoiceBalance(totals.previousBalance, totals.netTotal, totals.amountPaid, isAr);
  const checkout = useSaleCheckout(locale, checkoutMethod, totals.amountPaid, balance);
  const dirty = !!(cart.length || selectedCustomer || newCustomerName || newCustomerPhone || newCustomerGov ||
    newCustomerAddress || checkout.tender || customPaidInput || discountInput);
  const confirmDiscard = useUnsavedChanges(dirty && !completedInvoice, locale);
  const { reset: resetBalance } = balance;
  const resetOrderDraft = useCallback(() => {
    resetBalance();
    setCart([]);
    setDiscountInput('');
    setCustomPaidInput('');
    setPaymentMethod('CASH');
    setSelectedCustomer(null);
    setCustomerQuery('');
    setCustomerResults([]);
    setIsNewCustomerMode(false);
    setNewCustomerName('');
    setNewCustomerPhone('');
    setNewCustomerGov('');
    setNewCustomerAddress('');
    setCheckoutOpen(false);
  }, [resetBalance]);

  const handleClearCart = () => {
    if (!confirmDiscard()) return;
    checkout.reset();
    resetOrderDraft();
    showToast(isAr ? 'تم تفريغ السلة.' : 'Cart cleared.', 'info');
  };

  const handleConfirmSale = async (paymentConfirmed = false) => {
    if (cart.length === 0 || checkout.saving || checkout.invalid || completedInvoice) return;
    if (walkIn && !paymentConfirmed && !checkout.uncertain) {
      setConfirmWalkIn(true);
      return;
    }
    setConfirmWalkIn(false);
    const buyer = buildSaleBuyerInfo({
      selectedCustomer,
      isNewCustomerMode,
      newCustomerName,
      newCustomerPhone,
      newCustomerGov,
      newCustomerAddress,
    });
    const invoice = await checkout.submit({
      sellerId: user?.id,
      items: cart.map(item => ({
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: totals.effectiveUnitPrices[item.productId] ?? item.unitPrice,
      })),
      method: checkoutMethod,
      buyer,
      amountPaid: totals.amountPaid,
      customerId: selectedCustomer?.id,
      balanceCorrection: balance.correction,
      balanceReason: balance.balanceReason,
    });
    if (!invoice) return;

    setCompletedInvoice({
      id: invoice.id,
      totalAmount: Number(invoice.totalAmount),
      paymentMethod: checkoutMethod,
      customerName: buyer?.customerName ?? (isAr ? 'عميل نقدي' : 'Walk-in Customer'),
      amountPaid: Number(invoice.amountPaid),
      currentBalance: Number(invoice.currentBalance),
      change: checkout.change,
    });
    invalidatePosSaleCaches();
    checkout.reset();
    resetOrderDraft();
    showToast(
      isAr ? 'تم تسجيل الأوردر وخصم المخزون بنجاح.' : 'Order completed successfully.',
      'success',
    );
    void refreshPosData();
  };

  const handleNewCustomerField = useCallback(
    (field: NewCustomerField, val: string) => {
      const setters = {
        name: setNewCustomerName,
        phone: setNewCustomerPhone,
        gov: setNewCustomerGov,
        address: setNewCustomerAddress,
      };
      if (field === 'name' || field === 'phone') resetBalance();
      setters[field](val);
    },
    [resetBalance],
  );

  const customerPickerProps = useMemo(
    () => ({
      selectedCustomer,
      isNewCustomerMode,
      newCustomerName,
      newCustomerPhone,
      newCustomerGov,
      newCustomerAddress,
      customerQuery,
      customerResults,
      searchingCustomers,
      onToggleMode: () => {
        resetBalance();
        setSelectedCustomer(null);
        setIsNewCustomerMode((prev) => !prev);
      },
      onClearCustomer: () => { resetBalance(); setSelectedCustomer(null); },
      onSelectCustomer: (c: CustomerOption) => {
        resetBalance();
        setSelectedCustomer(c);
        setCustomerQuery('');
        setCustomerResults([]);
      },
      onNewCustomerField: handleNewCustomerField,
      onCustomerQueryChange: handleCustomerQueryChange,
    }),
    [
      selectedCustomer,
      isNewCustomerMode,
      newCustomerName,
      newCustomerPhone,
      newCustomerGov,
      newCustomerAddress,
      customerQuery,
      customerResults,
      searchingCustomers,
      resetBalance,
      handleNewCustomerField,
      handleCustomerQueryChange,
    ],
  );

  const userDisplayName = user?.name ?? user?.username ?? (isAr ? 'المستخدم الحالي' : 'Signed-in user');
  const userRole = user?.role ?? (isAr ? 'ثابت' : 'Locked');

  return (
    <div className={clsx('space-y-4', cart.length > 0 ? 'pb-24' : 'pb-4')}>
      <div className="flex items-center gap-2">
        <SearchInput
          variant="mobile"
          value={search}
          onChange={handleSearchChange}
          placeholder={isAr ? 'ابحث باسم الصنف أو الكود SKU...' : 'Search product by name or SKU...'}
          ariaLabel={isAr ? 'بحث في الأصناف' : 'Search products'}
          clearLabel={isAr ? 'مسح البحث' : 'Clear search'}
          className="flex-1"
        />
        <button
          type="button"
          onClick={() => void refreshPosData()}
          disabled={refreshing}
          aria-label={isAr ? 'تحديث الأصناف' : 'Refresh catalog'}
          className="min-h-[48px] min-w-[48px] rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-neutral-600 dark:text-neutral-300 shrink-0"
        >
          <RotateCw size={18} className={refreshing ? 'animate-spin' : ''} />
        </button>
      </div>

      <PosFilterBar
        inStockOnly={inStockOnly}
        selectedCategory={selectedCategory}
        productsCount={products.length}
        categories={categories}
        isAr={isAr}
        onToggleInStock={() => {
          setInStockOnly((v) => !v);
          setVisibleCount(40);
        }}
        onSelectCategory={(catId) => {
          setSelectedCategory(catId);
          setVisibleCount(40);
        }}
      />

      <PosProductGrid
        loading={loading}
        filteredProducts={filteredProducts}
        visibleCount={visibleCount}
        cartQtyMap={cartQtyMap}
        favorites={favorites}
        isAr={isAr}
        locale={locale}
        onResetFilters={() => {
          setSearch('');
          setSelectedCategory('ALL');
          setInStockOnly(false);
          setVisibleCount(40);
        }}
        onAdd={addOrIncrement}
        onDecrement={decrementOrRemove}
        onLoadMore={() => setVisibleCount((prev) => prev + 40)}
      />

      {cart.length > 0 && (
        <PosFloatingCartBar
          cartLength={cart.length}
          itemCount={totals.itemCount}
          netTotal={totals.netTotal}
          isAr={isAr}
          locale={locale}
          onClearCart={handleClearCart}
          onOpenCheckout={() => setCheckoutOpen(true)}
        />
      )}

      <PosCheckoutSheet
        balance={balance}
        open={checkoutOpen}
        cart={cart}
        productMap={productMap}
        totals={{ ...totals, previousBalance: balance.previous, currentBalance: balance.current }}
        checkout={checkout}
        walkIn={walkIn}
        paymentMethod={checkoutMethod}
        discountType={discountType}
        discountInput={discountInput}
        customPaidInput={customPaidInput}
        customerPickerProps={customerPickerProps}
        userDisplayName={userDisplayName}
        userRole={userRole}
        isAr={isAr}
        locale={locale}
        onClose={() => { if (!checkout.locked) setCheckoutOpen(false); }}
        onClearCart={handleClearCart}
        onDecrement={decrementOrRemove}
        onIncrementByProduct={addOrIncrement}
        onUpdateUnitPrice={updateCartUnitPrice}
        onRemoveItem={removeCartItem}
        onSelectPaymentMethod={(m) => {
          checkout.setTender('');
          setPaymentMethod(m);
          setCustomPaidInput('');
        }}
        onToggleDiscountType={() =>
          setDiscountType((prev) => (prev === 'FIXED' ? 'PERCENTAGE' : 'FIXED'))
        }
        onDiscountInputChange={setDiscountInput}
        onCustomPaidChange={setCustomPaidInput}
        onConfirmSale={() => void handleConfirmSale()}
      />

      {confirmWalkIn && (
        <WalkInPaymentDialog
          total={totals.netTotal}
          locale={locale}
          onBack={() => setConfirmWalkIn(false)}
          onConfirm={() => void handleConfirmSale(true)}
        />
      )}

      <PosOrderSuccessSheet
        completedInvoice={completedInvoice}
        isAr={isAr}
        locale={locale}
        onClose={() => setCompletedInvoice(null)}
      />
    </div>
  );
}
