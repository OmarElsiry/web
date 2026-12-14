'use client';

import { AccountLedger } from '@/components/AccountLedger';
import { Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import {
    User, Phone, MapPin, ShoppingBag,
    ArrowLeft, CreditCard, Clock, Receipt, Printer,
    ChevronRight, Loader2,
    CalendarDays, Tag, Banknote, CheckCircle2
} from 'lucide-react';
import { getCustomerProfile } from '@/app/actions/customers';
import { Link } from '@/i18n/routing';
import clsx from 'clsx';
import { useTranslations, useLocale } from 'next-intl';
import { sliceVisibleItems } from '@/lib/mobile-erp';
import { RecordPaymentModal } from '@/components/customers/RecordPaymentModal';
import { PaymentCorrectionButton, PaymentCorrectionDialog, paymentCorrectionNotice } from '@/components/payments/PaymentCorrectionDialog';
import { getPaymentMethodLabel, type CustomerPaymentRecord } from '@/lib/customer-payments';

const PAGE_SIZE = 20;

function formatAccountTypeLabel(type: string, isRtl: boolean): string {
    switch (type) {
        case 'GROUP_MEMBER':
            return isRtl ? 'عميل مجموعة' : 'Group Member';
        case 'INDIVIDUAL':
            return isRtl ? 'عميل فردي' : 'Individual';
        case 'USER':
            return isRtl ? 'حساب مستخدم' : 'User Account';
        case 'CUSTOMER':
            return isRtl ? 'عميل' : 'Customer';
        default:
            return type.replaceAll('_', ' ');
    }
}

interface InvoiceItem {
    quantity: number;
    product: string;
    price: number;
    subtotal: number;
}

interface Invoice {
    id: string;
    date: string | Date;
    method: string;
    seller: string;
    total: number | string;
    paid: number | string;
    currentBalance: number;
    refundedAmount: number;
    items: InvoiceItem[];
}

interface CustomerProfile {
    id: string;
    name: string;
    phone: string;
    address: string;
    type: string;
    balance: number;
    joinedAt: string | Date | null;
}

interface ProfileData {
    profile: CustomerProfile;
    invoices: Invoice[];
    payments?: CustomerPaymentRecord[];
}

function ProfileContent() {
    const t = useTranslations('CustomerProfile');
    const ts = useTranslations('Sales');
    const locale = useLocale();
    const isRtl = locale === 'ar';
    const searchParams = useSearchParams();
    const id = searchParams.get('id');

    const [data, setData] = useState<ProfileData | null>(null);
    const [loading, setLoading] = useState(() => Boolean(id));
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
    const [paymentModalOpen, setPaymentModalOpen] = useState(false);
    const [correctingPaymentId, setCorrectingPaymentId] = useState<string | null>(null);
    const [paymentNotice, setPaymentNotice] = useState('');

    const refreshProfile = useCallback(async () => {
        if (!id) return;
        try {
            const res = await getCustomerProfile(id);
            setData(res);
        } catch {
            // Keep existing view if refresh fails
        }
    }, [id]);

    useEffect(() => {
        if (!id) return;
        let cancelled = false;
        getCustomerProfile(id)
            .then(res => {
                if (!cancelled) setData(res);
            })
            .catch(() => {
                if (!cancelled) setData(null);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [id]);

    const handleOpenPaymentModal = useCallback(() => setPaymentModalOpen(true), []);
    const handleClosePaymentModal = useCallback(() => setPaymentModalOpen(false), []);
    const handlePaymentRecorded = useCallback(
        (res: { remainingBalance: number }) => {
            setData((prev) =>
                prev
                    ? {
                          ...prev,
                          profile: { ...prev.profile, balance: res.remainingBalance },
                      }
                    : prev,
            );
            void refreshProfile();
        },
        [refreshProfile],
    );

    const handlePrintStatement = useCallback(() => {
        const printContents = document.getElementById('print-statement-content');
        if (printContents) {
            const originalContents = document.body.innerHTML;
            document.body.innerHTML = printContents.innerHTML;
            window.print();
            document.body.innerHTML = originalContents;
            window.location.reload(); // Reload to restore React state since DOM manipulation breaks it
        }
    }, []);

    const invoices = data?.invoices ?? [];
    const payments = data?.payments ?? [];
    const totalSpent = useMemo(
        () => invoices.reduce((sum: number, inv: Invoice) => sum + Number(inv.total), 0),
        [invoices],
    );
    const totalDebtPayments = useMemo(
        () => payments.reduce((sum, p) => sum + Number(p.amount), 0),
        [payments],
    );
    const visibleSlice = useMemo(
        () => sliceVisibleItems(invoices, visibleCount),
        [invoices, visibleCount],
    );

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center h-[80vh] gap-4">
                <Loader2 className="animate-spin text-primary" size={48} />
                <p className="text-muted-foreground font-black text-xl tracking-tighter uppercase">{t('loading')}</p>
            </div>
        );
    }

    if (!data) return <div className="p-8 text-center font-black uppercase tracking-widest text-muted-foreground">{t('notFound')}</div>;

    const { profile } = data;

    return (
        <div className="space-y-5 max-w-7xl mx-auto pb-12" dir={isRtl ? 'rtl' : 'ltr'}>
            {/* Nav Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Link href="/customers" prefetch={false} className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors font-black text-xs uppercase tracking-widest group">
                    <div className={clsx(
                        "p-1.5 rounded-full group-hover:bg-primary/10 transition-colors",
                        isRtl && "rotate-180"
                    )}>
                        <ArrowLeft size={18} />
                    </div>
                    {t('backButton')}
                </Link>
                <div className="flex flex-wrap items-center gap-2">
                    {profile.balance > 0 && (
                        <button
                            type="button"
                            onClick={handleOpenPaymentModal}
                            data-testid="profile-record-payment-btn"
                            className="px-4 py-2 flex items-center gap-1.5 bg-emerald-700 text-white hover:bg-emerald-700 font-bold text-xs rounded-xl transition-colors shadow-sm whitespace-nowrap"
                        >
                            <Banknote size={15} />
                            <span>{isRtl ? 'تسجيل دفعة' : 'Record Payment'}</span>
                        </button>
                    )}
                    <button 
                        type="button"
                        onClick={handlePrintStatement}
                        className="px-4 py-2 flex items-center gap-1.5 bg-secondary text-foreground hover:bg-primary hover:text-primary-foreground font-black text-xs uppercase tracking-wider rounded-xl transition-colors shadow-sm whitespace-nowrap"
                    >
                        <Printer size={15} />
                        {t('printStatement')}
                    </button>
                    <div className={clsx(
                        "px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border whitespace-nowrap",
                        profile.type === 'USER' ? "bg-primary/10 text-primary border-primary/20" : "bg-orange-500/10 text-orange-800 dark:text-orange-300 border-orange-500/20"
                    )}>
                        {formatAccountTypeLabel(profile.type, isRtl)}
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 @3xl:grid-cols-12 gap-5">
                {/* Left Column: Profile Card */}
                <div className="@3xl:col-span-4 space-y-4">
                    <div className="bg-card border border-border rounded-2xl p-5 relative overflow-hidden shadow-sm group hover:border-primary/30 transition-colors">
                        <div className={clsx(
                            "absolute top-0 p-5 text-primary/5 pointer-events-none",
                            isRtl ? "left-0" : "right-0"
                        )}>
                            <User size={120} />
                        </div>

                        <div className="flex flex-col items-center text-center relative z-10">
                            <div className="w-16 h-16 bg-gradient-to-br from-primary to-orange-600 rounded-2xl flex items-center justify-center shadow-sm mb-3 text-white font-black text-2xl">
                                {profile.name[0]}
                            </div>
                            <h2 className="text-xl sm:text-2xl font-black tracking-tighter uppercase mb-1 line-clamp-2">{profile.name}</h2>
                            <p className="text-sm text-muted-foreground flex items-center gap-1.5 font-bold tabular-nums">
                                <Phone size={13} className="text-primary" />
                                {profile.phone || t('profile.noPhone')}
                            </p>
                        </div>

                        <div className="mt-5 space-y-2.5">
                            <div className="flex items-start gap-3 p-3.5 bg-secondary/30 rounded-xl border border-border/50 group/item hover:border-primary/30 transition-colors">
                                <MapPin className="text-primary shrink-0 mt-0.5" size={16} />
                                <div className="min-w-0">
                                    <h4 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-0.5">{t('profile.addressLabel')}</h4>
                                    <p className="text-xs sm:text-sm font-bold leading-relaxed break-words">{profile.address || t('profile.noAddress')}</p>
                                </div>
                            </div>

                            <div className="flex items-start gap-3 p-3.5 bg-secondary/30 rounded-xl border border-border/50 group/item hover:border-primary/30 transition-colors">
                                <CalendarDays className="text-primary shrink-0 mt-0.5" size={16} />
                                <div className="min-w-0">
                                    <h4 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-0.5">{t('profile.joinedLabel')}</h4>
                                    <p className="text-xs sm:text-sm font-bold tabular-nums">
                                        {profile.joinedAt ? new Date(profile.joinedAt).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) : t('profile.na')}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="mt-5 pt-5 border-t border-border grid grid-cols-2 gap-3">
                            <div className="text-center">
                                <div className="text-[10px] font-black uppercase text-muted-foreground tracking-widest mb-1">{t('profile.lifetimeValue')}</div>
                                <div className="text-xl font-black text-green-800 dark:text-green-300 tabular-nums">
                                    <span className="text-xs mr-1">{ts('currency')}</span>
                                    {totalSpent.toLocaleString(locale)}
                                </div>
                            </div>
                            <div className={clsx("text-center", isRtl ? "border-r" : "border-l", "border-border")}>
                                <div className="text-[10px] font-black uppercase text-muted-foreground tracking-widest mb-1">{t('profile.currentBalance')}</div>
                                <div className={clsx(
                                    "text-xl font-black tabular-nums",
                                    profile.balance > 0 ? "text-red-700 dark:text-red-300" : "text-green-800 dark:text-green-300"
                                )}>
                                    <span className="text-xs mr-1">{ts('currency')}</span>
                                    {Number(profile.balance).toLocaleString(locale)}
                                </div>
                            </div>
                        </div>

                        {profile.balance > 0 && (
                            <button
                                type="button"
                                onClick={handleOpenPaymentModal}
                                className="mt-4 w-full h-10 rounded-xl bg-emerald-700 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
                            >
                                <Banknote size={16} />
                                <span>{isRtl ? 'تسجيل دفعة سداد من المديونية' : 'Record Debt Payment'}</span>
                            </button>
                        )}
                    </div>

                    <AccountLedger key={profile.id} kind="customer" id={profile.id} balance={profile.balance} onChange={refreshProfile} />
                    {paymentNotice && <p role="status" className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">{paymentNotice}</p>}
                    <CustomerPaymentHistoryCard
                        onCorrect={setCorrectingPaymentId}
                        payments={payments}
                        totalDebtPayments={totalDebtPayments}
                        locale={locale}
                        currency={ts('currency')}
                        isRtl={isRtl}
                    />
                </div>

                {/* Right Column: Purchase History */}
                <div className="@3xl:col-span-8 space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="text-lg sm:text-xl font-black tracking-tighter uppercase flex items-center gap-2.5">
                            <Receipt size={22} className="text-primary shrink-0" />
                            {t('history.title')} <span className="text-muted-foreground font-bold tabular-nums">({invoices.length.toLocaleString(locale)})</span>
                        </h3>
                    </div>

                    <div className="space-y-4">
                        {visibleSlice.items.map((invoice: Invoice) => (
                            <div key={invoice.id} className="cv-auto bg-card border border-border rounded-2xl overflow-hidden shadow-sm transition-colors group hover:border-primary/30">
                                <div className="p-4 flex flex-col @xl:flex-row @xl:items-center justify-between gap-3 bg-secondary/20">
                                    <div className="flex items-center gap-3.5 min-w-0">
                                        <div className="p-2.5 bg-background border border-border rounded-xl group-hover:border-primary/30 transition-colors shadow-sm shrink-0">
                                            <ShoppingBag size={20} className="text-primary" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h4 className="font-black text-base sm:text-lg tracking-tight uppercase">{t('history.invoiceNumber', { number: invoice.id.slice(-6).toUpperCase() })}</h4>
                                                <span className="px-2.5 py-0.5 bg-green-500/10 text-green-800 dark:text-green-300 text-[10px] font-black rounded-full uppercase tracking-widest border border-green-500/20">{t('history.status.completed')}</span>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground mt-1 font-bold tabular-nums">
                                                <span className="flex items-center gap-1"><Clock size={12} className="text-primary" /> {new Date(invoice.date).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                                                <span className="w-1 h-1 bg-border rounded-full" />
                                                <span className="flex items-center gap-1 uppercase"><CreditCard size={12} className="text-primary" /> {invoice.method}</span>
                                                <span className="w-1 h-1 bg-border rounded-full" />
                                                <span className="flex items-center gap-1 uppercase italic underline decoration-primary/30">{t('history.seller', { name: invoice.seller })}</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className={clsx("flex flex-col gap-0.5 shrink-0", isRtl ? "items-start text-left" : "items-end text-right")}>
                                        <div className="text-xl font-black text-primary tabular-nums">
                                            <span className="text-xs mr-1">{ts('currency')}</span>
                                            {Number(invoice.total).toLocaleString(locale)}
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">{t('history.paid', { amount: Number(invoice.paid).toLocaleString(locale), currency: ts('currency') })}</span>
                                            {invoice.refundedAmount > 0 && <span className="text-xs font-bold">
                                                {isRtl ? 'مرتجع' : 'Returned'} {invoice.refundedAmount.toLocaleString(locale)}
                                            </span>}
                                            {invoice.currentBalance > 0 && (
                                                <span className="px-2 py-0.5 bg-red-500/10 text-red-700 dark:text-red-300 text-[9px] font-black rounded-full uppercase tracking-tighter italic border border-red-500/20">
                                                    {isRtl ? 'الرصيد وقت البيع' : 'Balance at issue'} {invoice.currentBalance.toLocaleString(locale)} {ts('currency')}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <div className="p-4 border-t border-border grid grid-cols-1 md:grid-cols-2 gap-4 bg-background">
                                    <div className="space-y-2">
                                        <div className="text-[10px] font-black uppercase text-muted-foreground tracking-widest flex items-center gap-1.5 mb-1">
                                            <Tag size={12} className="text-primary" /> {t('history.itemsTitle')}
                                        </div>
                                        {invoice.items.map((item: InvoiceItem, i: number) => (
                                            <div key={i} className="flex justify-between items-center text-xs sm:text-sm p-2.5 rounded-xl bg-secondary/10 border border-border/30 hover:border-primary/20 transition-colors gap-2">
                                                <div className="font-bold flex items-center gap-2.5 min-w-0">
                                                    <span className="w-6 h-6 flex items-center justify-center bg-primary text-primary-foreground rounded-md text-[10px] font-black shadow-sm shrink-0">{item.quantity.toLocaleString(locale)}</span>
                                                    <span className="truncate">{item.product}</span>
                                                </div>
                                                <div className="font-black text-muted-foreground tabular-nums shrink-0">{ts('currency')} {Number(item.subtotal).toLocaleString(locale)}</div>
                                            </div>
                                        ))}
                                    </div>
                                    <div className={clsx("hidden md:flex flex-col justify-end gap-2", isRtl ? "items-start" : "items-end")}>
                                        <Link prefetch={false}
                                            href={`/invoices?search=${invoice.id.slice(-6).toUpperCase()}`}
                                            className="flex items-center gap-1.5 px-3.5 py-2 bg-secondary rounded-xl text-[10px] font-black uppercase tracking-widest text-primary hover:bg-primary hover:text-primary-foreground transition-colors shadow-sm"
                                        >
                                            {t('history.viewOriginal')} 
                                            <ChevronRight size={13} className={clsx(isRtl && "rotate-180")} />
                                        </Link>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>

                    {visibleSlice.hasMore && (
                        <div className="flex justify-center pt-2">
                            <button
                                type="button"
                                onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
                                className="px-5 py-2 rounded-xl border border-border bg-card hover:bg-secondary text-xs font-bold"
                            >
                                {isRtl ? `عرض المزيد (${visibleSlice.remainingCount})` : `Load more (${visibleSlice.remainingCount})`}
                            </button>
                        </div>
                    )}

                    {invoices.length === 0 && (
                        <div className="text-center py-16 bg-secondary/10 rounded-2xl border border-dashed border-border group">
                            <ShoppingBag className="mx-auto text-muted-foreground/20 mb-4" size={48} />
                            <p className="font-black uppercase tracking-widest text-sm text-muted-foreground">{t('history.empty')}</p>
                        </div>
                    )}
                </div>
            </div>

            <PrintableAccountStatement
                isRtl={isRtl}
                locale={locale}
                profile={profile}
                invoices={invoices}
                payments={payments}
                totalSpent={totalSpent}
                currency={ts('currency')}
                t={t}
            />

            {correctingPaymentId && (
                <PaymentCorrectionDialog
                    key={correctingPaymentId}
                    kind="customer"
                    paymentId={correctingPaymentId}
                    onClose={() => setCorrectingPaymentId(null)}
                    onSaved={({ balance }, operation) => {
                        setCorrectingPaymentId(null);
                        setPaymentNotice(paymentCorrectionNotice(operation, isRtl));
                        handlePaymentRecorded({ remainingBalance: balance });
                    }}
                />
            )}
            {paymentModalOpen && (
                <RecordPaymentModal
                    customer={{ id: profile.id, name: profile.name, balance: profile.balance }}
                    locale={locale}
                    currency={ts('currency')}
                    onClose={handleClosePaymentModal}
                    onSuccess={handlePaymentRecorded}
                />
            )}
        </div>
    );
}

function CustomerPaymentHistoryCard({
    onCorrect,
    payments,
    totalDebtPayments,
    locale,
    currency,
    isRtl,
}: {
    onCorrect: (id: string) => void;
    payments: CustomerPaymentRecord[];
    totalDebtPayments: number;
    locale: string;
    currency: string;
    isRtl: boolean;
}) {
    return (
        <div
            data-testid="customer-payment-history"
            className="bg-card border border-border rounded-2xl p-4 shadow-sm space-y-3"
        >
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-foreground flex items-center gap-2">
                    <Banknote size={16} className="text-emerald-800 shrink-0" />
                    <span>{isRtl ? 'سجل الدفعات المسددة' : 'Debt Payments History'}</span>
                    <span className="text-xs font-bold text-muted-foreground m3-num">
                        ({payments.length.toLocaleString(locale)})
                    </span>
                </h3>
                {totalDebtPayments > 0 && (
                    <span className="text-xs font-extrabold text-emerald-800 dark:text-emerald-400 m3-num">
                        {totalDebtPayments.toLocaleString(locale)} {currency}
                    </span>
                )}
            </div>

            {payments.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3 text-center bg-secondary/20 rounded-xl border border-dashed border-border">
                    {isRtl ? 'لا توجد دفعات سداد مسجلة لهذا العميل بعد.' : 'No standalone debt payments recorded yet.'}
                </p>
            ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                    {payments.map((payment) => (
                        <div
                            key={payment.id}
                            className="p-3 rounded-xl bg-secondary/25 border border-border/70 space-y-1"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-emerald-800 dark:text-emerald-400 m3-num">
                                    <CheckCircle2 size={14} className="shrink-0" />
                                    +{payment.amount.toLocaleString(locale)} {currency}
                                </span>
                                <span className="text-[11px] font-semibold text-muted-foreground">
                                    {getPaymentMethodLabel(payment.method, isRtl)}
                                </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground m3-num">
                                <span>
                                    {isRtl ? 'المديونية:' : 'Balance:'}{' '}
                                    <span dir="ltr" className="inline-block font-bold text-foreground">
                                        {payment.previousBalance.toLocaleString(locale)} → {payment.remainingBalance.toLocaleString(locale)}
                                    </span>
                                </span>
                                <span>
                                    {new Date(payment.eventDate ?? payment.recordedAt).toLocaleDateString(locale, {
                                        day: 'numeric',
                                        month: 'short',
                                        year: 'numeric',
                                    })}
                                </span>
                            </div>
                            {payment.notes && (
                                <p className="text-[11px] text-muted-foreground pt-0.5 break-words">
                                    {payment.notes}
                                </p>
                            )}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-[10px] text-muted-foreground">
                                    {isRtl ? `بواسطة: ${payment.recordedBy}` : `By: ${payment.recordedBy}`}
                                </p>
                                <PaymentCorrectionButton onClick={() => onCorrect(payment.id)} />
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function PrintableAccountStatement({
    isRtl,
    locale,
    profile,
    invoices,
    payments,
    totalSpent,
    currency,
    t,
}: {
    isRtl: boolean;
    locale: string;
    profile: CustomerProfile;
    invoices: Invoice[];
    payments: CustomerPaymentRecord[];
    totalSpent: number;
    currency: string;
    t: ReturnType<typeof useTranslations>;
}) {
    return (
        <div id="print-statement-content" className="hidden">
            <style>{`
                @media print {
                    body { background: white; color: black; font-family: sans-serif; }
                    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 20px; }
                    th, td { border: 1px solid #ddd; padding: 10px; text-align: ${isRtl ? 'right' : 'left'}; }
                    th { background-color: #f8f9fa; font-weight: 900; text-transform: uppercase; }
                    .text-right { text-align: right; }
                    .text-left { text-align: left; }
                    .text-center { text-align: center; }
                    .font-bold { font-weight: bold; }
                    .font-black { font-weight: 900; }
                    .header-box { border: 2px solid #000; padding: 20px; margin-bottom: 30px; border-radius: 10px; }
                    .total-box { border: 2px solid #000; padding: 15px; margin-top: 30px; text-align: ${isRtl ? 'right' : 'left'}; border-radius: 10px; }
                    .watermark { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-45deg); font-size: 10rem; color: rgba(0,0,0,0.03); z-index: -1; pointer-events: none; font-weight: 900; }
                    .uppercase { text-transform: uppercase; }
                }
            `}</style>

            <div className="watermark">{t('report.watermark')}</div>

            <div className="header-box" dir={isRtl ? 'rtl' : 'ltr'}>
                <h1 className="text-3xl font-black mb-6 text-center uppercase tracking-tighter border-b-2 border-black pb-4">{t('report.title')}</h1>
                <div className="grid grid-cols-2 gap-6">
                    <div className="space-y-2">
                        <div className="text-[10px] font-black uppercase text-gray-600">{t('report.customerName')}</div>
                        <div className="text-lg font-black">{profile.name}</div>
                    </div>
                    <div className="space-y-2">
                        <div className="text-[10px] font-black uppercase text-gray-600">{t('report.date')}</div>
                        <div className="text-lg font-black" suppressHydrationWarning>{new Date().toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                    </div>
                    <div className="space-y-2">
                        <div className="text-[10px] font-black uppercase text-gray-600">{t('report.phone')}</div>
                        <div className="text-lg font-black">{profile.phone || t('report.na')}</div>
                    </div>
                    <div className="space-y-2">
                        <div className="text-[10px] font-black uppercase text-gray-600">{t('report.address')}</div>
                        <div className="text-lg font-black">{profile.address || t('report.na')}</div>
                    </div>
                </div>
            </div>

            <table dir={isRtl ? 'rtl' : 'ltr'}>
                <thead>
                    <tr>
                        <th className="text-center">{t('report.table.index')}</th>
                        <th>{t('report.table.date')}</th>
                        <th>{t('report.table.invoice')}</th>
                        <th className={isRtl ? 'text-left' : 'text-right'}>{t('report.table.total')}</th>
                        <th className={isRtl ? 'text-left' : 'text-right'}>{t('report.table.paid')}</th>
                        <th className={isRtl ? 'text-left' : 'text-right'}>{isRtl ? 'المرتجعات' : 'Returns'}</th>
                        <th>{isRtl ? 'الرصيد وقت البيع' : 'Balance at issue'}</th>
                    </tr>
                </thead>
                <tbody>
                    {invoices.map((inv: Invoice, idx: number) => (
                        <tr key={inv.id}>
                            <td className="text-center font-bold">{(idx + 1).toLocaleString(locale)}</td>
                            <td className="font-bold">{new Date(inv.date).toLocaleDateString(locale)}</td>
                            <td className="font-mono text-sm font-black uppercase">{inv.id.slice(-8).toUpperCase()}</td>
                            <td className={clsx("font-black", isRtl ? 'text-left' : 'text-right')}>{Number(inv.total).toLocaleString(locale, { minimumFractionDigits: 2 })}</td>
                            <td className={clsx("text-green-700 font-bold", isRtl ? 'text-left' : 'text-right')}>{Number(inv.paid).toLocaleString(locale, { minimumFractionDigits: 2 })}</td>
                            <td>{inv.refundedAmount.toLocaleString(locale)}</td>
                            <td className={clsx("text-red-700 dark:text-red-300 font-black", isRtl ? 'text-left' : 'text-right')}>{Number(inv.currentBalance || 0).toLocaleString(locale, { minimumFractionDigits: 2 })}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <PrintablePaymentsTable
                payments={payments}
                locale={locale}
                isRtl={isRtl}
            />

            <div className="total-box" dir={isRtl ? 'rtl' : 'ltr'}>
                <div className="flex justify-between items-center mb-2">
                    <span className="text-sm font-black uppercase text-gray-600">{t('report.totalPurchases')}</span>
                    <span className="text-xl font-black">{totalSpent.toLocaleString(locale, { minimumFractionDigits: 2 })} {currency}</span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t-2 border-black mt-2">
                    <span className="text-lg font-black uppercase">{t('report.totalDue')}</span>
                    <span className="text-2xl font-black text-red-700 dark:text-red-300">{Number(profile.balance).toLocaleString(locale, { minimumFractionDigits: 2 })} {currency}</span>
                </div>
            </div>
        </div>
    );
}

function PrintablePaymentsTable({
    payments,
    locale,
    isRtl,
}: {
    payments: CustomerPaymentRecord[];
    locale: string;
    isRtl: boolean;
}) {
    if (payments.length === 0) return null;
    const alignClass = isRtl ? 'text-left' : 'text-right';

    return (
        <table dir={isRtl ? 'rtl' : 'ltr'}>
            <thead>
                <tr>
                    <th className="text-center">#</th>
                    <th>{isRtl ? 'تاريخ الدفعة' : 'Payment Date'}</th>
                    <th>{isRtl ? 'طريقة الدفع' : 'Method'}</th>
                    <th className={alignClass}>{isRtl ? 'المبلغ المسدد' : 'Paid Amount'}</th>
                    <th className={alignClass}>{isRtl ? 'المتبقي بعد الدفعة' : 'Remaining'}</th>
                    <th>{isRtl ? 'ملاحظات' : 'Notes'}</th>
                </tr>
            </thead>
            <tbody>
                {payments.map((p, idx) => (
                    <tr key={p.id}>
                        <td className="text-center font-bold">{(idx + 1).toLocaleString(locale)}</td>
                        <td className="font-bold">{new Date(p.eventDate ?? p.recordedAt).toLocaleDateString(locale)}</td>
                        <td>{getPaymentMethodLabel(p.method, isRtl)}</td>
                        <td className={clsx('text-green-700 font-bold', alignClass)}>
                            {p.amount.toLocaleString(locale, { minimumFractionDigits: 2 })}
                        </td>
                        <td className={clsx('font-black', alignClass)}>
                            {p.remainingBalance.toLocaleString(locale, { minimumFractionDigits: 2 })}
                        </td>
                        <td>{p.notes || '-'}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

export default function CustomerProfilePage() {
    return (
        <Suspense fallback={
            <div className="flex flex-col items-center justify-center h-[80vh] gap-4">
                <Loader2 className="animate-spin text-primary" size={48} />
                <p className="text-muted-foreground font-black text-xl tracking-tighter uppercase">Loading Profile...</p>
            </div>
        }>
            <ProfileContent />
        </Suspense>
    );
}
