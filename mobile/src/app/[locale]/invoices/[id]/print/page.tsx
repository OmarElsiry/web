/* eslint-disable react-perf/jsx-no-new-function-as-prop */
'use client';

import { Link } from '@/i18n/routing';
import { useLocale } from 'next-intl';
import { Fragment, useId, useEffect, useState } from 'react';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { cairoTime, invoiceFinancials, invoiceStatus } from '@/lib/invoice-summary';
import { useParams } from 'next/navigation';
import { getInvoiceById } from '@/app/actions/invoices';
import { Loader2, Printer, Settings2, X, ChevronDown } from 'lucide-react';
import { tafqeet } from '@/lib/tafqeet';

function PrintField({
    label, value, update, visible, toggle, placeholder,
}: {
    label: string;
    value: string;
    update: (value: string) => void;
    placeholder?: string;
    visible?: boolean;
    toggle?: (include: boolean) => void;
}) {
    const id = useId();
    const ar = useLocale() === 'ar';
    return (
        <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2">
                <label htmlFor={id} className="text-[15px] font-medium text-gray-800">{label}</label>
                {toggle && (
                    <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-sm font-semibold text-gray-700">
                        <input
                            type="checkbox"
                            className="size-6 accent-[#b9470d]"
                            aria-label={ar ? `إظهار ${label} في الفاتورة` : `Include ${label} on invoice`}
                            checked={visible}
                            onChange={e => toggle(e.target.checked)}
                        />
                        {ar ? 'إظهار' : 'Include'}
                    </label>
                )}
            </div>
            <input
                id={id}
                type="text"
                dir="auto"
                placeholder={placeholder}
                value={value}
                onChange={e => update(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 text-[16px] focus-visible:outline-2 focus-visible:outline-orange-700"
            />
        </div>
    );
}


export default function InvoicePrintPage() {
    const { id, locale } = useParams<{ id: string; locale: string }>();
    const ar = locale === 'ar';
    const label = (arabic: string, english: string) => ar ? arabic : english;
    type Document = Awaited<ReturnType<typeof getInvoiceById>>;
    const [invoice, setInvoice] = useState<Document>(null);
    const [loading, setLoading] = useState(() => Boolean(id));
    const [customized,setCustomized] = useState(false);
    useUnsavedChanges(customized,locale);
    const [showSettings, setShowSettings] = useState(true);

    // Editable Data States
    const [warehouseName, setWarehouseName] = useState('');
    const [city, setCity] = useState("");
    const [category, setCategory] = useState("");
    const [phone1, setPhone1] = useState("");
    const [sequenceId, setSequenceId] = useState("");
    const [customerCode, setCustomerCode] = useState("");
    const [employeeId, setEmployeeId] = useState("");
    const [employeeName, setEmployeeName] = useState("");
    const [address, setAddress] = useState("");
    const [customerName, setCustomerName] = useState("");

    // Table Column Toggles
    const [showItemCode, setShowItemCode] = useState(true);
    const [showUnit, setShowUnit] = useState(true);

    // Field Toggles
    const [showWarehouse, setShowWarehouse] = useState(true);
    const [showCustomerCode, setShowCustomerCode] = useState(true);
    const [showCity, setShowCity] = useState(true);
    const [showCategory, setShowCategory] = useState(true);
    const [showAddress, setShowAddress] = useState(true);
    const [showPhone1, setShowPhone1] = useState(true);

    useEffect(() => {
        if (!id) {
            return;
        }
        let cancelled = false;
        getInvoiceById(id, locale)
            .then(data => {
                if (cancelled) return;
                setInvoice(data);
                if (data && !data.cancelled) {
                    setSequenceId((data.id.length <= 12 ? data.id : data.id.slice(0, 8)).toUpperCase());
                    setCustomerCode(data.customerId?.slice(0, 8).toUpperCase() || "—");
                    setEmployeeName(data.user?.name || data.user?.username || '—');
                    setEmployeeId(data.user?.id.slice(0, 8) || "—");
                    setAddress(data.customerAddress || "");
                    setPhone1(data.customerPhone || "");
                    setCustomerName(data.customerName || (ar ? 'عميل نقدي' : 'Walk-in Customer'));
                    if (data.customer?.governorate) {
                        setCity(data.customer.governorate);
                    }
                }
            })
            .catch(() => {
                if (!cancelled) setInvoice(null);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [id, locale, ar]);

    if (loading) {
        return (
            <div className="flex h-screen items-center justify-center bg-gray-50">
                <div className="flex flex-col items-center gap-4 text-blue-700">
                    <Loader2 className="animate-spin" size={40} />
                    <p className="font-bold">{label('جاري تحميل الفاتورة...', 'Loading invoice…')}</p>
                </div>
            </div>
        );
    }

    if (!invoice || invoice.cancelled) {
        return (
            <div className="flex h-screen items-center justify-center bg-gray-50">
                <div className="bg-white p-10 rounded-2xl shadow-md text-center">
                    <p className="font-bold text-red-500 text-xl mb-2">{invoice?.cancelled
                        ? label('تم إلغاء الفاتورة', 'Invoice cancelled')
                        : label('الفاتورة غير متاحة', 'Invoice unavailable')}</p>
                    {!invoice?.cancelled && <p className="text-gray-600">{label('تأكد من الرابط والصلاحيات.', 'Check the link and your permissions.')}</p>}
                </div>
            </div>
        );
    }

    const formattedDate = cairoTime(invoice.date, ar);
    const status = invoiceStatus(invoice, ar);
    const methods: Record<string, string> = {
        CREDIT: label('آجل', 'Credit'),
        CASH: label('نقدي', 'Cash'),
        INSTAPAY: label('إنستا باي', 'InstaPay'),
    };
    const paymentLabel = methods[invoice.paymentMethod] ?? invoice.paymentMethod;
    const labels = invoiceFinancials(invoice);
    const issued = label('الإصدار بتوقيت القاهرة', 'Issued (Cairo)');

    return (
        <div className="min-h-screen bg-gray-100 flex flex-col lg:flex-row print:block" dir={label('rtl', 'ltr')} data-print-invoice-wrapper>
            {/* Print Styles Injection */}
            <style jsx global>{`
                @media screen {
                    [data-print-financials] > * {
                        font-size: max(14px, 0.95rem);
                        line-height: 1.4;
                    }
                    [data-print-financials] > div.grid > div {
                        padding-block: 0.25rem;
                    }
                    [data-print-financials] > div.grid {
                        grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
                    }
                    [data-print-signatures] {
                        margin-top: 1rem;
                    }
                }
                @media print {
                    @page { size: A4; margin: 10mm; }
                    body {
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                        background: white !important;
                        margin: 0 !important;
                        padding: 0 !important;
                    }
                    /* Hide dashboard layout chrome */
                    header, footer, nav, aside { display: none !important; }
                    .print-hidden { display: none !important; }
                    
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
                        width: 21rem !important;
                        break-inside: avoid;
                        flex-shrink: 0 !important;
                    }
                    
                    /* Force customer info grid to be multi-column */
                    [data-print-customer-grid] {
                        display: grid !important;
                        grid-template-columns: repeat(12, minmax(0, 1fr)) !important;
                    }
                    [data-print-col-6] { grid-column: span 6 / span 6 !important; }
                    [data-print-col-3] { grid-column: span 3 / span 3 !important; }
                    
                    [data-print-paper] tr { break-inside: avoid; }
                    [data-print-paper] thead { display: table-header-group; }
                    /* Preserve background colors */
                    [data-print-paper] * {
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                }
            `}</style>

            {/* --- SETTINGS SIDEBAR (Hidden on Print) --- */}
            <section
                aria-label={label('إعدادات الطباعة', 'Print settings')}
                className={`print-hidden z-10 flex shrink-0 flex-col border-e border-gray-200 bg-white text-gray-900 lg:sticky lg:top-0 lg:self-start lg:max-h-[100dvh] ${showSettings ? 'lg:w-[20rem]' : 'lg:w-[70px]'}`}
            >
                <Link href="/m/invoices" className="flex min-h-[44px] items-center gap-2 border-b border-gray-200 px-4 text-sm font-semibold text-gray-800 hover:bg-gray-100" aria-label={label('العودة إلى الفواتير', 'Back to invoices')}>
                    <span className="text-xl" aria-hidden>{ar ? '→' : '←'}</span>
                    <span className={showSettings ? '' : 'lg:sr-only'}>{label('العودة إلى الفواتير', 'Back to invoices')}</span>
                </Link>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-2.5 py-2">
                    {showSettings && (
                        <h2 className="flex items-center gap-2 text-lg font-bold">
                            <Settings2 size={19} aria-hidden />
                            {label('إعدادات الطباعة', 'Print settings')}
                        </h2>
                    )}
                    <button
                        type="button"
                        aria-expanded={showSettings}
                        aria-label={showSettings ? label('إخفاء الإعدادات', 'Hide settings') : label('إظهار الإعدادات', 'Show settings')}
                        onClick={() => setShowSettings(!showSettings)}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg text-sm font-semibold hover:bg-gray-100"
                    >
                        {showSettings ? <span className="inline-flex items-center gap-1 rounded-lg bg-gray-100 px-2 py-3"><X size={18} />{label('إخفاء', 'Hide')}</span> : <Settings2 size={20} />}
                        {!showSettings && <span className="lg:hidden">{label('إظهار الإعدادات', 'Show settings')}</span>}
                    </button>
                    {!showSettings && (
                        <button type="button" aria-label={label('طباعة الفاتورة', 'Print invoice')} onClick={() => window.print()} className="flex min-h-[44px] items-center gap-2 rounded-lg bg-[#b9470d] px-3 text-sm font-bold text-white">
                            <Printer size={18} aria-hidden />
                            <span className="lg:hidden">{label('طباعة الفاتورة', 'Print invoice')}</span>
                        </button>
                    )}
                </div>
                {showSettings && (
                    <>
                        <div className="p-4 pb-2">
                            <button
                                type="button"
                                onClick={() => window.print()}
                                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#b9470d] px-4 py-2 text-base font-bold text-white hover:bg-[#983909]"
                            >
                                <Printer size={19} aria-hidden />
                                {label('طباعة الفاتورة', 'Print invoice')}
                            </button>
                        </div>
                        <div onChangeCapture={() => setCustomized(true)} className="space-y-4 overflow-y-auto px-4 pt-2 pb-5">
                            <div className="space-y-3">
                                <h3 className="text-base font-bold">{label('بيانات الفاتورة', 'Invoice details')}</h3>
                                <PrintField label={label('الرقم المرجعي', 'Reference number')} value={sequenceId} update={setSequenceId} />
                                <PrintField label={label('المخزن', 'Warehouse')} value={warehouseName} placeholder={label('اسم المخزن', 'Warehouse name')} update={setWarehouseName} visible={showWarehouse} toggle={setShowWarehouse} />
                            </div>
                            <details className="group border-t border-gray-200 pt-2">
                                <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 rounded-lg py-1 hover:bg-gray-50">
                                    <span className="min-w-0">
                                        <span className="block text-base font-bold">{label('بيانات العميل', 'Customer details')}</span>
                                        <bdi className="block text-sm text-gray-600 wrap-anywhere group-open:hidden">{customerName}</bdi>
                                    </span>
                                    <ChevronDown size={18} className="shrink-0 group-open:rotate-180" aria-hidden />
                                </summary>
                                <div className="space-y-3 pt-2">
                                    <PrintField label={label('اسم العميل', 'Customer name')} value={customerName} update={setCustomerName} />
                                    <PrintField label={label('كود العميل', 'Customer code')} value={customerCode} update={setCustomerCode} visible={showCustomerCode} toggle={setShowCustomerCode} />
                                    <PrintField label={label('المدينة', 'City')} value={city} update={setCity} visible={showCity} toggle={setShowCity} />
                                    <PrintField label={label('الفئة', 'Category')} value={category} update={setCategory} visible={showCategory} toggle={setShowCategory} />
                                    <PrintField label={label('العنوان', 'Address')} value={address} update={setAddress} visible={showAddress} toggle={setShowAddress} />
                                    <PrintField label={label('الهاتف', 'Phone')} value={phone1} update={setPhone1} visible={showPhone1} toggle={setShowPhone1} />
                                </div>
                            </details>
                            <details className="group border-t border-gray-200 pt-2">
                                <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 rounded-lg py-1 hover:bg-gray-50">
                                    <span className="min-w-0">
                                        <span className="block text-base font-bold">{label('بيانات الموظف', 'Employee details')}</span>
                                        <bdi className="block text-sm text-gray-600 wrap-anywhere group-open:hidden">{employeeName}</bdi>
                                    </span>
                                    <ChevronDown size={18} className="shrink-0 group-open:rotate-180" aria-hidden />
                                </summary>
                                <div className="space-y-3 pt-2">
                                    <PrintField label={label('رقم الموظف', 'Employee number')} value={employeeId} update={setEmployeeId} />
                                    <PrintField label={label('اسم الموظف', 'Employee name')} value={employeeName} update={setEmployeeName} />
                                </div>
                            </details>
                            <fieldset className="border-t border-gray-200 pt-3">
                                <legend className="float-start w-full text-base font-bold">{label('أعمدة الجدول', 'Table columns')}</legend>
                                <div className="grid clear-both grid-cols-2 gap-2 pt-2">
                                    <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-gray-200 px-3 text-base font-medium hover:bg-gray-50">
                                        <input type="checkbox" checked={showItemCode} onChange={e => setShowItemCode(e.target.checked)} className="size-6 shrink-0 accent-[#b9470d]" />
                                        <span>{label('رقم الصنف', 'SKU')}</span>
                                    </label>
                                    <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-gray-200 px-3 text-base font-medium hover:bg-gray-50">
                                        <input type="checkbox" checked={showUnit} onChange={e => setShowUnit(e.target.checked)} className="size-6 shrink-0 accent-[#b9470d]" />
                                        <span>{label('الوحدة', 'Unit')}</span>
                                    </label>
                                </div>
                            </fieldset>
                        </div>
                    </>
                )}
            </section>


            {/* --- INVOICE PAPER --- */}
            <div className="@container flex-1 p-2 sm:p-4 lg:p-6 overflow-y-auto overflow-x-hidden min-w-0" data-print-paper-area>
                <div className="w-full max-w-[210mm] mx-auto bg-white print:shadow-none shadow-md rounded-sm p-2.5 @[480px]:p-4 @[680px]:p-6 print:p-[10mm] min-h-0 @[680px]:min-h-[297mm] border border-gray-200 text-black overflow-hidden" data-print-paper>
                    
                    {/* Header */}
                    <div className="grid grid-cols-1 @[640px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] print:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center @[640px]:items-start gap-3 mb-3 @[640px]:mb-4 border-b-2 border-gray-900 pb-3 @[640px]:pb-4">
                        {/* Company Logo / Name Area */}
                        <div className="flex flex-row @[640px]:flex-col items-center @[640px]:items-start justify-between @[640px]:justify-start gap-2 min-w-0">
                            <div className="flex items-center @[640px]:flex-col @[640px]:items-start gap-2">
                                <div className="w-11 h-11 @[640px]:w-[74px] @[640px]:h-[74px] @[640px]:mb-2 flex items-center justify-start rounded-full overflow-hidden shrink-0">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src="/zone-logo.png" alt="ZONE Logo" className="w-full h-full object-cover" />
                                </div>
                                <h1 className="text-xl @[640px]:text-3xl font-black text-gray-900 tracking-tight">ZONE</h1>
                            </div>
                            {showWarehouse && warehouseName && (
                                <div className="@[640px]:mt-3 flex items-center gap-2 min-w-0">
                                    <span className="bg-gray-100 text-gray-800 px-2.5 py-1 rounded font-bold text-xs @[640px]:text-sm border border-gray-200 truncate">
                                        {label('المستودع', 'Warehouse')} · {warehouseName}
                                    </span>
                                </div>
                            )}
                        </div>

                        {/* Title */}
                        <div className="text-center flex flex-col items-center justify-center shrink-0">
                            <div className="border-2 @[640px]:border-4 border-gray-900 px-4 @[640px]:px-6 py-1 @[640px]:py-2 uppercase tracking-wider text-sm @[640px]:text-xl font-black rounded-lg transform rotate-0 @[640px]:-rotate-2 print:-rotate-2 whitespace-nowrap">
                                {label('فاتورة مبيعات', 'Sales invoice')}
                            </div>
                            <a href={invoice.url} className="mt-1 flex flex-col items-center text-xs font-medium text-gray-800">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={invoice.qr} alt={label('رمز الفاتورة', 'Invoice QR code')} width={84} height={84} />
                                {label('يجب تسجيل دخول الموظف', 'Staff sign-in required')}
                            </a>
                        </div>

                        {/* Invoice Meta */}
                        <div className="w-full @[640px]:w-auto flex justify-stretch @[640px]:justify-end min-w-0">
                            {/* eslint-disable-next-line sonarjs/table-header */}
                            <table className="w-full @[640px]:w-auto max-w-full text-xs @[640px]:text-sm border-collapse border border-gray-300 font-medium bg-gray-50">
                                <tbody>
                                    <tr>
                                        <td className="border border-gray-300 px-2 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold whitespace-nowrap">{label('الرقم', 'Number')}</td>
                                        <td className="border border-gray-300 px-2 @[640px]:px-3 py-1 text-center font-bold text-sm @[640px]:text-lg wrap-anywhere">{sequenceId}</td>
                                    </tr>
                                    <tr>
                                        <td className="border border-gray-300 px-2 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold">{issued}</td>
                                        <td className="border border-gray-300 px-2 @[640px]:px-3 py-1 text-center">{formattedDate}</td>
                                    </tr>
                                    <tr>
                                        <td className="border border-gray-300 px-2 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold whitespace-nowrap">{label('الموظف', 'Employee')}</td>
                                        <td className="border border-gray-300 px-2 @[640px]:px-3 py-1 text-center wrap-anywhere max-w-[140px] @[640px]:max-w-[160px]">
                                            <span className="font-bold">{employeeId}</span> - {employeeName}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Customer Info Section */}
                    <div className="mb-3 @[640px]:mb-4 rounded-lg border border-gray-300 overflow-hidden bg-gray-50/50">
                        <div className="bg-gray-100 border-b border-gray-300 px-3 @[640px]:px-4 py-2 font-bold text-xs @[480px]:text-sm text-gray-800 flex flex-wrap items-center justify-between gap-2">
                            <span>{label('بيانات العميل', 'Customer details')}</span>
                            {showCustomerCode && <span className="text-xs font-mono bg-white px-2 py-0.5 rounded border border-gray-200">{customerCode}</span>}
                        </div>
                        <div className="p-3 @[480px]:p-4">
                            <div className="grid grid-cols-12 gap-y-2.5 gap-x-3 @[480px]:gap-y-3 @[480px]:gap-x-4 text-xs @[480px]:text-sm" data-print-customer-grid>
                                <div className="col-span-12 @[540px]:col-span-6 flex gap-2 min-w-0" data-print-col-6>
                                    <span className="font-bold text-gray-600 shrink-0">{label('اسم العميل', 'Customer name')}</span>
                                    <span className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 pb-1 truncate">{customerName}</span>
                                </div>
                                {showCity && city && (
                                    <div className="col-span-12 @[540px]:col-span-6 @[680px]:col-span-3 flex gap-2 min-w-0" data-print-col-3>
                                        <span className="font-bold text-gray-600 shrink-0">{label('المدينة', 'City')}</span>
                                        <span className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 pb-1 truncate">{city}</span>
                                    </div>
                                )}
                                {showCategory && category && (
                                    <div className="col-span-12 @[540px]:col-span-6 @[680px]:col-span-3 flex gap-2 min-w-0" data-print-col-3>
                                        <span className="font-bold text-gray-600 shrink-0">{label('الفئة', 'Category')}</span>
                                        <span className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 pb-1 truncate">{category}</span>
                                    </div>
                                )}

                                {showAddress && (
                                    <div className="col-span-12 @[540px]:col-span-6 flex gap-2 min-w-0" data-print-col-6>
                                        <span className="font-bold text-gray-600 shrink-0">{label('العنوان', 'Address')}</span>
                                        <span className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 pb-1 truncate">{address}</span>
                                    </div>
                                )}
                                {showPhone1 && (
                                    <div className="col-span-12 @[540px]:col-span-6 @[680px]:col-span-3 flex gap-2 min-w-0" data-print-col-3>
                                        <span className="font-bold text-gray-600 shrink-0">{label('هاتف 1', 'Phone')}</span>
                                        <span className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 pb-1 truncate">{phone1}</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Line Items */}
                    <div className="print:min-h-[120px] overflow-x-auto print:overflow-visible">
                        <table className="w-full min-w-[520px] @[620px]:min-w-0 border-collapse border-2 border-gray-900 text-xs @[640px]:text-sm">
                            <thead>
                                <tr className="bg-gray-100 border-b-2 border-gray-900 text-gray-800">
                                    <th className="border-l border-gray-300 py-2 w-10 text-center">{label('م', '#')}</th>
                                    {showItemCode && <th className="border-l border-gray-300 py-2 w-24 text-center">{label('رقم الصنف', 'SKU')}</th>}
                                    <th className="border-l border-gray-300 py-2 px-3 text-right">{label('اسم الصنف', 'Item')}</th>
                                    {showUnit && <th className="border-l border-gray-300 py-2 w-16 text-center">{label('الوحدة', 'Unit')}</th>}
                                    <th className="border-l border-gray-300 py-2 w-16 text-center">{label('الكمية', 'Qty')}</th>
                                    <th className="border-l border-gray-300 py-2 w-20 text-center">{label('السعر', 'Price')}</th>
                                    <th className="py-2 w-24 text-center font-bold">{label('القيمة', 'Amount')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {invoice.items.map((item, idx) => (
                                    <tr key={idx} className="border-b border-gray-300 even:bg-gray-50/50">
                                        <td className="border-l border-gray-300 py-2 text-center text-gray-600 font-medium">{idx + 1}</td>
                                        {showItemCode && <td className="border-l border-gray-300 py-2 text-center font-mono text-gray-600">{item.productCode || '---'}</td>}
                                        <td className="border-l border-gray-300 py-2 px-3 font-bold text-gray-900 text-right">{item.productName}</td>
                                        {showUnit && <td className="border-l border-gray-300 py-2 text-center text-gray-600">{item.productUnit || label('قطعة', 'Unit')}</td>}
                                        <td className="border-l border-gray-300 py-2 text-center font-bold">{item.quantity}</td>
                                        <td className="border-l border-gray-300 py-2 text-center font-medium">{item.unitPrice.toLocaleString(label('ar-EG', 'en-GB'), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                        <td className="py-2 text-center font-bold text-gray-900 bg-gray-50/80">{item.subtotal.toLocaleString(label('ar-EG', 'en-GB'), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Footer Totals & Financials */}
                    <div className="mt-4 flex flex-col @[640px]:flex-row gap-4 @[640px]:gap-5" data-print-footer>
                        {/* Summary & Word Amount */}
                        <div className="flex-1 flex flex-col justify-between space-y-3 min-w-0">
                            <div className="flex flex-col gap-2 items-stretch bg-gray-50 border border-gray-300 p-2.5 @[440px]:p-3 rounded-lg">
                                <div className="flex-1 flex items-center justify-between border-b border-gray-300 pb-2">
                                    <span className="font-bold text-xs @[440px]:text-sm text-gray-700">{label('إجمالي الكمية', 'Total quantity')}</span>
                                    <span className="font-black text-base @[440px]:text-xl text-gray-900 bg-white px-2.5 py-0.5 @[440px]:py-1 rounded border border-gray-200">
                                                {invoice.items.reduce((acc, item) => acc + item.quantity, 0)}
                                    </span>
                                </div>
                                <div className="flex-1 flex items-center justify-between">
                                    <span className="font-bold text-xs @[440px]:text-sm text-gray-700">{label('الإجمالي العام', 'Grand total')} ({label('ج.م', 'EGP')})</span>
                                    <span className="font-black text-lg @[440px]:text-2xl text-gray-900 bg-white px-2.5 py-0.5 @[440px]:py-1 rounded border border-gray-200">
                                        {invoice.totalAmount.toLocaleString(label('ar-EG', 'en-GB'), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                </div>
                            </div>

                            <div className="border border-gray-800 p-2.5 @[440px]:p-3 text-center rounded bg-white relative">
                                <span className="absolute -top-2.5 right-3 bg-white px-1.5 text-xs font-bold text-gray-600">{label('المبلغ بالحروف', 'Amount in Arabic')}</span>
                                <p className="font-bold text-gray-900 text-xs @[440px]:text-sm @[640px]:text-base leading-relaxed">
                                    <span lang="ar" dir="rtl" className="block pt-2 text-xl leading-relaxed">{tafqeet(Number(invoice.totalAmount))}</span>
                                </p>
                            </div>
                        </div>

                        {/* Financial Balances */}
                        <div className="w-full @[640px]:w-[47%] print:w-72 border-2 border-gray-900 rounded-lg overflow-hidden bg-white shrink-0" data-print-financials>
                            <div className="bg-gray-900 text-white text-center p-2 font-bold text-xs">
                                {status.settlement} · {status.returns} · {paymentLabel}
                            </div>
                            <div className="grid grid-cols-[minmax(0,1fr)_auto] text-sm print:text-xs">
                                {labels.map(([en, arabic, value]) => (
                                    <Fragment key={en}>
                                        <div className="bg-gray-100 p-1.5 font-bold text-gray-700 border-t border-gray-200">{ar ? arabic : en}</div>
                                        <div className="px-3 py-1.5 font-black text-end tabular-nums border-t border-gray-200 wrap-anywhere">
                                            {value == null ? (label('تحتاج مراجعة', 'Needs review')) :
                                                value.toLocaleString(label('ar-EG', 'en-GB'), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </div>
                                    </Fragment>
                                ))}
                            </div>
                            <p className="border-t p-1.5 text-center text-xs">
                                {label('بالجنيه المصري حتى', 'EGP as of')} {cairoTime(invoice.asOf, ar)} {label('بتوقيت القاهرة', '(Cairo)')}
                            </p>
                        </div>
                    </div>

                    {/* Signatures */}
                    <div data-print-signatures className="mt-8 @[640px]:mt-12 flex justify-between gap-4 px-2 @[480px]:px-12 text-sm @[480px]:text-lg font-bold">
                        <div className="text-center w-28 @[480px]:w-40 flex flex-col items-center">
                            <div className="h-10 @[480px]:h-12 border-b-2 border-dashed border-gray-400 w-full mb-1.5"></div>
                            <span className="text-gray-600 text-sm @[480px]:text-base print:text-sm">{label('توقيع المستلم', 'Received by')}</span>
                        </div>
                        <div className="text-center w-28 @[480px]:w-40 flex flex-col items-center">
                            <div className="h-10 @[480px]:h-12 border-b-2 border-dashed border-gray-400 w-full mb-1.5"></div>
                            <span className="text-gray-600 text-sm @[480px]:text-base print:text-sm">{label('توقيع المسئول', 'Authorized by')}</span>
                        </div>
                    </div>

                </div>
            </div>
        </div>
    );
}

