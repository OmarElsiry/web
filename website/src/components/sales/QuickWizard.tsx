'use client';

import { useState, useEffect, useMemo, useDeferredValue, useCallback } from 'react';
import { useLocale } from 'next-intl';
import { roundMoney } from '@/lib/mobile-erp';
import WalkInPaymentDialog from './WalkInPaymentDialog';
import { useRouter } from '@/i18n/routing';
import { getProducts, processSale } from '@/app/actions/sales';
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
const PAYMENT_METHOD_LABELS: Record<'CASH' | 'CREDIT' | 'INSTAPAY', string> = {
    CASH: 'نقداً',
    CREDIT: 'آجل',
    INSTAPAY: 'انستا باي',
};
const STEP_TABS = [
    { num: 1 as Step, title: 'العميل', icon: UserIcon },
    { num: 2 as Step, title: 'المنتجات', icon: ShoppingCart },
    { num: 3 as Step, title: 'الدفع', icon: CreditCard },
    { num: 4 as Step, title: 'تأكيد', icon: Check },
];
const PAYMENT_OPTIONS = [
    { id: 'CASH' as const, label: 'نقداً', icon: '💵' },
    { id: 'CREDIT' as const, label: 'آجل', icon: '💳' },
    { id: 'INSTAPAY' as const, label: 'انستا باي', icon: '⚡' },
];

