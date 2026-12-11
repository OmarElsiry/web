'use client';

import { useState, useEffect, useRef, Fragment, useCallback, useMemo } from 'react';
import { UserCheck, Trophy, Phone, Eye, X, FileDown, Calendar, DollarSign, Loader2, Award } from 'lucide-react';
import { getStaffList, getStaffSalesDetail } from '@/app/actions/staff';
import clsx from 'clsx';
import { useTranslations, useLocale } from 'next-intl';
import { printHtmlDocument } from '@/components/ui/PrintExport';

type Period = 'day' | 'week' | 'month' | '2months' | '6months' | 'all';

interface StaffMember {
    id: string;
    name: string | null;
    username: string;
    phone?: string | null;
}

interface InvoiceItem {
    id: string;
    quantity: number;
    subtotal: number | string | { toNumber: () => number };
    product?: { name: string; unit?: string | null };
}

interface Invoice {
    id: string;
    date: Date | string;
    customerName: string | null;
    totalAmount: number | string | { toNumber: () => number };
    items?: InvoiceItem[];
}

interface StaffSalesDetail {
    totalSales: number;
    totalTransactions: number;
    invoices: Invoice[];
}

const RANK_ICON_COLOR: Record<number, string> = {
    0: 'text-yellow-500 fill-yellow-500/10',
    1: 'text-slate-400 fill-slate-400/10',
    2: 'text-amber-800 fill-amber-700/10',
};

function StaffRankCell({ index }: { index: number }) {
    const iconColor = RANK_ICON_COLOR[index];
    if (iconColor) {
        return <Trophy className={iconColor} size={20} />;
    }
    return <span className="text-muted-foreground font-black text-xs min-w-[20px] text-center">{index + 1}</span>;
}

async function fetchAllStaffSales() {
    const staffList = await getStaffList();
    const entries = await Promise.all(
        staffList.map(async (s) => {
            const detail = await getStaffSalesDetail(s.id, 'all');
            return [s.id, { total: detail.totalSales, count: detail.totalTransactions }] as const;
        }),
    );
    return { staffList, salesMap: Object.fromEntries(entries) };
}

