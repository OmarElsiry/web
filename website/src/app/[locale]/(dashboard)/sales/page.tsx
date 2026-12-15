'use client';

import { useState, useEffect, useRef, useMemo, useDeferredValue } from 'react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { roundMoney } from '@/lib/mobile-erp';
import { normalizeSearch } from '@/lib/customer-search';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import {
  BalanceAdjustment,
  CashTender,
  CheckoutStatus,
  FavoriteButton,
  useFavorites,
  useSaleCheckout,
} from '@/components/sales/CheckoutTools';
import WalkInPaymentDialog from '@/components/sales/WalkInPaymentDialog';
import {
  Loader2,
  Settings2,
  X,
  ChevronDown,
  ChevronUp,
  Printer,
  Check,
  Plus,
  AlertCircle,
  ShoppingBag,
  Lock,
} from 'lucide-react';
import { salePayment, useInvoiceBalance } from '@/lib/use-invoice-balance';
import { getProducts } from '@/app/actions/sales';
import { searchCustomers } from '@/app/actions/customers';
import { getCurrentUser } from '@/app/actions/permissions';
import clsx from 'clsx';
import { tafqeet } from '@/lib/tafqeet';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';

const QuickWizard = dynamic(() => import('@/components/sales/QuickWizard'), {
  ssr: false,
});

interface Product {
  id: string;
  name: string;
  sku: string;
  baseSellingPrice: number;
  categoryId: string;
  stock: number;
}

interface CartItem {
  id: string;
  product: Product;
  nameOverride: string;
  unitOverride: string;
  codeOverride: string;
  quantity: number;
  priceOverride: number;
  discountPercent: number | '';
  discountValue: number | '';
}

interface CustomerSearch {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  type: string;
  balance?: number;
  governorate?: string | null;
}

type PaymentMethodType = 'CASH' | 'CREDIT' | 'INSTAPAY';

interface PrintDefaults {
  showWarehouse: boolean;
  showCustomerCode: boolean;
  showCity: boolean;
  showAddress: boolean;
  showPhone1: boolean;
  showItemCode: boolean;
  showUnit: boolean;
  sequenceId: string;
  warehouseName: string;
}

function readSavedPrintDefaults(): PrintDefaults {
  const base: PrintDefaults = {
    showWarehouse: false,
    showCustomerCode: true,
    showCity: true,
    showAddress: true,
    showPhone1: true,
    showItemCode: true,
    showUnit: true,
    sequenceId: '',
    warehouseName: '',
  };
  if (typeof window === 'undefined') return base;
  const raw = window.localStorage.getItem('sales_print_defaults');
  if (!raw) return base;
  try {
    const d = JSON.parse(raw) as Partial<PrintDefaults>;
    return {
      showWarehouse: d.showWarehouse ?? base.showWarehouse,
      showCustomerCode: d.showCustomerCode ?? base.showCustomerCode,
      showCity: d.showCity ?? base.showCity,
      showAddress: d.showAddress ?? base.showAddress,
      showPhone1: d.showPhone1 ?? base.showPhone1,
      showItemCode: d.showItemCode ?? base.showItemCode,
      showUnit: d.showUnit ?? base.showUnit,
      sequenceId: d.sequenceId ?? base.sequenceId,
      warehouseName: d.warehouseName ?? base.warehouseName,
    };
  } catch (err) {
    console.warn('Failed to parse sales_print_defaults', err);
    return base;
  }
}

function readSavedHistory(): Record<string, string[]> {
  if (typeof window === 'undefined') return {};
  const raw = window.localStorage.getItem('sales_autocomplete_history');
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, string[]>;
  } catch (err) {
    console.warn('Failed to parse sales_autocomplete_history', err);
    return {};
  }
}

function generateRandomCustomerCode(): string {
  return typeof window !== 'undefined' ? Math.floor(10000 + Math.random() * 90000).toString() : '';
}

