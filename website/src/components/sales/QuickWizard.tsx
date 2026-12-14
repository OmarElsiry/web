'use client';

import { useState, useEffect, useMemo, useDeferredValue, useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { salePayment, useInvoiceBalance } from '@/lib/use-invoice-balance';
import { roundMoney } from '@/lib/mobile-erp';
import { normalizeSearch } from '@/lib/customer-search';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { BalanceAdjustment, CashTender, CheckoutStatus, FavoriteButton, useFavorites, useSaleCheckout } from '@/components/sales/CheckoutTools';
import WalkInPaymentDialog from './WalkInPaymentDialog';
import { useRouter } from '@/i18n/routing';
import { getProducts } from '@/app/actions/sales';
import { searchCustomers } from '@/app/actions/customers';
import { getCurrentUser } from '@/app/actions/permissions';
import { sliceVisibleItems } from '@/lib/mobile-erp';
import { 
    ShoppingCart, 
    CreditCard, 
    Check, 
    ArrowRight, 
    ArrowLeft, 
    Trash2, 
    Plus, 
    Minus, 
    Loader2, 
    User as UserIcon, 
    Pencil, 
    Printer,
    FileText,
    AlertCircle
} from 'lucide-react';
import clsx from 'clsx';
import { SearchInput } from '@/components/ui/SearchInput';

type Product = {
    id: string;
    name: string;
    baseSellingPrice: number;
    stock: number;
    sku?: string | null;
};

type Customer = {
    id: string;
    name: string;
    phone: string | null;
    address?: string | null;
    governorate?: string | null;
    balance: number;
};

type Step = 1 | 2 | 3 | 4;

interface CartItem {
    id: string;
    product: Product;
    name: string;
    price: number;
    basePrice: number;
    quantity: number;
    stock: number;
}

interface QuickWizardProps {
    onSwitchMode?: () => void;
    onSaleComplete?: (invoice: any) => void;
}

const WIZARD_PAGE_SIZE = 30;
const STEP_TABS = [
    { num: 1 as Step, title: 'customer' as const, icon: UserIcon },
    { num: 2 as Step, title: 'products' as const, icon: ShoppingCart },
    { num: 3 as Step, title: 'payment' as const, icon: CreditCard },
    { num: 4 as Step, title: 'confirm' as const, icon: Check },
];
const PAYMENT_OPTIONS = [
    { id: 'CASH' as const, icon: '💵' },
    { id: 'CREDIT' as const, icon: '💳' },
    { id: 'INSTAPAY' as const, icon: '⚡' },
];

export default function QuickWizard({ onSwitchMode, onSaleComplete }: QuickWizardProps) {
    const locale = useLocale();
    const localize = (ar: string, en: string) => locale.startsWith('ar') ? ar : en;
    const t = useTranslations('QuickSale');
    const currency = useTranslations('Sales')('currency');
    const router = useRouter();
    const isRtl = locale === 'ar';

    const [step, setStep] = useState<Step>(1);
    const [error, setError] = useState<string | null>(null);

    // Step 1: Customer
    const [customerQuery, setCustomerQuery] = useState('');
    const [customerResults, setCustomerResults] = useState<Customer[]>([]);
    const [isSearchingCustomer, setIsSearchingCustomer] = useState(false);
    const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

    // Step 2: Products
    const [products, setProducts] = useState<Product[]>([]);
    const [productQuery, setProductQuery] = useState('');
    const deferredProductQuery = useDeferredValue(productQuery);
    const [visibleCount, setVisibleCount] = useState(WIZARD_PAGE_SIZE);
    const [isLoadingProducts, setIsLoadingProducts] = useState(true);
    const [cart, setCart] = useState<CartItem[]>([]);
    const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
    const [editingPriceValue, setEditingPriceValue] = useState<string>('');

    // Step 3: Payment
    const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'CREDIT' | 'INSTAPAY'>('CASH');
    const [amountPaid, setAmountPaid] = useState<string>('');
    const [confirmWalkIn, setConfirmWalkIn] = useState(false);

    // Step 4: Submission & Complete
    const [onlyFavorites, setOnlyFavorites] = useState(false);
    const [completedInvoice, setCompletedInvoice] = useState<any | null>(null);
    const [currentUser, setCurrentUser] = useState<any | null>(null);

    useEffect(() => {
        Promise.all([getProducts(), getCurrentUser()]).then(([prods, user]) => {
            setProducts(prods as any);
            setCurrentUser(user);
            setIsLoadingProducts(false);
        }).catch(err => {
            console.error(err);
            setIsLoadingProducts(false);
        });
    }, []);

    // Search Customers
    useEffect(() => {
        if (!customerQuery || customerQuery.trim().length < 2) {
            return;
        }
        let active = true;
        const timer = setTimeout(async () => {
            setIsSearchingCustomer(true);
            try {
                const results = await searchCustomers(customerQuery);
                if (active) setCustomerResults(results);
            } catch (err) {
                console.error(err);
            } finally {
                if (active) setIsSearchingCustomer(false);
            }
        }, 300);
        return () => { active = false; clearTimeout(timer); };
    }, [customerQuery]);

    const handleCustomerQueryChange = useCallback((val: string) => {
        setCustomerQuery(val);
        setCustomerResults([]);
        if (!val || val.trim().length < 2) {
            setIsSearchingCustomer(false);
        }
    }, []);

    const handleProductQueryChange = useCallback((val: string) => {
        setProductQuery(val);
        setVisibleCount(WIZARD_PAGE_SIZE);
    }, []);

    // Cart calculations
    const { totalAmount, totalQuantity, cartByProductId } = useMemo(() => {
        let amt = 0;
        let qty = 0;
        const map = new Map<string, CartItem>();
        for (const item of cart) {
            amt += roundMoney(item.price * item.quantity);
            qty += item.quantity;
            map.set(item.product.id, item);
        }
        return { totalAmount: roundMoney(amt), totalQuantity: qty, cartByProductId: map };
    }, [cart]);

    const handleAddToCart = useCallback((product: Product) => {
        setCart(prev => {
            const existing = prev.find(item => item.product.id === product.id);
            if (existing) {
                if (existing.quantity >= product.stock) {
                    setError(t('stockProduct', { name: product.name, count: product.stock }));
                    setTimeout(() => setError(null), 3000);
                    return prev;
                }
                return prev.map(item =>
                    item.product.id === product.id
                        ? { ...item, quantity: item.quantity + 1 }
                        : item
                );
            }
            return [
                ...prev,
                {
                    id: crypto.randomUUID(),
                    product,
                    name: product.name,
                    price: product.baseSellingPrice,
                    basePrice: product.baseSellingPrice,
                    quantity: 1,
                    stock: product.stock
                }
            ];
        });
    }, [t]);

    const handleUpdateQuantity = useCallback((id: string, delta: number) => {
        setCart(prev =>
            prev.map(item => {
                if (item.id !== id) return item;
                const newQty = item.quantity + delta;
                if (newQty <= 0) return null as any;
                if (newQty > item.stock) {
                    setError(t('stockLimit', { count: item.stock }));
                    setTimeout(() => setError(null), 3000);
                    return item;
                }
                return { ...item, quantity: newQty };
            }).filter(Boolean)
        );
    }, [t]);

    const handleRemoveFromCart = useCallback((id: string) => {
        setCart(prev => prev.filter(item => item.id !== id));
    }, []);

    const handleSavePrice = useCallback((id: string) => {
        const val = parseFloat(editingPriceValue);
        if (!isNaN(val) && val >= 0) {
            setCart(prev =>
                prev.map(item => item.id === id ? { ...item, price: val } : item)
            );
        }
        setEditingPriceId(null);
    }, [editingPriceValue]);

    const walkIn = !selectedCustomer;
    const { checkoutMethod, checkoutPaid } = salePayment(walkIn, paymentMethod, amountPaid, totalAmount);
    const balance = useInvoiceBalance(selectedCustomer?.balance ?? 0, totalAmount, checkoutPaid, isRtl);
    const checkout = useSaleCheckout(locale, checkoutMethod, checkoutPaid, balance);
    const isSubmitting = checkout.locked;
    const favorites = useFavorites(currentUser?.id);
    const dirty = !!(cart.length || selectedCustomer || checkout.tender || amountPaid);
    const confirmDiscard = useUnsavedChanges(dirty, locale, !!completedInvoice);
    const nextDisabled = (step === 2 && cart.length === 0) || (step === 3 && checkout.invalid);

    const handleNextStep = useCallback(() => {
        if (step === 2 && cart.length === 0) return;
        setStep(prev => Math.min(4, prev + 1) as Step);
    }, [step, cart.length]);

    const handlePrevStep = useCallback(() => {
        setStep(prev => Math.max(1, prev - 1) as Step);
    }, []);

    const handleSubmitSale = async (paymentConfirmed = false) => {
        if (cart.length === 0 || checkout.saving || checkout.invalid || completedInvoice) return;
        if (walkIn && !paymentConfirmed) {
            setConfirmWalkIn(true);
            return;
        }
        setConfirmWalkIn(false);
        setError(null);
        const invoice = await checkout.submit({
            sellerId: currentUser?.id,
            items: cart.map(item => ({
                productId: item.product.id,
                quantity: item.quantity,
                unitPrice: item.price,
            })),
            method: checkoutMethod,
            buyer: selectedCustomer ? {
                customerName: selectedCustomer.name,
                customerPhone: selectedCustomer.phone || undefined,
                customerAddress: selectedCustomer.address || undefined,
            } : undefined,
            amountPaid: checkoutPaid,
            customerId: selectedCustomer?.id,
            balanceCorrection: balance.correction,
            balanceReason: balance.balanceReason,
        });

        if (invoice) {
            setCompletedInvoice(invoice);
            onSaleComplete?.(invoice);
        }
    };

    const handleResetSale = () => {
        checkout.reset();
        setStep(1);
        setCustomerQuery('');
        balance.reset();
        setSelectedCustomer(null);
        setCart([]);
        setPaymentMethod('CASH');
        setAmountPaid('');
        setCompletedInvoice(null);
        getProducts().then(prods => setProducts(prods as any));
    };

    const filteredProducts = useMemo(() => {
        const q = normalizeSearch(deferredProductQuery);
        return products.filter(p => p.stock > 0 && (!onlyFavorites || favorites.ids.has(p.id)) &&
            (!q || normalizeSearch(p.name).includes(q) || normalizeSearch(p.sku ?? '').includes(q)));
    }, [products, deferredProductQuery, onlyFavorites, favorites.ids]);

    const { items: visibleProducts, remainingCount: remainingProducts } = useMemo(
        () => sliceVisibleItems(filteredProducts, visibleCount),
        [filteredProducts, visibleCount],
    );

    return (
        <>
        {checkout.locked && (
            <div className="fixed inset-0 z-[210] grid place-items-center bg-black/50 p-4 print:hidden">
                <div className="max-w-sm rounded-xl bg-card p-4 text-foreground">
                    <CheckoutStatus checkout={checkout} onRetry={() => void handleSubmitSale(true)} />
                </div>
            </div>
        )}
        <div inert={checkout.locked} className="max-w-2xl mx-auto p-2.5 sm:p-4 space-y-3 pb-28 [@media(max-height:480px)]:pb-0 text-foreground" dir={localize('rtl', 'ltr')}>
            
            {/* Top Bar with Mode Switch */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-card p-3 sm:p-4 rounded-2xl border border-border shadow-sm print:hidden">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 bg-primary/10 rounded-xl flex items-center justify-center text-primary shrink-0">
                        <ShoppingCart size={18} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="font-black text-sm sm:text-lg leading-tight truncate">{t('title')}</h1>
                        <p className="text-[11px] sm:text-xs text-muted-foreground truncate">{t('subtitle')}</p>
                    </div>
                </div>
                {onSwitchMode && (
                    <button
                        onClick={() => { if (confirmDiscard()) onSwitchMode(); }}
                        className="px-2.5 py-1.5 bg-secondary text-secondary-foreground text-[11px] sm:text-xs font-bold rounded-lg border border-border hover:bg-secondary/80 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                        <FileText size={13} />
                        <span>{t('preview')}</span>
                    </button>
                )}
            </div>

            {error && (
                <div className="p-4 bg-red-600 text-white rounded-xl text-sm font-bold flex items-center gap-2 shadow-sm zone-fade-in">
                    <AlertCircle size={18} className="shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            {/* Stepper Progress Bar */}
            {!completedInvoice && (
                <div className="grid grid-cols-4 gap-2 bg-card p-2 rounded-xl border border-border shadow-sm print:hidden">
                    {STEP_TABS.map(s => {
                        const Icon = s.icon;
                        const isActive = step === s.num;
                        const isDone = step > s.num;
                        return (
                            <button
                                key={s.num}
                                onClick={() => isDone && setStep(s.num)}
                                disabled={!isDone && !isActive}
                                className={clsx(
                                    "flex flex-col items-center py-2 px-1 rounded-lg transition-colors text-xs font-bold",
                                    isActive && "bg-primary text-primary-foreground shadow-sm",
                                    isDone && "bg-secondary text-foreground hover:bg-secondary/80",
                                    !isActive && !isDone && "text-muted-foreground opacity-50"
                                )}
                            >
                                <Icon size={16} className="mb-1" />
                                <span>{t(s.title)}</span>
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Step 1: Customer Selection */}
            {step === 1 && !completedInvoice && (
                <div className="space-y-4 zone-fade-in">
                    <div className="bg-card p-5 rounded-2xl border border-border shadow-sm space-y-4">
                        <div className="flex justify-between items-center">
                            <h2 className="font-bold text-base flex items-center gap-2">
                                <UserIcon size={18} className="text-primary" />
                                <span>{t('chooseCustomer')}</span>
                            </h2>
                            {selectedCustomer && (
                                <button 
                                    onClick={() => { balance.reset(); setSelectedCustomer(null); }}
                                    className="text-xs text-red-500 font-bold hover:underline"
                                >
                                    {t('clearCustomer')}
                                </button>
                            )}
                        </div>

                        {selectedCustomer ? (
                            <div className="p-4 bg-primary/5 rounded-xl border border-primary/20 space-y-1">
                                <div className="font-black text-lg text-primary">{selectedCustomer.name}</div>
                                {selectedCustomer.phone && <div className="text-sm text-muted-foreground">📱 {selectedCustomer.phone}</div>}
                                <div className="text-xs font-bold text-blue-700 mt-2" dir="ltr">
                                    {t('previousBalance')}: {Number(selectedCustomer.balance || 0).toLocaleString(locale)} {currency}
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <SearchInput
                                    variant="desktop"
                                    value={customerQuery}
                                    onChange={handleCustomerQueryChange}
                                    placeholder={t('searchCustomer')}
                                    clearLabel={t('clearSearch')}
                                    className="h-12 bg-secondary/50"
                                    trailing={
                                        isSearchingCustomer ? (
                                            <Loader2 className="animate-spin text-primary" size={16} />
                                        ) : undefined
                                    }
                                />

                                {customerResults.length > 0 && (
                                    <div className="max-h-56 overflow-y-auto space-y-2 border border-border rounded-xl p-2 bg-background">
                                        {customerResults.map(cust => (
                                            <button
                                                key={cust.id}
                                                onClick={() => {
                                                    setSelectedCustomer(cust);
                                                    setCustomerResults([]);
                                                }}
                                                className="w-full text-right p-3 hover:bg-secondary rounded-lg flex justify-between items-center transition-colors border-b border-border/50 last:border-0 cv-row"
                                            >
                                                <div>
                                                    <div className="font-bold text-sm">{cust.name}</div>
                                                    <div className="text-xs text-muted-foreground">{cust.phone || t('noPhone')}</div>
                                                </div>
                                                <div className="text-xs font-bold text-blue-700" dir="ltr">
                                                    {Number(cust.balance || 0).toLocaleString(locale)} {t('balance')}
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                )}

                                <button
                                    onClick={() => handleCustomerQueryChange('')}
                                    className="w-full py-3 bg-secondary hover:bg-secondary/80 text-foreground font-bold text-sm rounded-xl border border-border transition-colors text-center"
                                >
                                    {t('walkIn')}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Step 2: Products & Cart */}
            {step === 2 && !completedInvoice && (
                <div className="space-y-4 zone-fade-in">
                    
                    {/* Cart Summary Header */}
                    {cart.length > 0 && (
                        <div className="bg-card p-4 rounded-2xl border border-border shadow-sm space-y-3">
                            <div className="flex justify-between items-center border-b border-border pb-2">
                                <h3 className="font-bold text-sm flex items-center gap-1.5">
                                    <ShoppingCart size={16} className="text-primary" />
                                    <span>{t('cart', { count: totalQuantity })}</span>
                                </h3>
                                <button 
                                    onClick={() => {
                                        if (!confirmDiscard()) return;
                                        setCart([]);
                                        setAmountPaid('');
                                        checkout.reset();
                                        balance.reset();
                                    }}
                                    className="text-xs text-red-500 font-bold hover:underline"
                                >
                                    {t('clearCart')}
                                </button>
                            </div>

                            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                                {cart.map(item => (
                                    <div key={item.id} className="flex items-center justify-between p-2.5 bg-secondary/30 rounded-xl border border-border text-sm">
                                        <div className="flex-1 min-w-0 pr-2">
                                            <div className="font-bold truncate">{item.name}</div>
                                            <div className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
                                                {editingPriceId === item.id ? (
                                                    <div className="flex items-center gap-1">
                                                        <input
                                                            type="number"
                                                            value={editingPriceValue}
                                                            onChange={e => setEditingPriceValue(e.target.value)}
                                                            className="w-20 px-1 py-0.5 bg-background border border-primary rounded text-xs"
                                                            autoFocus
                                                        />
                                                        <button onClick={() => handleSavePrice(item.id)} aria-label={t('savePrice')} className="text-green-800 font-bold text-xs"><Check size={14}/></button>
                                                    </div>
                                                ) : (
                                                    <span className="flex items-center gap-1">
                                                        <span>{item.price} {currency}</span>
                                                        <button onClick={() => { setEditingPriceId(item.id); setEditingPriceValue(item.price.toString()); }} aria-label={t('editPrice')} className="text-muted-foreground hover:text-foreground"><Pencil size={12}/></button>
                                                    </span>
                                                )}
                                                <span>• {t('total')}: {(item.price * item.quantity).toFixed(2)} {currency}</span>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            <button onClick={() => handleUpdateQuantity(item.id, -1)} aria-label={t('decrease')} className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center font-bold hover:bg-secondary/80">
                                                <Minus size={14} />
                                            </button>
                                            <span className="font-black text-sm w-5 text-center">{item.quantity}</span>
                                            <button onClick={() => handleUpdateQuantity(item.id, 1)} aria-label={t('increase')} className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold hover:opacity-90">
                                                <Plus size={14} />
                                            </button>
                                            <button onClick={() => handleRemoveFromCart(item.id)} aria-label={t('remove')} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg">
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Product Search & Grid */}
                    <div className="bg-card p-4 rounded-2xl border border-border shadow-sm space-y-3">
                        <SearchInput
                            variant="desktop"
                            value={productQuery}
                            onChange={handleProductQueryChange}
                            placeholder={t('searchProduct')}
                            clearLabel={t('clearSearch')}
                            className="h-12 bg-secondary/50"
                        />

                        <button type="button" aria-pressed={onlyFavorites} onClick={() => setOnlyFavorites(!onlyFavorites)}
                            className="min-h-11 rounded-xl border border-border px-4 text-sm font-bold aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                            {localize('المفضلة', 'Favorites')}
                        </button>
                        {isLoadingProducts ? (
                            <div className="py-8 flex justify-center text-primary">
                                <Loader2 className="animate-spin" size={28} />
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                                {visibleProducts.map(prod => {
                                    const inCart = cartByProductId.get(prod.id);
                                    return (
                                        <div key={prod.id} className="relative flex">
                                        <div className="absolute end-0 bottom-0 z-10">
                                            <FavoriteButton active={favorites.ids.has(prod.id)} isAr={isRtl} product={prod} toggle={favorites.toggle} />
                                        </div>
                                        <button
                                            onClick={() => handleAddToCart(prod)}
                                            className={clsx(
                                                "w-full p-3 rounded-xl border text-start transition-colors flex flex-col justify-between relative cv-auto",
                                                inCart ? "border-primary bg-primary/5" : "border-border bg-card hover:bg-secondary/40"
                                            )}
                                        >
                                            {inCart && (
                                                <span className="absolute top-2 left-2 w-5 h-5 bg-primary text-primary-foreground rounded-full text-xs font-bold flex items-center justify-center shadow-sm">
                                                    {inCart.quantity}
                                                </span>
                                            )}
                                            <div>
                                                <div className="font-bold text-sm leading-snug line-clamp-2">{prod.name}</div>
                                                <div className="text-[11px] text-muted-foreground mt-1">{t('inStock')}: {prod.stock}</div>
                                            </div>
                                            <div className="mt-2 pe-8 font-black text-primary text-sm">
                                                {prod.baseSellingPrice} {currency}
                                            </div>
                                        </button>
                                        </div>
                                    );
                                })}

                                {remainingProducts > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setVisibleCount(c => c + WIZARD_PAGE_SIZE)}
                                        className="col-span-full py-2.5 rounded-xl bg-secondary hover:bg-secondary/80 text-xs font-bold text-foreground transition-colors"
                                    >
                                        {isRtl ? `عرض المزيد (${remainingProducts} متبقي)` : `Load more (${remainingProducts} left)`}
                                    </button>
                                )}

                                {filteredProducts.length === 0 && (
                                    <div className="col-span-full py-8 text-center text-muted-foreground text-sm">
                                        {t('noProducts')}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Step 3: Payment Method */}
            {step === 3 && !completedInvoice && (
                <div className="space-y-4 zone-fade-in">
                    <div className="bg-card p-5 rounded-2xl border border-border shadow-sm space-y-4">
                        <h2 className="font-bold text-base flex items-center gap-2">
                            <CreditCard size={18} className="text-primary" />
                            <span>{t('paymentHeading')}</span>
                        </h2>

                        <div className="grid grid-cols-3 gap-2">
                            {PAYMENT_OPTIONS.map(method => (
                                <button
                                    key={method.id}
                                    disabled={walkIn && method.id === 'CREDIT'}
                                    onClick={() => {
                                        checkout.setTender('');
                                        setPaymentMethod(method.id);
                                        setAmountPaid('');
                                    }}
                                    className={clsx(
                                        "py-3 px-2 rounded-xl border text-center font-bold text-sm transition-colors flex flex-col items-center gap-1 disabled:opacity-40",
                                        checkoutMethod === method.id
                                            ? "border-primary bg-primary text-primary-foreground shadow-sm" 
                                            : "border-border bg-secondary/50 text-foreground hover:bg-secondary"
                                    )}
                                >
                                    <span className="text-lg">{method.icon}</span>
                                    <span>{t(method.id)}</span>
                                </button>
                            ))}
                        </div>

                        {walkIn && (
                            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                                {t('walkInNote')}
                            </p>
                        )}
                        <div className="space-y-2 pt-2 border-t border-border">
                            <label className="block text-xs font-bold text-muted-foreground">{t('paid')} ({currency})</label>
                            <input
                                type="number"
                                value={walkIn ? totalAmount.toString() : amountPaid}
                                readOnly={walkIn}
                                onChange={e => setAmountPaid(e.target.value)}
                                placeholder={checkoutMethod === 'CREDIT' ? '0' : totalAmount.toFixed(2)}
                                className="w-full p-3 bg-secondary/50 border border-border rounded-xl font-black text-lg outline-none focus:ring-2 focus:ring-primary"
                            />
                        </div>

                        <CashTender checkout={checkout} total={totalAmount} />
                        <div className="p-4 bg-secondary/30 rounded-xl border border-border space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">{t('invoiceTotal')}:</span>
                                <span className="font-black text-base text-primary">{totalAmount.toFixed(2)} {currency}</span>
                            </div>
                            {!walkIn && <>
                                <label className="flex items-center justify-between gap-2">
                                    {t('previousBalance')}
                                    <input type="number" step="0.01" value={balance.previousInput}
                                        onFocus={e => e.target.select()} onChange={e => balance.editPrevious(e.target.value)}
                                        className="w-28 rounded-lg border border-border bg-background p-2 font-bold" />
                                </label>
                                <label className="flex items-center justify-between gap-2">
                                    {t('customerBalance')}
                                    <input type="number" step="0.01" value={balance.currentInput}
                                        onFocus={e => e.target.select()} onChange={e => balance.editCurrent(e.target.value)}
                                        className="w-28 rounded-lg border border-border bg-background p-2 font-bold" />
                                </label>
                                <BalanceAdjustment balance={balance} isAr={isRtl} />
                            </>}
                        </div>
                    </div>
                </div>
            )}

            {/* Step 4: Confirm & Review */}
            {step === 4 && !completedInvoice && (
                <div className="space-y-4 zone-fade-in">
                    <div className="bg-card p-5 rounded-2xl border border-border shadow-sm space-y-4">
                        <h2 className="font-bold text-base flex items-center gap-2 text-green-800">
                            <Check size={20} />
                            <span>{t('review')}</span>
                        </h2>

                        {selectedCustomer && (
                            <div className="p-3 bg-secondary/30 rounded-xl border border-border">
                                <div className="text-xs text-muted-foreground font-bold">{t('customer')}</div>
                                <div className="font-bold text-base">{selectedCustomer.name}</div>
                                {balance.correction && <p>{t('previousBalance')} {balance.correction.expected} → {balance.previous} · {balance.balanceReason}</p>}
                                {selectedCustomer.phone && <div className="text-xs text-muted-foreground">{selectedCustomer.phone}</div>}
                            </div>
                        )}

                        <div className="space-y-2">
                            <div className="text-xs font-bold text-muted-foreground">{t('items', { count: cart.length })}</div>
                            <div className="space-y-1.5 max-h-40 overflow-y-auto">
                                {cart.map(item => (
                                    <div key={item.id} className="flex justify-between items-center p-2 bg-secondary/20 rounded-lg text-sm">
                                        <div>
                                            <span className="font-bold">{item.name}</span>
                                            <span className="text-xs text-muted-foreground mx-1.5">×{item.quantity}</span>
                                        </div>
                                        <div className="font-bold">{(item.price * item.quantity).toFixed(2)} {currency}</div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {!checkout.locked && <CheckoutStatus checkout={checkout} onRetry={() => void handleSubmitSale(true)} />}
                        <div className="p-4 bg-primary/5 rounded-xl border border-primary/20 space-y-2 text-sm">
                            {checkout.change > 0 && <p>{localize('الباقي للعميل', 'Change due')} {checkout.change.toFixed(2)} {currency}</p>}
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">{t('invoiceTotal')}:</span>
                                <span className="font-black text-lg text-primary">{totalAmount.toFixed(2)} {currency}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">{t('payment')}:</span>
                                <span className="font-bold">{t(checkoutMethod)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">{t('paid')}:</span>
                                <span className="font-bold text-green-800">{checkoutPaid.toFixed(2)} {currency}</span>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {confirmWalkIn && (
                <WalkInPaymentDialog
                    total={totalAmount}
                    locale={locale}
                    onBack={() => setConfirmWalkIn(false)}
                    onConfirm={() => void handleSubmitSale(true)}
                />
            )}

            {/* Completed Invoice Dialog */}
            {completedInvoice && (
                <div className="bg-card p-6 rounded-2xl border border-border shadow-md text-center space-y-4 zone-fade-in">
                    <div className="w-16 h-16 bg-green-500 text-white rounded-full flex items-center justify-center mx-auto shadow-sm">
                        <Check size={36} strokeWidth={3} />
                    </div>
                    <div>
                        <h2 role="status" className="text-2xl font-black">{t('orderSuccess')}</h2>
                        {checkout.change > 0 && <p>{localize('الباقي للعميل', 'Change due')} {checkout.change.toFixed(2)} {currency}</p>}
                        <p className="text-sm text-muted-foreground mt-1">{t('number')}: #{completedInvoice.id}</p>
                    </div>

                    <div className="flex gap-2 pt-2">
                        <button
                            onClick={() => router.push(`/invoices/${completedInvoice.id}/print` as any)}
                            className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-blue-700 transition-colors"
                        >
                            <Printer size={18} />
                            <span>{t('print')}</span>
                        </button>
                        <button
                            onClick={handleResetSale}
                            className="flex-1 py-3 bg-secondary text-foreground font-bold rounded-xl hover:bg-secondary/80 transition-colors"
                        >
                            {t('newSale')}
                        </button>
                    </div>
                </div>
            )}

            {/* Bottom Actions Bar */}
            {!completedInvoice && (
                <div className="fixed bottom-[calc(64px+env(safe-area-inset-bottom))] md:bottom-0 left-0 right-0 [@media(max-height:480px)]:static p-3.5 md:p-4 bg-background border-t border-border z-20 print:hidden">
                    <div className="max-w-2xl mx-auto flex gap-3 items-center">
                        {step > 1 && (
                            <button
                                onClick={handlePrevStep}
                                aria-label={t('back')}
                                disabled={isSubmitting}
                                className="p-3.5 bg-secondary text-foreground rounded-xl hover:bg-secondary/80 transition-colors"
                            >
                                <ArrowLeft className={clsx("w-5 h-5", isRtl && "rotate-180")} />
                            </button>
                        )}

                        <div className="flex-1 flex justify-between items-center px-3">
                            <div>
                                <div className="text-[11px] text-muted-foreground">{t('totalCount', { count: totalQuantity })}</div>
                                <div className="font-black text-base text-primary">{totalAmount.toFixed(2)} {currency}</div>
                            </div>
                        </div>

                        {step < 4 ? (
                            <button
                                onClick={handleNextStep}
                                disabled={nextDisabled}
                                className="py-3.5 px-6 bg-primary text-primary-foreground font-bold text-sm rounded-xl shadow-sm hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
                            >
                                <span>{t('next')}</span>
                                <ArrowRight className={clsx("w-4 h-4", isRtl && "rotate-180")} />
                            </button>
                        ) : (
                            <button
                                onClick={() => void handleSubmitSale()}
                                disabled={isSubmitting}
                                className="py-3.5 px-6 bg-green-700 text-white font-bold text-sm rounded-xl shadow-sm hover:bg-green-700 transition-colors disabled:opacity-50 flex items-center gap-2"
                            >
                                {isSubmitting ? (
                                    <>
                                        <Loader2 className="w-5 h-5 animate-spin" />
                                        <span>{t('saving')}</span>
                                    </>
                                ) : (
                                    <>
                                        <Check className="w-5 h-5" />
                                        <span>{t('confirmPrint')}</span>
                                    </>
                                )}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
        </>
    );
}