export default function StaffSalesPage() {
    const t = useTranslations('StaffSales');
    const ts = useTranslations('Sales');
    const locale = useLocale();
    const isRtl = locale === 'ar';

    const [staff, setStaff] = useState<StaffMember[]>([]);
    const [salesData, setSalesData] = useState<Record<string, { total: number, count: number }>>({});
    const [loading, setLoading] = useState(true);

    // Modal state
    const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null);
    const [modalPeriod, setModalPeriod] = useState<Period>('month');
    const [modalData, setModalData] = useState<StaffSalesDetail | null>(null);
    const [modalLoading, setModalLoading] = useState(false);

    const printRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let cancelled = false;
        fetchAllStaffSales()
            .then(({ staffList, salesMap }) => {
                if (cancelled) return;
                setStaff(staffList);
                setSalesData(salesMap);
            })
            .catch(() => {
                if (cancelled) return;
                setStaff([]);
                setSalesData({});
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const openModal = useCallback(async (staffMember: StaffMember) => {
        setSelectedStaff(staffMember);
        setModalPeriod('month');
        setModalLoading(true);
        try {
            const data = await getStaffSalesDetail(staffMember.id, 'month');
            setModalData(data as StaffSalesDetail);
        } catch {
            setModalData(null);
        } finally {
            setModalLoading(false);
        }
    }, []);

    const changePeriod = useCallback(async (period: Period) => {
        if (!selectedStaff) return;
        setModalPeriod(period);
        setModalLoading(true);
        const data = await getStaffSalesDetail(selectedStaff.id, period);
        setModalData(data as StaffSalesDetail);
        setModalLoading(false);
    }, [selectedStaff]);

    const handleOpenModal = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const id = e.currentTarget.dataset.id;
        if (id) {
            const found = staff.find(s => s.id === id);
            if (found) openModal(found);
        }
    }, [staff, openModal]);

    const handleChangePeriod = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const p = e.currentTarget.dataset.period as Period;
        if (p) changePeriod(p);
    }, [changePeriod]);

    const handleCloseModal = useCallback(() => setSelectedStaff(null), []);

    const exportPDF = useCallback(() => {
        if (!printRef.current || !selectedStaff) return;

        const printContent = printRef.current.innerHTML;
        const html = `
            <html>
            <head>
                <meta charset="utf-8" />
                <title>Staff Report - ${selectedStaff.name || selectedStaff.username}</title>
                <style>
                    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;700;900&display=swap');
                    body { font-family: 'Inter', sans-serif; padding: 40px; color: #1a1a1a; }
                    table { width: 100%; border-collapse: collapse; margin-top: 30px; }
                    th, td { border-bottom: 1px solid #eee; padding: 12px; text-align: ${isRtl ? 'right' : 'left'}; }
                    th { background-color: #f9fafb; font-weight: 900; text-transform: uppercase; font-size: 10px; letter-spacing: 0.1em; color: #6b7280; }
                    .header { border-bottom: 4px solid #3b82f6; padding-bottom: 20px; margin-bottom: 30px; }
                    h1 { font-weight: 900; text-transform: uppercase; letter-spacing: -0.05em; margin: 0; font-size: 32px; }
                    .staff-info { margin-top: 10px; }
                    .stats { display: flex; gap: 40px; margin: 30px 0; background: #f3f4f6; padding: 20px; border-radius: 12px; }
                    .stat-label { color: #6b7280; font-size: 10px; font-weight: 900; text-transform: uppercase; }
                    .stat-value { font-size: 24px; font-weight: 900; color: #3b82f6; }
                    [dir="rtl"] { direction: rtl; }
                </style>
            </head>
            <body dir="${isRtl ? 'rtl' : 'ltr'}">
                <div class="header">
                    <h1>${t('report.title')}</h1>
                    <div class="staff-info">
                        <p><strong>${selectedStaff.name || selectedStaff.username}</strong></p>
                        <p>${t('report.phone')} ${selectedStaff.phone || '—'}</p>
                        <p>${t('report.period')} ${t(`periods.${modalPeriod}`)}</p>
                        <p>${t('report.generated')} ${new Date().toLocaleString(locale)}</p>
                    </div>
                </div>
                <div class="stats">
                    <div>
                        <div class="stat-label">${t('modal.transactions')}</div>
                        <div class="stat-value">${modalData?.totalTransactions || 0}</div>
                    </div>
                    <div>
                        <div class="stat-label">${t('modal.totalSales')}</div>
                        <div class="stat-value">${ts('currency')} ${(modalData?.totalSales || 0).toLocaleString(locale)}</div>
                    </div>
                </div>
                ${printContent}
            </body>
            </html>
        `;
        printHtmlDocument(html);
    }, [selectedStaff, modalPeriod, modalData, isRtl, locale, t, ts]);

    const sortedStaff = useMemo(() => {
        return [...staff].sort((a, b) => {
            const aTotal = salesData[a.id]?.total || 0;
            const bTotal = salesData[b.id]?.total || 0;
            return bTotal - aTotal;
        });
    }, [staff, salesData]);

    const alignStart = isRtl ? "text-right" : "text-left";
    const alignEnd = isRtl ? "text-left" : "text-right";

    return (
        <div className="space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
            <div className="flex flex-col @xl:flex-row items-start @xl:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2.5 bg-primary/10 text-primary rounded-xl shadow-sm shrink-0">
                        <UserCheck size={22} />
                    </div>
                    <div className={clsx("min-w-0", alignStart)}>
                        <h2 className="text-[clamp(1.125rem,1.2vw+0.45rem,1.5rem)] font-black tracking-tighter uppercase text-foreground leading-tight">
                            {t('title')}
                        </h2>
                        <p className="text-xs sm:text-sm text-muted-foreground">{t('subtitle')}</p>
                    </div>
                </div>
            </div>

            <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-secondary/30 text-muted-foreground border-b border-border">
                            <tr>
                                <th className={clsx("px-4 py-3 font-black text-[10px] uppercase tracking-widest whitespace-nowrap", alignStart)}>{t('table.rank')}</th>
                                <th className={clsx("px-4 py-3 font-black text-[10px] uppercase tracking-widest whitespace-nowrap", alignStart)}>{t('table.staff')}</th>
                                <th className={clsx("px-4 py-3 font-black text-[10px] uppercase tracking-widest whitespace-nowrap", alignStart)}>{t('table.phone')}</th>
                                <th className={clsx("px-4 py-3 font-black text-[10px] uppercase tracking-widest whitespace-nowrap", alignEnd)}>{t('table.transactions')}</th>
                                <th className={clsx("px-4 py-3 font-black text-[10px] uppercase tracking-widest whitespace-nowrap", alignEnd)}>{t('table.totalSales', { currency: ts('currency') })}</th>
                                <th className={clsx("px-4 py-3 font-black text-[10px] uppercase tracking-widest whitespace-nowrap", alignStart)}>{t('table.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {loading ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                                        <div className="flex flex-col items-center justify-center gap-3">
                                            <Loader2 className="animate-spin text-primary" size={28} />
                                            <span className="font-bold uppercase text-xs tracking-widest">{t('loading')}</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : sortedStaff.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                                        <div className="flex flex-col items-center gap-2">
                                            <Award size={36} className="mb-1 opacity-20" />
                                            <p className="text-base font-black uppercase tracking-tight">{t('empty')}</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                sortedStaff.map((s, index) => (
                                    <tr key={s.id} className="cv-row hover:bg-muted/50 transition-colors group">
                                        <td className={clsx("px-4 py-3 whitespace-nowrap", alignStart)}>
                                            <div className="flex items-center gap-2">
                                                <StaffRankCell index={index} />
                                            </div>
                                        </td>
                                        <td className={clsx("px-4 py-3 font-bold text-foreground", alignStart)}>
                                            <div className="flex flex-col min-w-[140px]">
                                                <span className="truncate">{s.name || s.username}</span>
                                                <span className="text-[10px] font-mono text-muted-foreground uppercase truncate">@{s.username}</span>
                                            </div>
                                        </td>
                                        <td className={clsx("px-4 py-3 text-muted-foreground font-medium whitespace-nowrap", alignStart)}>{s.phone || '—'}</td>
                                        <td className={clsx("px-4 py-3 font-mono tabular-nums whitespace-nowrap", alignEnd)}>{(salesData[s.id]?.count || 0).toLocaleString(locale)}</td>
                                        <td className={clsx("px-4 py-3 font-mono font-black text-green-800 dark:text-green-300 tabular-nums whitespace-nowrap", alignEnd)}>
                                            {(salesData[s.id]?.total || 0).toLocaleString(locale)}
                                        </td>
                                        <td className={clsx("px-4 py-3 whitespace-nowrap", alignStart)}>
                                            <button
                                                data-id={s.id}
                                                onClick={handleOpenModal}
                                                className="p-2 hover:bg-secondary rounded-xl text-primary transition-colors"
                                                title={t('buttons.viewDetails')}
                                            >
                                                <Eye size={17} />
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Staff Detail Modal */}
            {selectedStaff && (
                <StaffDetailModal
                    selectedStaff={selectedStaff}
                    modalPeriod={modalPeriod}
                    modalData={modalData}
                    modalLoading={modalLoading}
                    isRtl={isRtl}
                    locale={locale}
                    currencyLabel={ts('currency')}
                    t={t}
                    printRef={printRef}
                    onExportPDF={exportPDF}
                    onClose={handleCloseModal}
                    onChangePeriod={handleChangePeriod}
                />
            )}
        </div>
    );
}

interface StaffDetailModalProps {
    selectedStaff: StaffMember;
    modalPeriod: Period;
    modalData: StaffSalesDetail | null;
    modalLoading: boolean;
    isRtl: boolean;
    locale: string;
    currencyLabel: string;
    t: ReturnType<typeof useTranslations<'StaffSales'>>;
    printRef: React.RefObject<HTMLDivElement | null>;
    onExportPDF: () => void;
    onClose: () => void;
    onChangePeriod: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

function StaffDetailModal({
    selectedStaff,
    modalPeriod,
    modalData,
    modalLoading,
    isRtl,
    locale,
    currencyLabel,
    t,
    printRef,
    onExportPDF,
    onClose,
    onChangePeriod,
}: StaffDetailModalProps) {
    const alignStart = isRtl ? "text-right" : "text-left";
    const alignEnd = isRtl ? "text-left" : "text-right";

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
            <div className="bg-card w-full max-w-4xl rounded-2xl border border-border shadow-md overflow-hidden max-h-[90vh] flex flex-col zone-sheet-in">
                <div className="p-4 sm:p-6 border-b border-border flex flex-wrap items-center justify-between gap-3 bg-secondary/10">
                    <div className={alignStart}>
                        <h3 className="text-xl font-black tracking-tighter uppercase">{selectedStaff.name || selectedStaff.username}</h3>
                        {selectedStaff.phone && (
                            <p className="text-xs font-bold text-muted-foreground flex items-center gap-1 mt-1">
                                <Phone size={12} className="text-primary" /> {selectedStaff.phone}
                            </p>
                        )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            onClick={onExportPDF}
                            className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-xl hover:bg-primary/90 transition-colors text-xs font-black uppercase tracking-widest shadow-sm whitespace-nowrap"
                        >
                            <FileDown size={15} />
                            {t('buttons.exportPDF')}
                        </button>
                        <button onClick={onClose} className="p-2 hover:bg-secondary rounded-full transition-colors text-muted-foreground hover:text-foreground">
                            <X size={20} />
                        </button>
                    </div>
                </div>

                {/* Period Tabs */}
                <div className="flex gap-2 p-3 sm:p-4 border-b border-border overflow-x-auto no-scrollbar bg-card">
                    {(['day', 'week', 'month', '2months', '6months', 'all'] as Period[]).map(p => (
                        <button
                            key={p}
                            data-period={p}
                            onClick={onChangePeriod}
                            className={clsx(
                                "px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors whitespace-nowrap shrink-0",
                                modalPeriod === p
                                    ? "bg-primary text-primary-foreground shadow-sm"
                                    : "bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground"
                            )}
                        >
                            {t(`periods.${p}`)}
                        </button>
                    ))}
                </div>

                {/* Stats Summary */}
                <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 bg-secondary/5">
                    <div className="bg-card border border-border rounded-xl p-4 shadow-sm group hover:border-primary/50 transition-colors">
                        <div className="flex items-center gap-2.5 mb-1.5">
                            <div className="p-1.5 bg-primary/10 text-primary rounded-lg">
                                <Calendar size={16} />
                            </div>
                            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{t('modal.transactions')}</span>
                        </div>
                        <div className="text-2xl font-black tabular-nums">
                            {modalLoading ? '...' : (modalData?.totalTransactions || 0).toLocaleString(locale)}
                        </div>
                    </div>
                    <div className="bg-card border border-border rounded-xl p-4 shadow-sm group hover:border-green-500/50 transition-colors">
                        <div className="flex items-center gap-2.5 mb-1.5">
                            <div className="p-1.5 bg-green-50 text-green-800 dark:text-green-300 rounded-lg dark:bg-green-950/20">
                                <DollarSign size={16} />
                            </div>
                            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{t('modal.totalSales')}</span>
                        </div>
                        <div className={clsx("text-2xl font-black text-green-800 dark:text-green-300 tabular-nums flex items-center gap-2", isRtl ? "flex-row-reverse" : "flex-row")}>
                            <span className="text-xs font-bold opacity-60">{currencyLabel}</span>
                            <span>{modalLoading ? '...' : (modalData?.totalSales || 0).toLocaleString(locale)}</span>
                        </div>
                    </div>
                </div>

                {/* Invoices List */}
                <div ref={printRef} className="flex-1 overflow-y-auto overflow-x-auto px-4 sm:px-6 pb-6">
                    <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-card z-10">
                            <tr className="border-b border-border">
                                <th className={clsx("py-3 font-black text-[10px] uppercase tracking-widest text-muted-foreground whitespace-nowrap", alignStart)}>{t('modal.date')}</th>
                                <th className={clsx("py-3 font-black text-[10px] uppercase tracking-widest text-muted-foreground whitespace-nowrap", alignStart)}>{t('modal.customer')}</th>
                                <th className={clsx("py-3 font-black text-[10px] uppercase tracking-widest text-muted-foreground whitespace-nowrap", alignEnd)}>{t('modal.amount')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {modalLoading ? (
                                <tr>
                                    <td colSpan={3} className="py-12 text-center text-muted-foreground">
                                        <div className="flex flex-col items-center justify-center gap-3">
                                            <Loader2 className="animate-spin text-primary" size={32} />
                                            <span className="font-bold uppercase text-[10px] tracking-widest">{t('modal.loading')}</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : !modalData?.invoices?.length ? (
                                <tr>
                                    <td colSpan={3} className="py-12 text-center text-muted-foreground font-black uppercase text-[10px] tracking-widest">
                                        {t('modal.noSales')}
                                    </td>
                                </tr>
                            ) : (
                                modalData.invoices.map((inv: Invoice) => (
                                    <Fragment key={inv.id}>
                                        <tr className="cv-row hover:bg-muted/30 transition-colors group">
                                            <td className={clsx("py-4 font-bold", alignStart)}>{new Date(inv.date).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' })}</td>
                                            <td className={clsx("py-4 font-medium", alignStart)}>{inv.customerName || '—'}</td>
                                            <td className={clsx("py-4 font-black text-green-800 dark:text-green-300 tabular-nums flex items-center gap-1", isRtl ? "justify-end flex-row-reverse" : "justify-end flex-row")}>
                                                <span className="text-xs">+</span>
                                                <span className="text-xs font-bold">{currencyLabel}</span>
                                                <span>{Number(inv.totalAmount).toLocaleString(locale)}</span>
                                            </td>
                                        </tr>
                                        <tr className="bg-secondary/5">
                                            <td colSpan={3} className="p-0">
                                                <div className={clsx(
                                                    "mb-4 mt-1 mx-4 p-4 rounded-xl border border-border/50 bg-card/50",
                                                    isRtl ? "border-r-4 border-r-primary/20" : "border-l-4 border-l-primary/20"
                                                )}>
                                                    {inv.items?.map((item: InvoiceItem) => (
                                                        <div key={item.id} className="flex justify-between py-2 border-b border-border/30 last:border-0 text-[11px]">
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-black text-foreground uppercase tracking-tight">{item.product?.name || 'Unknown'}</span>
                                                                <span className="text-muted-foreground opacity-50 font-black">×</span>
                                                                <span className="font-bold text-primary">{item.quantity.toLocaleString(locale)}</span>
                                                                {item.product?.unit && <span className="text-[9px] font-black uppercase text-muted-foreground">({item.product.unit})</span>}
                                                            </div>
                                                            <div className={clsx("font-black tabular-nums flex items-center gap-1", isRtl ? "flex-row-reverse" : "flex-row")}>
                                                                <span className="text-[9px] font-bold opacity-60">{currencyLabel}</span>
                                                                <span>{Number(item.subtotal).toLocaleString(locale)}</span>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </td>
                                        </tr>
                                    </Fragment>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