export default function SalesPage() {
  const locale = useLocale();
  const pos = useTranslations('PosEditor');
  const localize = (ar: string, en: string) => (locale.startsWith('ar') ? ar : en);
  const [initialDefaults] = useState<PrintDefaults>(() => readSavedPrintDefaults());

  const [loading, setLoading] = useState(true);
  const isAr = locale.startsWith('ar');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const [confirmWalkIn, setConfirmWalkIn] = useState(false);
  const [savedTotals, setSavedTotals] = useState<{
    totalAmount: number;
    previousBalance: number;
    amountPaid: number;
    currentBalance: number;
  } | null>(null);
  const [showSettings, setShowSettings] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );

  // Responsive / View Mode State
  const [activeView, setActiveView] = useState<'auto' | 'quick' | 'full'>('auto');
  const [isMobileScreen, setIsMobileScreen] = useState(false);

  // Sidebar Toggles
  const [showWarehouse, setShowWarehouse] = useState(initialDefaults.showWarehouse);
  const [showCustomerCode, setShowCustomerCode] = useState(initialDefaults.showCustomerCode);
  const [showCity, setShowCity] = useState(initialDefaults.showCity);
  const [showAddress, setShowAddress] = useState(initialDefaults.showAddress);
  const [showPhone1, setShowPhone1] = useState(initialDefaults.showPhone1);
  const showPhone2 = false;
  const [showItemCode, setShowItemCode] = useState(initialDefaults.showItemCode);
  const [showUnit, setShowUnit] = useState(initialDefaults.showUnit);
  const showDiscountPercent = false;
  const showDiscountValue = false;

  // Sidebar Editable Info
  const [sequenceId, setSequenceId] = useState(initialDefaults.sequenceId);
  const [warehouseName, setWarehouseName] = useState(initialDefaults.warehouseName);

  // Customer Info
  const [customerName, setCustomerName] = useState('');
  const [customerCode, setCustomerCode] = useState(() => generateRandomCustomerCode());

  // Autocomplete History
  const [history, setHistory] = useState<Record<string, string[]>>(() => readSavedHistory());

  function saveDefaults() {
    const defaults = {
      showWarehouse,
      showCustomerCode,
      showCity,
      showAddress,
      showPhone1,
      showPhone2,
      showItemCode,
      showUnit,
      showDiscountPercent,
      showDiscountValue,
      sequenceId,
      warehouseName,
    };
    localStorage.setItem('sales_print_defaults', JSON.stringify(defaults));
    setNotice(pos('defaultsSaved'));
    setTimeout(() => setNotice(null), 3000);
  }

  const updateHistory = (key: string, val: string) => {
    if (!val) return;
    setHistory((prev) => {
      const arr = prev[key] || [];
      if (!arr.includes(val)) {
        const newArr = [val, ...arr].slice(0, 10);
        const next = { ...prev, [key]: newArr };
        localStorage.setItem('sales_autocomplete_history', JSON.stringify(next));
        return next;
      }
      return prev;
    });
  };
  const [city, setCity] = useState('دمياط الجديدة');
  const [address, setAddress] = useState('');
  const [phone1, setPhone1] = useState('');
  const [phone2, setPhone2] = useState('');

  // Customer Search State
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<CustomerSearch[]>([]);
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState(false);
  const customerSearchRef = useRef<HTMLDivElement>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const searchVersion = useRef(0);

  // Signed-in Seller Info (permanently locked to active user)
  const [signedInUser, setSignedInUser] = useState<{
    id: string;
    name: string | null;
    username: string;
    role: string;
  } | null>(null);
  const employeeName = signedInUser?.name || signedInUser?.username || '';
  const employeeRole = signedInUser?.role || '';

  // Cart Items & Product Search
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [products, setProducts] = useState<Product[]>([]);
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const productSearchRef = useRef<HTMLTableCellElement>(null);

  // Payment info
  const [previousBalance, setPreviousBalance] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('CASH');
  const [amountPaid, setAmountPaid] = useState<number | ''>('');

  // Date
  const formattedDate = useMemo(
    () =>
      new Date().toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-EG', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    [locale],
  );

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([getProducts(), getCurrentUser()]).then(([prodsRes, userRes]) => {
      if (cancelled) return;
      const prods = prodsRes.status === 'fulfilled' && Array.isArray(prodsRes.value) ? prodsRes.value : [];
      const user = userRes.status === 'fulfilled' ? userRes.value : null;
      setProducts(prods);
      if (user) {
        setSignedInUser({
          id: user.id,
          name: user.name,
          username: user.username,
          role: user.role,
        });
      }
      setLoading(false);
    });

    const checkScreen = () => {
      const w = window.innerWidth;
      setIsMobileScreen(w < 768);
    };
    checkScreen();
    // Choose the initial layout once. Resizing must never unmount an in-progress sale.

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (productSearchRef.current && !productSearchRef.current.contains(target)) {
        setShowProductDropdown(false);
      }
      if (customerSearchRef.current && !customerSearchRef.current.contains(target)) {
        setShowCustomerSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      cancelled = true;
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Derived values
  const { totalQty, invoiceTotal } = useMemo(() => {
    let qtySum = 0;
    let totalSum = 0;
    for (const item of cart) {
      const qty = item.quantity || 0;
      const price = item.priceOverride || 0;
      const disc = Number(item.discountValue) || 0;
      qtySum += qty;
      totalSum += roundMoney(price * qty - disc);
    }
    return { totalQty: qtySum, invoiceTotal: roundMoney(totalSum) };
  }, [cart]);

  const walkIn = !selectedCustomerId && !customerName.trim();
  const { checkoutMethod, checkoutPaid: draftPaid } = salePayment(walkIn, paymentMethod, amountPaid, invoiceTotal);
  const balance = useInvoiceBalance(previousBalance, invoiceTotal, draftPaid, isAr);
  const checkout = useSaleCheckout(locale, checkoutMethod, draftPaid, balance);
  const processing = checkout.locked;
  const favorites = useFavorites(signedInUser?.id);
  const dirty = !!(cart.length || customerName || phone1 || address || checkout.tender || amountPaid !== '');
  const confirmDiscard = useUnsavedChanges(dirty, locale, showSuccess);

  // Handlers
  function handleCustomerNameChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    const version = ++searchVersion.current;
    setSearchResults([]);
    if (selectedCustomerId) {
      setPhone1('');
      setAddress('');
      setCity('');
    }
    setCustomerName(val);
    setSelectedCustomerId(null); // Clear selected if they type
    balance.reset();
    setPreviousBalance(0);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    if (val.length < 2) {
      setSearchResults([]);
      setShowCustomerSuggestions(false);
      return;
    }

    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await searchCustomers(val);
        if (version !== searchVersion.current) return;
        setSearchResults(results);
        setShowCustomerSuggestions(results.length > 0);
      } catch {
        if (version !== searchVersion.current) return;
        setSearchResults([]);
        setShowCustomerSuggestions(false);
      }
    }, 300);
  }

  const selectCustomer = (cust: CustomerSearch) => {
    searchVersion.current++;
    setCustomerName(cust.name);
    setSelectedCustomerId(cust.id);
    setPhone1(cust.phone || '');
    setAddress(cust.address || '');
    setCity(cust.governorate || '');
    balance.reset();
    setPreviousBalance(Number(cust.balance) || 0);
    setShowCustomerSuggestions(false);
  };

  const filteredProducts = useMemo(() => {
    if (!deferredSearchQuery) return [];
    const lowerQuery = normalizeSearch(deferredSearchQuery);
    return products
      .filter(
        (p) =>
          p.stock > 0 &&
          (normalizeSearch(p.name).includes(lowerQuery) || normalizeSearch(p.sku).includes(lowerQuery)),
      )
      .slice(0, 10);
  }, [products, deferredSearchQuery]);

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const currentInCart = prev
        .filter((item) => item.product.id === product.id)
        .reduce((sum, item) => sum + item.quantity, 0);
      if (currentInCart >= product.stock) {
        setError(pos('stockLimit', { name: product.name, stock: product.stock }));
        setTimeout(() => setError(null), 3000);
        return prev;
      }

      // Generate a unique ID for the row so we can have multiple rows of same product if needed,
      // though usually we just bump qty. Let's just bump qty if exact match, or add new if not.
      const existingIdx = prev.findIndex((item) => item.product.id === product.id);
      if (existingIdx >= 0) {
        const newCart = [...prev];
        newCart[existingIdx] = { ...newCart[existingIdx], quantity: newCart[existingIdx].quantity + 1 };
        return newCart;
      }

      return [
        ...prev,
        {
          id: crypto.randomUUID(),
          product,
          codeOverride: product.sku,
          nameOverride: product.name,
          unitOverride: localize('قطعة', 'Piece'),
          quantity: 1,
          priceOverride: product.baseSellingPrice,
          discountPercent: '',
          discountValue: '',
        },
      ];
    });
    setSearchQuery('');
    setShowProductDropdown(false);
  };

  const updateItem = (id: string, updates: Partial<CartItem>) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;

        const newItem = { ...item, ...updates };

        // Stock check
        if (updates.quantity !== undefined && updates.quantity > item.product.stock) {
          setError(pos('stockLimit', { name: item.product.name, stock: item.product.stock }));
          setTimeout(() => setError(null), 3000);
          newItem.quantity = item.product.stock;
        }

        // Auto calculate discount value if percent changed
        if (updates.discountPercent !== undefined && updates.discountPercent !== '') {
          newItem.discountValue =
            newItem.priceOverride * newItem.quantity * (Number(updates.discountPercent) / 100);
        }

        return newItem;
      }),
    );
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const handleCheckoutAndPrint = async (paymentConfirmed = false) => {
    if (cart.length === 0 || checkout.saving || checkout.invalid || showSuccess) return;
    if (walkIn && !paymentConfirmed) {
      setConfirmWalkIn(true);
      return;
    }

    setConfirmWalkIn(false);
    setError(null);

    try {
      const invalidItem = cart.find((item) => !item.quantity || item.quantity <= 0);
      if (invalidItem) {
        setError(pos('invalidQuantity', { name: invalidItem.nameOverride }));
        return;
      }

      const itemsToProcess = cart.map((item) => ({
        productId: item.product.id,
        quantity: item.quantity,
        unitPrice:
          item.quantity > 0
            ? item.priceOverride - (Number(item.discountValue) || 0) / item.quantity
            : item.priceOverride,
      }));

      const buyerInfo = {
        customerName,
        customerPhone: phone1,
        customerAddress: address,
      };

      const invoice = await checkout.submit({
        sellerId: signedInUser?.id,
        method: checkoutMethod,
        items: itemsToProcess,
        buyer: buyerInfo,
        amountPaid: draftPaid,
        customerId: selectedCustomerId || undefined,
        balanceCorrection: balance.correction,
        balanceReason: balance.balanceReason,
      });

      if (invoice) {
        setSavedTotals(invoice);
        setShowSuccess(true);
        mobileCache.invalidateTags([
          MOBILE_CACHE_TAGS.DASHBOARD,
          MOBILE_CACHE_TAGS.INVOICES,
          MOBILE_CACHE_TAGS.PRODUCTS,
          MOBILE_CACHE_TAGS.INVENTORY,
          MOBILE_CACHE_TAGS.CUSTOMERS,
          MOBILE_CACHE_TAGS.DEBTS,
          MOBILE_CACHE_TAGS.ANALYTICS,
          MOBILE_CACHE_TAGS.PROFITS,
          MOBILE_CACHE_TAGS.STAFF,
          MOBILE_CACHE_TAGS.LOGS,
        ]);

        updateHistory('warehouseName', warehouseName);
        updateHistory('city', city);
        updateHistory('address', address);

        // Set sequence ID to the actual invoice ID for the printout
        setSequenceId(parseInt(invoice.id.slice(-4), 16).toString());

        // Wait for state to update, then print, then clear
        setTimeout(() => {
          window.print();

          // Clear after print dialog closes (approximate)
          setTimeout(() => {
            setShowSuccess(false);
            setSavedTotals(null);
            setCart([]);
            setCustomerName('');
            setSelectedCustomerId(null);
            setPhone1('');
            setPhone2('');
            setAddress('');

            const savedDefaults = localStorage.getItem('sales_print_defaults');
            if (savedDefaults) {
              try {
                const d = JSON.parse(savedDefaults);
                setSequenceId(d.sequenceId || '');
              } catch {
                setSequenceId('');
              }
            } else {
              setSequenceId('');
            }

            setCustomerCode(Math.floor(10000 + Math.random() * 90000).toString());
            setAmountPaid('');
            checkout.reset();
            balance.reset();
            setPreviousBalance(0);
            getProducts()
              .then(setProducts)
              .catch(() => undefined);
          }, 1000);
        }, 500);
      }
    } catch (err) {
      console.error(err);
      setError(
        isAr ? 'تعذر تجهيز الفاتورة. راجع سجل الفواتير.' : 'Could not prepare the receipt. Check invoice history.',
      );
    }
  };

  if (loading) {
    return (
      <div className="flex h-[70vh] items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-primary">
          <Loader2 className="animate-spin" size={36} />
          <p className="font-bold text-foreground">{pos('loading')}</p>
        </div>
      </div>
    );
  }

  const showQuickView = activeView === 'quick' || (activeView === 'auto' && isMobileScreen);

  if (showQuickView) {
    function handleSetActiveView() {
      return setActiveView('full');
    }
    return <QuickWizard onSwitchMode={handleSetActiveView} />;
  }

  function triggerCheckoutAndPrint() {
    return void handleCheckoutAndPrint(true);
  }
  function discardDraft() {
    if (!confirmDiscard()) return;
    setCart([]);
    setCustomerName('');
    setSelectedCustomerId(null);
    setAddress('');
    setPhone1('');
    setAmountPaid('');
    setPreviousBalance(0);
    setPaymentMethod('CASH');
    balance.reset();
    checkout.reset();
    setActiveView('quick');
  }
  function handleSetShowSettings() {
    return setShowSettings(!showSettings);
  }
  function handleSetSequenceId(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setSequenceId(e.target.value);
  }
  function handleSetShowWarehouse(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setShowWarehouse(e.target.checked);
  }
  function handleSetWarehouseName(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setWarehouseName(e.target.value);
  }
  function handleSetShowCustomerCode(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setShowCustomerCode(e.target.checked);
  }
  function handleSetCustomerCode(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setCustomerCode(e.target.value);
  }
  function handleSetShowCity(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setShowCity(e.target.checked);
  }
  function handleSetCity(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setCity(e.target.value);
  }
  function handleSetShowAddress(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setShowAddress(e.target.checked);
  }
  function handleSetAddress(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setAddress(e.target.value);
  }
  function handleSetShowPhone1(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setShowPhone1(e.target.checked);
  }
  function handleSetPhone1(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setPhone1(e.target.value);
  }
  function handleSetShowItemCode(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setShowItemCode(e.target.checked);
  }
  function handleSetShowUnit(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setShowUnit(e.target.checked);
  }
  function triggerCheckoutAndPrint3() {
    return void handleCheckoutAndPrint();
  }
  function handleSetShowCustomerSuggestions() {
    return setShowCustomerSuggestions(true);
  }
  function handleSetPhone2(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setPhone2(e.target.value);
  }
  function focusProductSearch() {
    return productSearchRef.current?.querySelector('input')?.focus();
  }
  function handleSetSearchQuery(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    setSearchQuery(e.target.value);
    setShowProductDropdown(true);
  }
  function handleSetShowProductDropdown() {
    return setShowProductDropdown(true);
  }
  function handleEditPrevious(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return balance?.editPrevious(e.target.value);
  }
  function handleInputFocus3(e: React.FocusEvent<HTMLInputElement, Element>) {
    return e.target.select();
  }
  function handleSelectChange(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    const m = e.target.value as PaymentMethodType;
    checkout.setTender('');
    setPaymentMethod(m);
    setAmountPaid('');
  }
  function handleSetAmountPaid(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setAmountPaid(e.target.value === '' ? '' : Number(e.target.value));
  }
  function handleEditCurrent(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return balance?.editCurrent(e.target.value);
  }
  function handleSetConfirmWalkIn() {
    return setConfirmWalkIn(false);
  }
  return (
    <>
      {checkout.locked && (
        <div className="fixed inset-0 z-[210] grid place-items-center bg-black/50 p-4 print:hidden">
          <div className="max-w-sm rounded-xl bg-card p-4 text-foreground">
            <CheckoutStatus checkout={checkout} onRetry={triggerCheckoutAndPrint} />
          </div>
        </div>
      )}
      <div
        inert={checkout.locked}
        className="bg-background flex flex-col lg:flex-row print:block rounded-2xl overflow-hidden border border-border max-w-full"
        dir={localize('rtl', 'ltr')}
        data-print-invoice-wrapper
      >
        <datalist id="warehouse-history">
          {history.warehouseName?.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        <datalist id="city-history">
          {history.city?.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        <datalist id="address-history">
          {history.address?.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        <datalist id="employeeId-history">
          {history.employeeId?.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        <datalist id="employeeName-history">
          {history.employeeName?.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        {/* Print Styles Injection */}
        <style jsx global>{`
          @media print {
            @page {
              size: A4;
              margin: 10mm;
            }
            body {
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
              background: white !important;
              margin: 0 !important;
              padding: 0 !important;
            }
            /* Hide dashboard layout chrome */
            header,
            footer,
            nav,
            aside {
              display: none !important;
            }
            .print-hidden {
              display: none !important;
            }

            /* Reset ALL ancestor containers from root down to the invoice */
            body > div,
            #__next,
            #__next > div,
            #__next > div > div,
            #__next > div > div > div,
            main,
            main > div {
              display: block !important;
              width: 100% !important;
              height: auto !important;
              overflow: visible !important;
              padding: 0 !important;
              margin: 0 !important;
              max-width: none !important;
              min-height: auto !important;
              position: static !important;
              background: white !important;
              border: none !important;
              box-shadow: none !important;
            }

            /* The print page wrapper */
            [data-print-invoice-wrapper] {
              display: block !important;
              min-height: auto !important;
              background: white !important;
              padding: 0 !important;
            }

            /* The scrollable area around the paper */
            [data-print-paper-area] {
              padding: 0 !important;
              overflow: visible !important;
              background: white !important;
            }

            /* The A4 paper itself */
            [data-print-paper] {
              box-shadow: none !important;
              border: none !important;
              border-radius: 0 !important;
              margin: 0 !important;
              padding: 10mm !important;
              max-width: 100% !important;
              width: 100% !important;
              min-height: auto !important;
            }

            /* Force footer totals to display side by side */
            [data-print-footer] {
              display: flex !important;
              flex-direction: row !important;
              gap: 1.5rem !important;
            }

            /* Force financial box width */
            [data-print-financials] {
              width: 18rem !important;
              flex-shrink: 0 !important;
            }

            /* Force customer info grid to be multi-column */
            [data-print-customer-grid] {
              display: grid !important;
              grid-template-columns: repeat(12, minmax(0, 1fr)) !important;
            }
            [data-print-col-6] {
              grid-column: span 6 / span 6 !important;
            }
            [data-print-col-3] {
              grid-column: span 3 / span 3 !important;
            }

            /* Preserve background colors */
            [data-print-paper] * {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }

            /* Hide placeholder text and remove borders of inputs when printing */
            input::placeholder {
              color: transparent !important;
            }
            .print-appearance-none {
              appearance: none !important;
            }
            .print-hide-spinners::-webkit-inner-spin-button,
            .print-hide-spinners::-webkit-outer-spin-button {
              -webkit-appearance: none;
              margin: 0;
            }
          }
        `}</style>

        {error && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[200] p-4 bg-red-600 border border-red-500/20 rounded-2xl text-white text-sm font-bold flex items-center gap-3 zone-fade-in shadow-md print-hidden">
            <AlertCircle size={20} className="shrink-0" />
            {error}
          </div>
        )}

        {notice && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[200] p-4 bg-green-700 border border-green-500/20 rounded-2xl text-white text-sm font-bold flex items-center gap-3 zone-fade-in shadow-md print-hidden">
            <Check size={20} className="shrink-0" />
            {notice}
          </div>
        )}

        {/* --- SETTINGS SIDEBAR (Hidden on Print) --- */}
        <div
          className={`print-hidden bg-card border-b lg:border-b-0 lg:border-e border-border transition-[width] duration-200 flex flex-col z-10 shrink-0 ${showSettings ? 'w-full lg:w-64 xl:w-72 h-auto lg:max-h-[calc(100dvh-8rem)] lg:sticky lg:top-0' : 'w-full lg:w-14 h-auto lg:sticky lg:top-0'}`}
        >
          <div className="p-3 sm:p-4 border-b border-border flex items-center justify-between gap-2 bg-primary/5">
            {showSettings && (
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold text-sm text-foreground flex items-center gap-1.5">
                    <Settings2 size={16} className="text-primary shrink-0" />{' '}
                    {localize('فاتورة بيع جديدة', 'New sale')}
                  </h2>
                  <button
                    type="button"
                    onClick={discardDraft}
                    className="px-2.5 py-1 border border-border bg-card hover:bg-accent text-foreground rounded-lg text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ShoppingBag size={12} />
                    <span>{pos('quickSale')}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={saveDefaults}
                  className="text-sm text-primary font-semibold hover:underline self-start"
                >
                  {pos('saveDefaults')}
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleSetShowSettings}
              className="inline-flex items-center justify-center min-h-11 min-w-11 border border-border bg-secondary p-2 hover:bg-primary/10 rounded-lg text-primary transition-colors mx-auto lg:mx-0"
              title={showSettings ? pos('hide') : pos('show')}
            >
              {showSettings ? (
                <X size={20} className="hidden lg:block" />
              ) : (
                <Settings2 size={20} className="hidden lg:block" />
              )}
              <span className="lg:hidden text-xs sm:text-sm font-bold flex items-center gap-1.5">
                {showSettings ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                {showSettings ? pos('hideSettings') : pos('settings')}
              </span>
            </button>
          </div>

          {showSettings && (
            <div className="p-4 min-h-0 overflow-y-auto flex-1 space-y-2">
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-foreground">{pos('salesperson')}</h3>
                <div className="w-full px-3 py-2.5 rounded-xl bg-secondary/70 border border-border flex items-center justify-between gap-2 select-none">
                  <span className="text-sm font-bold text-foreground wrap-anywhere">
                    {employeeName || pos('currentUser')}
                  </span>
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground shrink-0">
                    <Lock size={12} />
                    <span>{employeeRole || pos('fixed')}</span>
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-bold text-foreground">{pos('invoiceDetails')}</h3>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">{pos('reference')}</label>
                  <input
                    type="text"
                    aria-label={pos('reference')}
                    value={sequenceId}
                    onChange={handleSetSequenceId}
                    className="w-full text-sm p-2 border border-border rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none bg-background text-foreground"
                  />
                </div>
                <div className="flex gap-2 items-center">
                  <input
                    type="checkbox"
                    checked={showWarehouse}
                    onChange={handleSetShowWarehouse}
                    className="rounded border-border accent-primary size-5 shrink-0"
                    title={pos('visible')}
                  />
                  <div className="flex-1">
                    <label className="block text-sm font-medium text-foreground mb-1">{pos('warehouse')}</label>
                    <input
                      type="text"
                      list="warehouse-history"
                      aria-label={pos('warehouse')}
                      value={warehouseName}
                      onChange={handleSetWarehouseName}
                      className="w-full text-sm p-2 border border-border rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none bg-background text-foreground"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-border pt-2 space-y-2">
                <h3 className="text-sm font-bold text-foreground">{pos('customerDetails')}</h3>
                <div className="flex gap-2 items-center">
                  <input
                    type="checkbox"
                    checked={showCustomerCode}
                    onChange={handleSetShowCustomerCode}
                    className="rounded border-border accent-primary size-5 shrink-0"
                    title={pos('visible')}
                  />
                  <div className="flex-1">
                    <label className="block text-sm font-medium text-foreground mb-1">{pos('customerCode')}</label>
                    <input
                      type="text"
                      aria-label={pos('customerCode')}
                      value={customerCode}
                      onChange={handleSetCustomerCode}
                      className="w-full text-sm p-2 border border-border rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none bg-background text-foreground"
                    />
                  </div>
                </div>
                <div className="flex gap-2 items-center mb-2">
                  <input
                    type="checkbox"
                    checked={showCity}
                    onChange={handleSetShowCity}
                    className="rounded border-border accent-primary size-5 shrink-0"
                    title={pos('visible')}
                  />
                  <div className="flex-1 min-w-0">
                    <label className="block text-sm font-medium text-foreground mb-1">{pos('city')}</label>
                    <input
                      type="text"
                      list="city-history"
                      aria-label={pos('city')}
                      value={city}
                      onChange={handleSetCity}
                      className="w-full text-sm p-2 border border-border rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none bg-background text-foreground"
                    />
                  </div>
                </div>
                <div className="flex gap-2 items-center">
                  <input
                    type="checkbox"
                    checked={showAddress}
                    onChange={handleSetShowAddress}
                    className="rounded border-border accent-primary size-5 shrink-0"
                    title={pos('visible')}
                  />
                  <div className="flex-1">
                    <label className="block text-sm font-medium text-foreground mb-1">{pos('address')}</label>
                    <input
                      type="text"
                      list="address-history"
                      aria-label={pos('address')}
                      value={address}
                      onChange={handleSetAddress}
                      className="w-full text-sm p-2 border border-border rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none bg-background text-foreground"
                    />
                  </div>
                </div>
                <div className="flex gap-2 items-center">
                  <input
                    type="checkbox"
                    checked={showPhone1}
                    onChange={handleSetShowPhone1}
                    className="rounded border-border accent-primary size-5 shrink-0"
                    title={pos('visible')}
                  />
                  <div className="flex-1 min-w-0">
                    <label className="block text-sm font-medium text-foreground mb-1">{pos('phone')}</label>
                    <input
                      type="text"
                      aria-label={pos('phone')}
                      value={phone1}
                      onChange={handleSetPhone1}
                      className="w-full text-sm p-2 border border-border rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none bg-background text-foreground"
                    />
                  </div>
                </div>
              </div>

              <details className="group space-y-2 border-t border-border">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-sm font-semibold text-foreground hover:bg-secondary">
                  {pos('columns')}
                  <ChevronDown size={18} className="group-open:rotate-180" aria-hidden />
                </summary>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex min-h-[44px] items-center gap-2 text-sm text-foreground cursor-pointer hover:bg-secondary p-1.5 rounded-lg transition-colors">
                    <input
                      type="checkbox"
                      checked={showItemCode}
                      onChange={handleSetShowItemCode}
                      className="rounded border-border accent-primary size-5 shrink-0"
                    />
                    <span>{pos('itemCode')}</span>
                  </label>
                  <label className="flex min-h-[44px] items-center gap-2 text-sm text-foreground cursor-pointer hover:bg-secondary p-1.5 rounded-lg transition-colors">
                    <input
                      type="checkbox"
                      checked={showUnit}
                      onChange={handleSetShowUnit}
                      className="rounded border-border accent-primary size-5 shrink-0"
                    />
                    <span>{pos('unit')}</span>
                  </label>
                </div>
              </details>

              <div className="border-t border-border pt-5 pb-6">
                {walkIn && (
                  <p className="mb-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{pos('walkIn')}</p>
                )}
                <div className="mb-3 space-y-2">
                  <CashTender checkout={checkout} total={invoiceTotal} />
                  {!processing && <CheckoutStatus checkout={checkout} onRetry={triggerCheckoutAndPrint} />}
                </div>
              </div>
            </div>
          )}
          {showSettings && (
            <div className="shrink-0 border-t border-border bg-card p-3">
              <button
                type="button"
                onClick={triggerCheckoutAndPrint3}
                disabled={processing || showSuccess || checkout.invalid || cart.length === 0}
                className={clsx(
                  'w-full font-bold py-3.5 px-4 rounded-xl transition-colors flex justify-center items-center gap-2 shadow-sm',
                  cart.length === 0
                    ? 'bg-secondary text-muted-foreground cursor-not-allowed shadow-none'
                    : 'bg-primary hover:bg-primary/90 text-primary-foreground',
                )}
              >
                {processing ? (
                  <Loader2 className="animate-spin" size={20} />
                ) : (
                  <>
                    <Printer size={18} />
                    <span>{pos('issue')}</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* --- INVOICE PAPER --- */}
        <div
          className="flex-1 p-2 sm:p-4 lg:p-5 overflow-y-auto overflow-x-hidden min-w-0 @container"
          data-print-paper-area
        >
          <div
            className="w-full max-w-[210mm] mx-auto bg-white print-shadow-none shadow-md rounded-sm p-2.5 @[480px]:p-4 @[680px]:p-[10mm] print:p-[10mm] min-h-0 @[680px]:min-h-[297mm] border border-gray-200 text-black overflow-hidden"
            data-print-paper
          >
            {/* Header */}
            <div className="grid grid-cols-1 @[640px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] print:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center @[640px]:items-start gap-3 mb-4 @[640px]:mb-6 border-b-2 border-gray-900 pb-3.5 @[640px]:pb-6">
              {/* Company Logo / Name Area */}
              <div className="flex flex-row @[640px]:flex-col items-center @[640px]:items-start justify-between @[640px]:justify-start gap-2 min-w-0">
                <div className="flex items-center @[640px]:flex-col @[640px]:items-start gap-2">
                  <div className="w-10 h-10 @[640px]:w-[68px] @[640px]:h-[68px] @[640px]:mb-1 flex items-center justify-start rounded-full overflow-hidden shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/zone-logo.png" alt="ZONE Logo" className="w-full h-full object-cover" />
                  </div>
                  <h1 className="text-lg @[480px]:text-xl @[640px]:text-3xl font-black text-gray-900 tracking-tight">
                    ZONE
                  </h1>
                </div>
                {showWarehouse && (
                  <div className="@[640px]:mt-2 flex items-center gap-1 min-w-0">
                    <span className="bg-gray-100 text-gray-800 px-2 py-1 rounded font-bold text-[11px] @[480px]:text-xs border border-gray-200 flex items-center gap-1 min-w-0">
                      {pos('warehouseLabel')}{' '}
                      <input
                        aria-label={pos('warehouse')}
                        value={warehouseName}
                        onChange={handleSetWarehouseName}
                        className="bg-transparent outline-none w-20 @[480px]:w-24 min-w-0"
                      />
                    </span>
                  </div>
                )}
              </div>

              {/* Title */}
              <div className="text-center flex flex-col items-center justify-center shrink-0">
                <div className="border-2 @[640px]:border-4 border-gray-900 px-3.5 @[640px]:px-5 py-1 @[640px]:py-1.5 uppercase tracking-wider text-xs @[480px]:text-sm @[640px]:text-lg font-black rounded-lg transform rotate-0 @[640px]:-rotate-2 print:-rotate-2 whitespace-nowrap">
                  {pos('invoiceTitle')}
                </div>
              </div>

              {/* Invoice Meta */}
              <div className="w-full @[640px]:w-auto flex justify-stretch @[640px]:justify-end min-w-0">
                {/* eslint-disable-next-line sonarjs/table-header */}
                <table className="w-full @[640px]:w-auto max-w-full text-[11px] @[480px]:text-xs @[640px]:text-sm border-collapse border border-gray-300 font-medium bg-gray-50">
                  <tbody>
                    <tr>
                      <td className="border border-gray-300 px-2 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold whitespace-nowrap">
                        {pos('number')}
                      </td>
                      <td className="border border-gray-300 px-2 @[640px]:px-3 py-1 text-center font-bold text-xs @[640px]:text-base">
                        <input
                          aria-label={pos('reference')}
                          value={sequenceId}
                          onChange={handleSetSequenceId}
                          className="bg-transparent outline-none w-14 text-center"
                        />
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-gray-300 px-2 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold whitespace-nowrap">
                        {pos('date')}
                      </td>
                      <td
                        suppressHydrationWarning
                        className="border border-gray-300 px-2 @[640px]:px-3 py-1 text-center whitespace-nowrap"
                      >
                        {formattedDate}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-gray-300 px-2 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold whitespace-nowrap">
                        {pos('salesperson')}
                      </td>
                      <td className="border border-gray-300 px-2 @[640px]:px-3 py-1 text-center font-bold text-gray-900 truncate max-w-[140px] @[640px]:max-w-[160px]">
                        {employeeName || '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Customer Info Section (overflow-visible so search suggestions dropdown is never clipped) */}
            <div
              className="mb-4 @[640px]:mb-6 rounded-lg border border-gray-300 overflow-visible bg-gray-50/50 relative"
              ref={customerSearchRef}
            >
              <div className="bg-gray-100 border-b border-gray-300 rounded-t-lg px-3 @[640px]:px-4 py-1.5 @[640px]:py-2 font-bold text-sm @[480px]:text-sm text-gray-800 flex flex-wrap items-center justify-between gap-2">
                <span>{pos('customerDetails')}</span>
                {showCustomerCode && (
                  <div className="text-sm font-mono bg-white px-2 py-0.5 rounded border border-gray-200 flex items-center gap-1">
                    {pos('codeLabel')}{' '}
                    <input
                      aria-label={pos('customerCode')}
                      value={customerCode}
                      onChange={handleSetCustomerCode}
                      className="bg-transparent outline-none w-16 @[480px]:w-20"
                    />
                  </div>
                )}
              </div>
              <div className="p-2.5 @[480px]:p-4">
                <div
                  className="grid grid-cols-12 gap-y-2.5 gap-x-3 @[480px]:gap-y-3 @[480px]:gap-x-4 text-sm @[480px]:text-base"
                  data-print-customer-grid
                >
                  <div
                    className="col-span-12 @[540px]:col-span-6 flex items-center gap-2 min-w-0 relative"
                    data-print-col-6
                  >
                    <span className="font-bold text-gray-600 shrink-0">{pos('nameLabel')}</span>
                    <input
                      aria-label={pos('customerName')}
                      value={customerName}
                      onChange={handleCustomerNameChange}
                      onFocus={handleSetShowCustomerSuggestions}
                      className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 w-full rounded-md px-2 py-1.5 bg-blue-50 focus:ring-2 focus:ring-blue-600 print:bg-transparent outline-none placeholder:font-normal placeholder:text-gray-600"
                      placeholder={pos('customerSearch')}
                      title={localize('ابحث بالاسم أو رقم الهاتف', 'Search by name or phone')}
                    />
                    {showCustomerSuggestions && searchResults.length > 0 && (
                      <div className="absolute top-full start-0 w-full mt-1 bg-white border border-gray-200 shadow-lg rounded-lg z-[100] max-h-48 overflow-y-auto print-hidden">
                        {searchResults.map((cust) => {
                          function handleSelectCustomer() {
                            return selectCustomer(cust);
                          }
                          return (
                            <button
                              key={cust.id}
                              onClick={handleSelectCustomer}
                              className="w-full text-start p-2 border-b hover:bg-gray-50 flex justify-between items-center cv-row"
                            >
                              <div>
                                <div className="font-bold text-sm">{cust.name}</div>
                                <div className="text-sm text-gray-600">{cust.phone}</div>
                              </div>
                              <div className="text-sm font-bold text-blue-700" dir="ltr">
                                {Number(cust.balance || 0).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG')}{' '}
                                {pos('balance')}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  {showCity && (
                    <div
                      className="col-span-12 @[540px]:col-span-6 flex items-center gap-2 min-w-0"
                      data-print-col-6
                    >
                      <span className="font-bold text-gray-600 shrink-0">{pos('cityLabel')}</span>
                      <input
                        dir="auto"
                        aria-label={pos('city')}
                        value={city}
                        onChange={handleSetCity}
                        className="text-start font-sans text-base font-medium text-gray-900 border-b border-gray-300 flex-1 min-w-0 w-full rounded-md px-2 py-1.5 bg-blue-50 focus:ring-2 focus:ring-blue-600 print:bg-transparent outline-none"
                      />
                    </div>
                  )}

                  {showAddress && (
                    <div
                      className="col-span-12 @[540px]:col-span-6 flex items-center gap-2 min-w-0"
                      data-print-col-6
                    >
                      <span className="font-bold text-gray-600 shrink-0">{pos('addressLabel')}</span>
                      <input
                        aria-label={pos('address')}
                        value={address}
                        onChange={handleSetAddress}
                        className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 w-full rounded-md px-2 py-1.5 bg-blue-50 focus:ring-2 focus:ring-blue-600 print:bg-transparent outline-none"
                      />
                    </div>
                  )}
                  {showPhone1 && (
                    <div
                      className="col-span-12 @[540px]:col-span-6 flex items-center gap-2 min-w-0"
                      data-print-col-6
                    >
                      <span className="font-bold text-gray-600 shrink-0">{pos('phoneOne')}</span>
                      <input
                        aria-label={pos('phone')}
                        value={phone1}
                        onChange={handleSetPhone1}
                        className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 w-full rounded-md px-2 py-1.5 bg-blue-50 focus:ring-2 focus:ring-blue-600 print:bg-transparent outline-none"
                      />
                    </div>
                  )}
                  {showPhone2 && (
                    <div
                      className="col-span-12 @[540px]:col-span-6 flex items-center gap-2 min-w-0"
                      data-print-col-6
                    >
                      <span className="font-bold text-gray-600 shrink-0">{pos('phoneTwo')}</span>
                      <input
                        aria-label={localize('هاتف 2', 'Phone 2')}
                        value={phone2}
                        onChange={handleSetPhone2}
                        className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 w-full rounded-md px-2 py-1.5 bg-blue-50 focus:ring-2 focus:ring-blue-600 print:bg-transparent outline-none"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {favorites.ids.size > 0 && (
              <div
                dir={localize('rtl', 'ltr')}
                className="mb-2 flex items-center gap-2 overflow-x-auto text-sm print:hidden"
              >
                <strong>{localize('المفضلة', 'Favorites')}</strong>
                {products
                  .filter((p) => favorites.ids.has(p.id))
                  .map((p) => {
                    function handleAddToCart() {
                      return addToCart(p);
                    }
                    return (
                      <div key={p.id} className="flex items-center rounded-xl border border-amber-300 bg-amber-50">
                        <button
                          type="button"
                          disabled={p.stock <= 0}
                          onClick={handleAddToCart}
                          className="min-h-11 max-w-44 truncate ps-3 font-bold disabled:opacity-50"
                        >
                          {p.name}
                        </button>
                        <FavoriteButton product={p} isAr={isAr} active toggle={favorites.toggle} />
                      </div>
                    );
                  })}
              </div>
            )}

            {/* Line Items */}
            <div className="min-h-[140px] overflow-x-auto">
              <table className="w-full min-w-[520px] @[620px]:min-w-0 border-collapse border-2 border-gray-900 text-xs @[640px]:text-sm">
                <thead>
                  <tr className="bg-gray-100 border-b-2 border-gray-900 text-gray-800">
                    <th className="border-e border-gray-300 py-2 w-10 text-center">{pos('line')}</th>
                    {showItemCode && (
                      <th className="border-e border-gray-300 py-2 w-24 text-center">{pos('itemCode')}</th>
                    )}
                    <th className="border-e border-gray-300 py-2 px-3 text-start">{pos('item')}</th>
                    {showUnit && <th className="border-e border-gray-300 py-2 w-16 text-center">{pos('unit')}</th>}
                    <th className="border-e border-gray-300 py-2 w-16 text-center">{pos('quantity')}</th>
                    <th className="border-e border-gray-300 py-2 w-20 text-center">{pos('price')}</th>
                    {(showDiscountPercent || showDiscountValue) && (
                      <th className="border-e border-gray-300 py-2 w-20 text-center">{pos('discount')}</th>
                    )}
                    <th className="py-2 w-24 text-center font-bold">{pos('value')}</th>
                  </tr>
                </thead>
                <tbody>
                  {cart.map((item, idx) => {
                    const rowTotal = item.priceOverride * item.quantity - (Number(item.discountValue) || 0);
                    function handleRemoveFromCart() {
                      return removeFromCart(item.id);
                    }
                    function handleCodeOverrideChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
                      return updateItem(item.id, { codeOverride: e.target.value });
                    }
                    function handleNameOverrideChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
                      return updateItem(item.id, { nameOverride: e.target.value });
                    }
                    function handleUnitOverrideChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
                      return updateItem(item.id, { unitOverride: e.target.value });
                    }
                    function handleQuantityChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
                      return updateItem(item.id, { quantity: Number(e.target.value) });
                    }
                    function handlePriceOverrideChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
                      return updateItem(item.id, { priceOverride: Number(e.target.value) });
                    }
                    function handleUpdateItem6(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
                      return updateItem(item.id, {
                        discountPercent: e.target.value === '' ? '' : Number(e.target.value),
                      });
                    }
                    function handleUpdateItem7(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
                      return updateItem(item.id, {
                        discountValue: e.target.value === '' ? '' : Number(e.target.value),
                      });
                    }
                    return (
                      <tr key={item.id} className="border-b border-gray-300 even:bg-gray-50/50 group relative">
                        <td className="border-e border-gray-300 py-2 text-center text-gray-600 font-medium relative">
                          {idx + 1}
                          <button
                            aria-label={`${localize('حذف', 'Remove')} ${item.nameOverride}`}
                            onClick={handleRemoveFromCart}
                            className="absolute -start-3 top-1/2 -translate-y-1/2 text-red-500 focus-visible:opacity-100 opacity-0 group-hover:opacity-100 print-hidden bg-white rounded-full p-0.5 shadow-sm border border-red-200 transition-opacity"
                          >
                            <X size={14} />
                          </button>
                        </td>
                        {showItemCode && (
                          <td className="border-e border-gray-300 py-2 px-1 text-center font-mono text-gray-600">
                            <input
                              aria-label={`${localize('كود الصنف', 'Product code')} ${item.nameOverride}`}
                              value={item.codeOverride}
                              onChange={handleCodeOverrideChange}
                              className="w-full bg-transparent outline-none text-center"
                            />
                          </td>
                        )}
                        <td className="border-e border-gray-300 py-2 px-3 font-bold text-gray-900 text-start">
                          <input
                            aria-label={`${localize('اسم الصنف', 'Product name')} ${item.nameOverride}`}
                            value={item.nameOverride}
                            onChange={handleNameOverrideChange}
                            className="w-full bg-transparent outline-none"
                          />
                        </td>
                        {showUnit && (
                          <td className="border-e border-gray-300 py-2 text-center text-gray-600">
                            <input
                              aria-label={`${localize('وحدة الصنف', 'Unit')} ${item.nameOverride}`}
                              value={item.unitOverride}
                              onChange={handleUnitOverrideChange}
                              className="w-full bg-transparent outline-none text-center"
                            />
                          </td>
                        )}
                        <td className="border-e border-gray-300 py-2 text-center font-bold">
                          <input
                            type="number"
                            aria-label={`${localize('كمية الصنف', 'Quantity')} ${item.nameOverride}`}
                            value={item.quantity || ''}
                            onChange={handleQuantityChange}
                            className="w-full bg-transparent outline-none text-center print-hide-spinners font-bold text-black"
                          />
                        </td>
                        <td className="border-e border-gray-300 py-2 text-center font-medium">
                          <input
                            type="number"
                            aria-label={`${localize('سعر الصنف', 'Price')} ${item.nameOverride}`}
                            value={item.priceOverride || ''}
                            onChange={handlePriceOverrideChange}
                            className="w-full bg-transparent outline-none text-center print-hide-spinners"
                          />
                        </td>
                        {(showDiscountPercent || showDiscountValue) && (
                          <td className="border-e border-gray-300 p-1">
                            <div className="flex flex-col gap-1 justify-center items-center h-full">
                              {showDiscountPercent && (
                                <input
                                  type="number"
                                  value={item.discountPercent}
                                  onChange={handleUpdateItem6}
                                  className={clsx(
                                    'w-full bg-transparent outline-none text-center print-hide-spinners text-xs font-medium text-blue-700',
                                    showDiscountValue && 'border-b border-dashed border-gray-200 pb-1',
                                  )}
                                  placeholder={pos('percent')}
                                  title={pos('discountRate')}
                                />
                              )}
                              {showDiscountValue && (
                                <input
                                  type="number"
                                  value={item.discountValue}
                                  onChange={handleUpdateItem7}
                                  className="w-full bg-transparent outline-none text-center print-hide-spinners text-xs font-medium text-red-700"
                                  placeholder={pos('discountAmount')}
                                  title={pos('discountValue')}
                                />
                              )}
                            </div>
                          </td>
                        )}
                        <td className="py-2 text-center font-bold text-gray-900 bg-gray-50/80">
                          {rowTotal.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}

                  {/* Product Search Row */}
                  <tr className="border-b border-gray-300 print-hidden bg-gray-50/30">
                    <td className="border-e border-gray-300 py-2 text-center text-orange-700">
                      <Plus size={18} className="mx-auto" />
                    </td>
                    <td
                      colSpan={
                        4 +
                        Number(showItemCode) +
                        Number(showUnit) +
                        Number(showDiscountPercent || showDiscountValue)
                      }
                      className="py-2 px-3 relative"
                      ref={productSearchRef}
                    >
                      {cart.length === 0 && (
                        <button
                          type="button"
                          className="mb-1 flex min-h-10 items-center gap-2 rounded-lg text-start text-base font-bold text-orange-800 hover:underline"
                          onClick={focusProductSearch}
                        >
                          {localize('أضف صنفًا لبدء الفاتورة', 'Add a product to start the invoice')}
                        </button>
                      )}
                      <input
                        type="text"
                        aria-label={pos('productSearch')}
                        placeholder={pos('productSearch')}
                        value={searchQuery}
                        onChange={handleSetSearchQuery}
                        onFocus={handleSetShowProductDropdown}
                        className="w-full rounded-lg border border-orange-500 bg-orange-50 px-3 py-3 text-base text-gray-900 placeholder:text-gray-700 focus-visible:outline-orange-700"
                      />
                      {showProductDropdown && searchQuery && (
                        <div className="absolute top-full start-0 w-full min-w-[240px] max-w-[420px] mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-[100] max-h-[300px] overflow-y-auto">
                          {filteredProducts.map((p) => {
                            function handleAddToCart2() {
                              return addToCart(p);
                            }
                            return (
                              <div key={p.id} className="flex items-center">
                                <FavoriteButton
                                  product={p}
                                  isAr={isAr}
                                  active={favorites.ids.has(p.id)}
                                  toggle={favorites.toggle}
                                />
                                <button
                                  onClick={handleAddToCart2}
                                  className="w-full text-start p-3 border-b hover:bg-gray-50 flex justify-between items-center group cv-row"
                                >
                                  <div>
                                    <div className="font-bold group-hover:text-blue-600 transition-colors">
                                      {p.name}
                                    </div>
                                    <div className="text-xs text-gray-600 mt-0.5">
                                      {p.sku} <span className="mx-1">•</span> {pos('available')}{' '}
                                      <span className="font-bold text-gray-800">{p.stock}</span>
                                    </div>
                                  </div>
                                  <div className="font-black text-blue-700">{p.baseSellingPrice}</div>
                                </button>
                              </div>
                            );
                          })}
                          {filteredProducts.length === 0 && (
                            <div className="p-4 text-center text-gray-600 text-sm">{pos('noResults')}</div>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Footer Totals & Financials */}
            <div className="mt-5 flex flex-col @[640px]:flex-row gap-3.5 @[640px]:gap-5" data-print-footer>
              {/* Summary & Word Amount */}
              <div className="flex-1 flex flex-col justify-between space-y-3 min-w-0">
                <div className="flex flex-col @[440px]:flex-row gap-2 @[440px]:gap-5 items-stretch @[440px]:items-center bg-gray-50 border border-gray-300 p-2.5 @[440px]:p-3 rounded-lg">
                  <div className="flex-1 flex items-center justify-between @[440px]:border-e border-gray-300 @[440px]:pl-4">
                    <span className="font-bold text-xs @[440px]:text-sm text-gray-700">
                      {pos('totalQuantity')}
                    </span>
                    <span className="font-black text-base @[440px]:text-xl text-gray-900 bg-white px-2.5 py-0.5 @[440px]:py-1 rounded border border-gray-200">
                      {totalQty}
                    </span>
                  </div>
                  <div className="flex-1 flex items-center justify-between">
                    <span className="font-bold text-xs @[440px]:text-sm text-gray-700">{pos('grandTotal')}</span>
                    <span className="font-black text-lg @[440px]:text-2xl text-gray-900 bg-white px-2.5 py-0.5 @[440px]:py-1 rounded border border-gray-200">
                      {invoiceTotal.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="border border-gray-800 p-2.5 @[440px]:p-3 text-center rounded bg-white relative">
                  <span className="absolute -top-2.5 right-3 bg-white px-1.5 text-sm font-bold text-gray-700">
                    {pos('inWords')}
                  </span>
                  <p className="font-bold text-gray-900 text-xs @[440px]:text-sm @[640px]:text-base leading-relaxed">
                    <span lang="ar" dir="rtl">
                      {tafqeet(invoiceTotal)}
                    </span>
                  </p>
                </div>
              </div>

              {/* Financial Balances */}
              <div
                className="w-full @[640px]:w-64 @[760px]:w-72 border-2 border-gray-900 rounded-lg overflow-hidden bg-white shrink-0"
                data-print-financials
              >
                <div className="bg-gray-900 text-white text-center py-1 font-bold text-xs @[440px]:text-sm tracking-widest">
                  {pos('statement')}
                </div>
                <div className="grid grid-cols-2 text-xs @[440px]:text-sm divide-x divide-x-reverse divide-gray-200">
                  <div className="bg-gray-100 p-2 font-bold text-gray-700 flex items-center">
                    {pos('previousBalance')}
                  </div>
                  <div className="p-2 font-black text-center text-gray-700">
                    <input
                      type="number"
                      aria-label={pos('previousBalance')}
                      step="0.01"
                      value={savedTotals?.previousBalance ?? balance.previousInput}
                      readOnly={walkIn || processing || !!savedTotals}
                      onChange={handleEditPrevious}
                      onFocus={handleInputFocus3}
                      className="w-full bg-transparent outline-none text-center print-hide-spinners"
                    />
                  </div>

                  <div className="bg-gray-100 p-2 font-bold text-gray-700 border-t border-gray-200 flex items-center">
                    {pos('invoiceValue')}
                  </div>
                  <div className="p-2 font-black text-center border-t border-gray-200 text-blue-700 flex items-center justify-center">
                    {(savedTotals?.totalAmount ?? invoiceTotal).toFixed(2)}
                  </div>

                  <div className="bg-gray-100 p-1.5 font-bold text-gray-700 border-t border-gray-200 flex flex-col justify-center relative group cursor-pointer print:cursor-default">
                    <span>{pos('paid')}</span>
                    <select
                      aria-label={localize('طريقة الدفع', 'Payment method')}
                      value={checkoutMethod}
                      onChange={handleSelectChange}
                      className="mt-1 min-h-9 w-full min-w-0 cursor-pointer rounded-md border border-gray-400 bg-white px-1 text-start text-sm font-semibold text-gray-900 print-appearance-none print:border-none"
                    >
                      <option value="CASH">{pos('cash')}</option>
                      <option value="CREDIT" disabled={walkIn}>
                        {pos('credit')}
                      </option>
                      <option value="INSTAPAY">{pos('instapay')}</option>
                    </select>
                  </div>
                  <div className="p-1 border-t border-gray-200 text-green-800 flex items-center justify-center group bg-green-50/30 hover:bg-green-50 transition-colors relative">
                    <input
                      type="number"
                      aria-label={pos('paid')}
                      value={savedTotals?.amountPaid ?? (walkIn ? invoiceTotal : amountPaid)}
                      readOnly={walkIn || !!savedTotals}
                      onChange={handleSetAmountPaid}
                      placeholder={checkoutMethod === 'CREDIT' ? '0.00' : invoiceTotal.toFixed(2)}
                      className="w-full bg-transparent outline-none text-center font-black text-base @[440px]:text-lg text-green-700 placeholder:text-green-600/50 print-hide-spinners"
                    />
                  </div>

                  <div className="bg-gray-200 p-2 font-black text-gray-900 border-t border-gray-300 flex items-center">
                    {localize('الرصيد الحالي', 'Current balance')}
                  </div>
                  <div className="p-2 font-black text-center text-lg @[440px]:text-xl border-t border-gray-300 bg-gray-50 text-red-700 flex items-center justify-center">
                    <input
                      type="number"
                      step="0.01"
                      aria-label={localize('الرصيد الحالي', 'Current balance')}
                      className="w-full bg-transparent text-center print-hide-spinners"
                      readOnly={walkIn || processing || !!savedTotals}
                      value={savedTotals?.currentBalance ?? balance.currentInput}
                      onFocus={handleInputFocus3}
                      onChange={handleEditCurrent}
                    />
                  </div>
                </div>
                {!savedTotals && <BalanceAdjustment balance={balance} isAr={isAr} />}
              </div>
            </div>

            {/* Signatures */}
            <div className="mt-6 @[640px]:mt-12 flex justify-between gap-4 px-2 @[480px]:px-6 @[640px]:px-12 text-xs @[480px]:text-sm @[640px]:text-lg font-bold">
              <div className="text-center w-24 @[480px]:w-32 @[640px]:w-40 flex flex-col items-center">
                <div className="h-9 @[640px]:h-12 border-b-2 border-dashed border-gray-400 w-full mb-1.5"></div>
                <span className="text-gray-600 text-xs @[640px]:text-sm">{pos('recipient')}</span>
              </div>
              <div className="text-center w-24 @[480px]:w-32 @[640px]:w-40 flex flex-col items-center">
                <div className="h-9 @[640px]:h-12 border-b-2 border-dashed border-gray-400 w-full mb-1.5"></div>
                <span className="text-gray-600 text-xs @[640px]:text-sm">{pos('authorized')}</span>
              </div>
            </div>
          </div>
        </div>

        {confirmWalkIn && (
          <WalkInPaymentDialog
            total={invoiceTotal}
            locale={locale}
            onBack={handleSetConfirmWalkIn}
            onConfirm={triggerCheckoutAndPrint}
          />
        )}

        {/* Success Animation */}
        {showSuccess && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-white/95 zone-fade-in print-hidden">
            <div className="flex flex-col items-center gap-4">
              <div className="w-20 h-20 bg-green-500 rounded-full flex items-center justify-center text-white shadow-md">
                <Check size={40} strokeWidth={4} />
              </div>
              <div className="text-center">
                <h2 role="status" className="text-3xl font-black tracking-tight mb-1">
                  {localize('تم إصدار الفاتورة', 'Invoice issued successfully')}
                </h2>
                {checkout.change > 0 && (
                  <p>
                    {localize('الباقي للعميل', 'Change due')} {checkout.change.toFixed(2)}
                  </p>
                )}
                <p className="text-gray-600 font-medium">
                  {localize('جاري تجهيز الطباعة...', 'Preparing to print…')}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