export default function QuickWizard({ onSwitchMode, onSaleComplete }: QuickWizardProps) {
    const locale = useLocale();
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
    const [isSubmitting, setIsSubmitting] = useState(false);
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
        const timer = setTimeout(async () => {
            setIsSearchingCustomer(true);
            try {
                const results = await searchCustomers(customerQuery);
                setCustomerResults(results as any[]);
            } catch (err) {
                console.error(err);
            } finally {
                setIsSearchingCustomer(false);
            }
        }, 300);
        return () => clearTimeout(timer);
    }, [customerQuery]);

    const handleCustomerQueryChange = useCallback((val: string) => {
        setCustomerQuery(val);
        if (!val || val.trim().length < 2) {
            setCustomerResults([]);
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
                    setError(`الكمية المتاحة من ${product.name} هي ${product.stock} فقط`);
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
    }, []);

    const handleUpdateQuantity = useCallback((id: string, delta: number) => {
        setCart(prev =>
            prev.map(item => {
                if (item.id !== id) return item;
                const newQty = item.quantity + delta;
                if (newQty <= 0) return null as any;
                if (newQty > item.stock) {
                    setError(`الكمية المتاحة هي ${item.stock} فقط`);
                    setTimeout(() => setError(null), 3000);
                    return item;
                }
                return { ...item, quantity: newQty };
            }).filter(Boolean)
        );
    }, []);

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
    const checkoutMethod = walkIn && paymentMethod === 'CREDIT' ? 'CASH' : paymentMethod;
    const checkoutPaid = walkIn || (checkoutMethod !== 'CREDIT' && amountPaid === '') ? totalAmount : (Number(amountPaid) || 0);

    const handleNextStep = useCallback(() => {
        if (step === 2 && cart.length === 0) return;
        setStep(prev => Math.min(4, prev + 1) as Step);
    }, [step, cart.length]);

    const handlePrevStep = useCallback(() => {
        setStep(prev => Math.max(1, prev - 1) as Step);
    }, []);

    const handleSubmitSale = async (paymentConfirmed = false) => {
        if (cart.length === 0 || isSubmitting || completedInvoice) return;
        if (walkIn && !paymentConfirmed) {
            setConfirmWalkIn(true);
            return;
        }
        setConfirmWalkIn(false);
        setIsSubmitting(true);
        setError(null);

        try {
            const itemsToProcess = cart.map(item => ({
                productId: item.product.id,
                quantity: item.quantity,
                unitPrice: item.price
            }));

            const buyerInfo = selectedCustomer ? {
                customerName: selectedCustomer.name,
                customerPhone: selectedCustomer.phone || undefined,
                customerAddress: selectedCustomer.address || undefined
            } : undefined;

            const result = await processSale(
                itemsToProcess,
                checkoutMethod,
                buyerInfo,
                currentUser?.id,
                undefined,
                checkoutPaid,
                selectedCustomer?.id
            );

            if (result.success && result.invoice) {
                setCompletedInvoice(result.invoice);
                if (onSaleComplete) onSaleComplete(result.invoice);
            } else {
                setError(result.error || 'حدث خطأ أثناء معالجة الفاتورة');
            }
        } catch (err: any) {
            console.error(err);
            setError(err.message || 'حدث خطأ في الاتصال');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleResetSale = () => {
        setStep(1);
        setCustomerQuery('');
        setSelectedCustomer(null);
        setCart([]);
        setPaymentMethod('CASH');
        setAmountPaid('');
        setCompletedInvoice(null);
        getProducts().then(prods => setProducts(prods as any));
    };

    const filteredProducts = useMemo(() => {
        const q = deferredProductQuery.trim().toLowerCase();
        return products.filter(p => p.stock > 0 && (
            !q || 
            p.name.toLowerCase().includes(q) || 
            (p.sku && p.sku.toLowerCase().includes(q))
        ));
    }, [products, deferredProductQuery]);

    const { items: visibleProducts, remainingCount: remainingProducts } = useMemo(
        () => sliceVisibleItems(filteredProducts, visibleCount),
        [filteredProducts, visibleCount],
    );

    return (
        <div className="max-w-2xl mx-auto p-2.5 sm:p-4 space-y-3 pb-28 text-foreground" dir={isRtl ? 'rtl' : 'ltr'}>
            
            {/* Top Bar with Mode Switch */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-card p-3 sm:p-4 rounded-2xl border border-border shadow-sm print:hidden">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 bg-primary/10 rounded-xl flex items-center justify-center text-primary shrink-0">
                        <ShoppingCart size={18} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="font-black text-sm sm:text-lg leading-tight truncate">البيع السريع (POS)</h1>
                        <p className="text-[11px] sm:text-xs text-muted-foreground truncate">واجهة سريعة لمبيعات الأجهزة المحمولة</p>
                    </div>
                </div>
                {onSwitchMode && (
                    <button
                        onClick={onSwitchMode}
                        className="px-2.5 py-1.5 bg-secondary text-secondary-foreground text-[11px] sm:text-xs font-bold rounded-lg border border-border hover:bg-secondary/80 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                        <FileText size={13} />
                        <span>معاينة الورقة A4</span>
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
                                <span>{s.title}</span>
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
                                <span>اختر العميل</span>
                            </h2>
                            {selectedCustomer && (
                                <button 
                                    onClick={() => setSelectedCustomer(null)}
                                    className="text-xs text-red-500 font-bold hover:underline"
                                >
                                    إلغاء التحديد
                                </button>
                            )}
                        </div>

                        {selectedCustomer ? (
                            <div className="p-4 bg-primary/5 rounded-xl border border-primary/20 space-y-1">
                                <div className="font-black text-lg text-primary">{selectedCustomer.name}</div>
                                {selectedCustomer.phone && <div className="text-sm text-muted-foreground">📱 {selectedCustomer.phone}</div>}
                                <div className="text-xs font-bold text-blue-600 mt-2" dir="ltr">
                                    الرصيد السابق: {Number(selectedCustomer.balance || 0).toLocaleString('ar-EG')} ج.م
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <SearchInput
                                    variant="desktop"
                                    value={customerQuery}
                                    onChange={handleCustomerQueryChange}
                                    placeholder="ابحث باسم العميل أو رقم الهاتف..."
                                    clearLabel="مسح البحث"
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
                                                    <div className="text-xs text-muted-foreground">{cust.phone || 'بدون هاتف'}</div>
                                                </div>
                                                <div className="text-xs font-bold text-blue-600" dir="ltr">
                                                    {Number(cust.balance || 0).toLocaleString('ar-EG')} رصيد
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                )}

                                <button
                                    onClick={() => handleCustomerQueryChange('')}
                                    className="w-full py-3 bg-secondary hover:bg-secondary/80 text-foreground font-bold text-sm rounded-xl border border-border transition-colors text-center"
                                >
                                    بيع نقد / عميل عام (بدون تحديد)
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
                                    <span>سلة المشتريات ({totalQuantity})</span>
                                </h3>
                                <button 
                                    onClick={() => setCart([])} 
                                    className="text-xs text-red-500 font-bold hover:underline"
                                >
                                    محي السلة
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
                                                        <button onClick={() => handleSavePrice(item.id)} className="text-green-600 font-bold text-xs"><Check size={14}/></button>
                                                    </div>
                                                ) : (
                                                    <span className="flex items-center gap-1">
                                                        <span>{item.price} ج.م</span>
                                                        <button onClick={() => { setEditingPriceId(item.id); setEditingPriceValue(item.price.toString()); }} className="text-muted-foreground hover:text-foreground"><Pencil size={12}/></button>
                                                    </span>
                                                )}
                                                <span>• الإجمالي: {(item.price * item.quantity).toFixed(2)} ج.م</span>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            <button onClick={() => handleUpdateQuantity(item.id, -1)} className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center font-bold hover:bg-secondary/80">
                                                <Minus size={14} />
                                            </button>
                                            <span className="font-black text-sm w-5 text-center">{item.quantity}</span>
                                            <button onClick={() => handleUpdateQuantity(item.id, 1)} className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold hover:opacity-90">
                                                <Plus size={14} />
                                            </button>
                                            <button onClick={() => handleRemoveFromCart(item.id)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg">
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
                            placeholder="ابحث باسم المنتج أو الكود (SKU)..."
                            clearLabel="مسح البحث"
                            className="h-12 bg-secondary/50"
                        />

                        {isLoadingProducts ? (
                            <div className="py-8 flex justify-center text-primary">
                                <Loader2 className="animate-spin" size={28} />
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                                {visibleProducts.map(prod => {
                                    const inCart = cartByProductId.get(prod.id);
                                    return (
                                        <button
                                            key={prod.id}
                                            onClick={() => handleAddToCart(prod)}
                                            className={clsx(
                                                "p-3 rounded-xl border text-right transition-colors flex flex-col justify-between relative cv-auto",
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
                                                <div className="text-[11px] text-muted-foreground mt-1">متوفر: {prod.stock}</div>
                                            </div>
                                            <div className="mt-2 font-black text-primary text-sm">
                                                {prod.baseSellingPrice} ج.م
                                            </div>
                                        </button>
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
                                        لا توجد منتجات مطابقة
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
                            <span>تفاصيل طريقة الدفع</span>
                        </h2>

                        <div className="grid grid-cols-3 gap-2">
                            {PAYMENT_OPTIONS.map(method => (
                                <button
                                    key={method.id}
                                    disabled={walkIn && method.id === 'CREDIT'}
                                    onClick={() => {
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
                                    <span>{method.label}</span>
                                </button>
                            ))}
                        </div>

                        {walkIn && (
                            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                                البيع بدون عميل يتطلب سداد كامل المبلغ. اختار عميل للبيع الآجل.
                            </p>
                        )}
                        <div className="space-y-2 pt-2 border-t border-border">
                            <label className="block text-xs font-bold text-muted-foreground">المبلغ المدفوع (ج.م)</label>
                            <input
                                type="number"
                                value={walkIn ? totalAmount.toString() : amountPaid}
                                readOnly={walkIn}
                                onChange={e => setAmountPaid(e.target.value)}
                                placeholder={checkoutMethod === 'CREDIT' ? '0' : totalAmount.toFixed(2)}
                                className="w-full p-3 bg-secondary/50 border border-border rounded-xl font-black text-lg outline-none focus:ring-2 focus:ring-primary"
                            />
                        </div>

                        <div className="p-4 bg-secondary/30 rounded-xl border border-border space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">إجمالي الفاتورة:</span>
                                <span className="font-black text-base text-primary">{totalAmount.toFixed(2)} ج.م</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">الرصيد المتبقي بعد الفاتورة:</span>
                                <span className="font-bold text-red-600">
                                    {((selectedCustomer?.balance || 0) + totalAmount - checkoutPaid).toFixed(2)} ج.م
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Step 4: Confirm & Review */}
            {step === 4 && !completedInvoice && (
                <div className="space-y-4 zone-fade-in">
                    <div className="bg-card p-5 rounded-2xl border border-border shadow-sm space-y-4">
                        <h2 className="font-bold text-base flex items-center gap-2 text-green-600">
                            <Check size={20} />
                            <span>مراجعة وتأكيد الفاتورة</span>
                        </h2>

                        {selectedCustomer && (
                            <div className="p-3 bg-secondary/30 rounded-xl border border-border">
                                <div className="text-xs text-muted-foreground font-bold">العميل</div>
                                <div className="font-bold text-base">{selectedCustomer.name}</div>
                                {selectedCustomer.phone && <div className="text-xs text-muted-foreground">{selectedCustomer.phone}</div>}
                            </div>
                        )}

                        <div className="space-y-2">
                            <div className="text-xs font-bold text-muted-foreground">الأصناف ({cart.length})</div>
                            <div className="space-y-1.5 max-h-40 overflow-y-auto">
                                {cart.map(item => (
                                    <div key={item.id} className="flex justify-between items-center p-2 bg-secondary/20 rounded-lg text-sm">
                                        <div>
                                            <span className="font-bold">{item.name}</span>
                                            <span className="text-xs text-muted-foreground mx-1.5">×{item.quantity}</span>
                                        </div>
                                        <div className="font-bold">{(item.price * item.quantity).toFixed(2)} ج.م</div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="p-4 bg-primary/5 rounded-xl border border-primary/20 space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">إجمالي القيمة:</span>
                                <span className="font-black text-lg text-primary">{totalAmount.toFixed(2)} ج.م</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">طريقة الدفع:</span>
                                <span className="font-bold">{PAYMENT_METHOD_LABELS[checkoutMethod]}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">المبلغ المدفوع:</span>
                                <span className="font-bold text-green-600">{checkoutPaid.toFixed(2)} ج.م</span>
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
                        <h2 className="text-2xl font-black">تم إتمام الفاتورة بنجاح</h2>
                        <p className="text-sm text-muted-foreground mt-1">رقم الفاتورة: #{completedInvoice.id}</p>
                    </div>

                    <div className="flex gap-2 pt-2">
                        <button
                            onClick={() => router.push(`/invoices/${completedInvoice.id}/print` as any)}
                            className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-blue-700 transition-colors"
                        >
                            <Printer size={18} />
                            <span>طباعة الفاتورة</span>
                        </button>
                        <button
                            onClick={handleResetSale}
                            className="flex-1 py-3 bg-secondary text-foreground font-bold rounded-xl hover:bg-secondary/80 transition-colors"
                        >
                            فاتورة جديدة
                        </button>
                    </div>
                </div>
            )}

            {/* Bottom Actions Bar */}
            {!completedInvoice && (
                <div className="fixed bottom-[calc(64px+env(safe-area-inset-bottom))] md:bottom-0 left-0 right-0 p-3.5 md:p-4 bg-background border-t border-border z-20 print:hidden">
                    <div className="max-w-2xl mx-auto flex gap-3 items-center">
                        {step > 1 && (
                            <button
                                onClick={handlePrevStep}
                                disabled={isSubmitting}
                                className="p-3.5 bg-secondary text-foreground rounded-xl hover:bg-secondary/80 transition-colors"
                            >
                                <ArrowLeft className={clsx("w-5 h-5", isRtl && "rotate-180")} />
                            </button>
                        )}

                        <div className="flex-1 flex justify-between items-center px-3">
                            <div>
                                <div className="text-[11px] text-muted-foreground">الإجمالي ({totalQuantity})</div>
                                <div className="font-black text-base text-primary">{totalAmount.toFixed(2)} ج.م</div>
                            </div>
                        </div>

                        {step < 4 ? (
                            <button
                                onClick={handleNextStep}
                                disabled={step === 2 && cart.length === 0}
                                className="py-3.5 px-6 bg-primary text-primary-foreground font-bold text-sm rounded-xl shadow-sm hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
                            >
                                <span>الخطوة التالية</span>
                                <ArrowRight className={clsx("w-4 h-4", isRtl && "rotate-180")} />
                            </button>
                        ) : (
                            <button
                                onClick={() => void handleSubmitSale()}
                                disabled={isSubmitting}
                                className="py-3.5 px-6 bg-green-600 text-white font-bold text-sm rounded-xl shadow-sm hover:bg-green-700 transition-colors disabled:opacity-50 flex items-center gap-2"
                            >
                                {isSubmitting ? (
                                    <>
                                        <Loader2 className="w-5 h-5 animate-spin" />
                                        <span>جاري الحفظ...</span>
                                    </>
                                ) : (
                                    <>
                                        <Check className="w-5 h-5" />
                                        <span>تأكيد وطباعة</span>
                                    </>
                                )}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
