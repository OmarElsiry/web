/* eslint-disable react-perf/jsx-no-new-function-as-prop */
'use client';

import { Fragment, useEffect, useState, useMemo } from 'react';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { cairoTime, invoiceFinancials, invoiceStatus } from '@/lib/invoice-summary';
import { useParams } from 'next/navigation';
import { getInvoiceById } from '@/app/actions/invoices';
import { Loader2, Printer, Settings2, X, ChevronDown, ChevronUp } from 'lucide-react';
import { tafqeet } from '@/lib/tafqeet';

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
                    setSequenceId(data.id.slice(0, 8).toUpperCase());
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

    const totalQty = useMemo(
        () => (invoice && !invoice.cancelled ? invoice.items.reduce((acc, item) => acc + item.quantity, 0) : 0),
        [invoice],
    );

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
    const labels = invoiceFinancials(invoice);
    const issued = label('الإصدار بتوقيت القاهرة', 'Issued (Cairo)');

    return (
        <div className="min-h-screen bg-gray-100 flex flex-col md:flex-row print:block" dir={label('rtl', 'ltr')} data-print-invoice-wrapper>
            {/* Print Styles Injection */}
            <style jsx global>{`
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
            <div className={`print-hidden bg-white border-l border-gray-200 shadow-md transition-[width] duration-200 flex flex-col z-10 ${showSettings ? 'w-full md:w-80 h-auto md:h-screen sticky top-0' : 'w-full md:w-16 h-auto md:h-screen sticky top-0'}`}>
                <div className="p-4 border-b border-gray-100 flex items-center justify-between bg-blue-50/50">
                    {showSettings && <h2 className="font-bold text-blue-900 flex items-center gap-2"><Settings2 size={18} /> {label('إعدادات الطباعة', 'Print settings')}</h2>}
                    <button 
                        onClick={() => setShowSettings(!showSettings)} 
                        className="p-2 hover:bg-blue-100 rounded-lg text-blue-700 transition-colors mx-auto md:mx-0"
                        title={showSettings ? label('إخفاء', 'Hide') : label('إظهار', 'Show')}
                    >
                        {showSettings ? <X size={20} className="hidden md:block" /> : <Settings2 size={20} />}
                        <span className="md:hidden text-sm font-bold flex items-center gap-1">
                            {showSettings ? <ChevronUp size={16}/> : <ChevronDown size={16}/>} 
                            {showSettings ? (label('إخفاء الإعدادات', 'Hide settings')) : (label('إظهار الإعدادات', 'Show settings'))}
                        </span>
                    </button>
                </div>

                {showSettings && (
                    <div onChangeCapture={() => setCustomized(true)} className="p-5 overflow-y-auto flex-1 space-y-4">
                        <div className="space-y-3">
                            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">{label('بيانات الفاتورة', 'Invoice details')}</h3>
                            <div>
                                <label className="block text-xs font-medium text-gray-700 mb-1">{label('الرقم المرجعي', 'Reference number')}</label>
                                <input type="text" value={sequenceId} onChange={e => setSequenceId(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                            </div>
                            <div className="flex gap-2 items-center">
                                <input type="checkbox" checked={showWarehouse} onChange={(e) => setShowWarehouse(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4" title={label('عرض', 'Show')} />
                                <div className="flex-1">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">{label('المخزن / المستودع', 'Warehouse')}</label>
                                    <input type="text" value={warehouseName} onChange={e => setWarehouseName(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                        </div>

                        <div className="border-t border-gray-100 pt-4 space-y-3">
                            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">{label('بيانات العميل', 'Customer details')}</h3>
                            <div className="flex gap-2">
                                <div className="flex-1">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">{label('اسم العميل', 'Customer name')}</label>
                                    <input type="text" value={customerName} onChange={e => setCustomerName(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                            <div className="flex gap-2 items-center">
                                <input type="checkbox" checked={showCustomerCode} onChange={(e) => setShowCustomerCode(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4" title={label('عرض', 'Show')} />
                                <div className="flex-1">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">{label('كود العميل', 'Customer code')}</label>
                                    <input type="text" value={customerCode} onChange={e => setCustomerCode(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div className="flex gap-2 items-center">
                                    <input type="checkbox" checked={showCity} onChange={(e) => setShowCity(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4 shrink-0" title={label('عرض', 'Show')} />
                                    <div className="flex-1 min-w-0">
                                        <label className="block text-xs font-medium text-gray-700 mb-1 truncate">{label('المدينة', 'City')}</label>
                                        <input type="text" value={city} onChange={e => setCity(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                    </div>
                                </div>
                                <div className="flex gap-2 items-center">
                                    <input type="checkbox" checked={showCategory} onChange={(e) => setShowCategory(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4 shrink-0" title={label('عرض', 'Show')} />
                                    <div className="flex-1 min-w-0">
                                        <label className="block text-xs font-medium text-gray-700 mb-1 truncate">{label('الفئة', 'Category')}</label>
                                        <input type="text" value={category} onChange={e => setCategory(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                    </div>
                                </div>
                            </div>
                            <div className="flex gap-2 items-center">
                                <input type="checkbox" checked={showAddress} onChange={(e) => setShowAddress(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4" title={label('عرض', 'Show')} />
                                <div className="flex-1">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">{label('العنوان', 'Address')}</label>
                                    <input type="text" value={address} onChange={e => setAddress(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                            <div className="flex gap-2 items-center">
                                <input type="checkbox" checked={showPhone1} onChange={(e) => setShowPhone1(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4 shrink-0" title={label('عرض', 'Show')} />
                                <div className="flex-1 min-w-0">
                                    <label className="block text-xs font-medium text-gray-700 mb-1 truncate">{label('الهاتف', 'Phone')}</label>
                                    <input type="text" value={phone1} onChange={e => setPhone1(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                        </div>

                        <div className="border-t border-gray-100 pt-4 space-y-3">
                            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">{label('بيانات الموظف', 'Employee details')}</h3>
                            <div className="grid grid-cols-3 gap-2">
                                <div className="col-span-1">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">{label('الرقم', 'Number')}</label>
                                    <input type="text" value={employeeId} onChange={e => setEmployeeId(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                                <div className="col-span-2">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">{label('الاسم', 'Name')}</label>
                                    <input type="text" value={employeeName} onChange={e => setEmployeeName(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                        </div>

                        <div className="border-t border-gray-100 pt-4 space-y-3">
                            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">{label('إعدادات الجدول', 'Table settings')}</h3>
                            <div className="grid grid-cols-2 gap-2">
                                <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:bg-gray-50 p-1 rounded transition-colors">
                                    <input type="checkbox" checked={showItemCode} onChange={(e) => setShowItemCode(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4" />
                                    <span>{label('رقم الصنف', 'SKU')}</span>
                                </label>
                                <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:bg-gray-50 p-1 rounded transition-colors">
                                    <input type="checkbox" checked={showUnit} onChange={(e) => setShowUnit(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4" />
                                    <span>{label('الوحدة', 'Unit')}</span>
                                </label>
                            </div>
                        </div>

                        <div className="border-t border-gray-100 pt-6 pb-8">
                            <button
                                onClick={() => window.print()}
                                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-xl shadow-sm transition-colors flex justify-center items-center gap-2"
                            >
                                <Printer size={20} />
                                <span>{label('طباعة الفاتورة', 'Print invoice')}</span>
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* --- INVOICE PAPER --- */}
            <div className="flex-1 p-2 sm:p-4 md:p-6 overflow-y-auto overflow-x-hidden min-w-0 @container" data-print-paper-area>
                <div className="w-full max-w-[210mm] mx-auto bg-white print-shadow-none shadow-md rounded-sm p-2.5 @[480px]:p-4 @[680px]:p-[10mm] print:p-[10mm] min-h-0 @[680px]:min-h-[297mm] border border-gray-200 text-black overflow-hidden" data-print-paper>
                    
                    {/* Header */}
                    <div className="grid grid-cols-1 @[640px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] print:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center @[640px]:items-start gap-3 mb-4 @[640px]:mb-6 border-b-2 border-gray-900 pb-4 @[640px]:pb-6">
                        {/* Company Logo / Name Area */}
                        <div className="flex flex-row @[640px]:flex-col items-center @[640px]:items-start justify-between @[640px]:justify-start gap-2 min-w-0">
                            <div className="flex items-center @[640px]:flex-col @[640px]:items-start gap-2">
                                <div className="w-11 h-11 @[640px]:w-[74px] @[640px]:h-[74px] @[640px]:mb-2 flex items-center justify-start rounded-full overflow-hidden shrink-0">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src="/zone-logo.png" alt="ZONE Logo" width={74} height={74} loading="eager" decoding="sync" className="w-full h-full object-cover" />
                                </div>
                                <h1 className="text-xl @[640px]:text-3xl font-black text-gray-900 mb-1 tracking-tight">ZONE</h1>
                            </div>
                            <div className="@[640px]:mt-3 flex items-center gap-2 min-w-0">
                                {showWarehouse && warehouseName && (
                                    <span className="bg-gray-100 text-gray-800 px-2.5 py-1 rounded font-bold text-xs @[640px]:text-sm border border-gray-200 truncate">
                                        {label('المستودع', 'Warehouse')} · {warehouseName}
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Title */}
                        <div className="text-center flex flex-col items-center justify-center shrink-0">
                            <div className="border-2 @[640px]:border-4 border-gray-900 px-4 @[640px]:px-6 py-1 @[640px]:py-2 uppercase tracking-widest text-sm @[640px]:text-xl font-black rounded-lg transform rotate-0 @[640px]:-rotate-2 print:-rotate-2 whitespace-nowrap">
                                {label('فاتورة مبيعات', 'Sales invoice')}
                            </div>
                            <a href={invoice.url} className="mt-1 flex flex-col items-center text-[10px] text-gray-800">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={invoice.qr} alt={label('رمز الفاتورة', 'Invoice QR code')} width={108} height={108} />
                                {label('يجب تسجيل دخول الموظف', 'Staff sign-in required')}
                            </a>
                        </div>

                        {/* Invoice Meta */}
                        <div className="w-full @[640px]:w-auto flex justify-stretch @[640px]:justify-end min-w-0">
                            {/* eslint-disable-next-line sonarjs/table-header */}
                            <table className="w-full @[640px]:w-auto max-w-full text-xs @[640px]:text-sm border-collapse border border-gray-300 font-medium bg-gray-50">
                                <tbody>
                                    <tr>
                                        <td className="border border-gray-300 px-2.5 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold whitespace-nowrap">{label('الرقم', 'Number')}</td>
                                        <td className="border border-gray-300 px-2.5 @[640px]:px-3 py-1 text-center font-bold text-sm @[640px]:text-lg">{sequenceId}</td>
                                    </tr>
                                    <tr>
                                        <td className="border border-gray-300 px-2.5 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold">{issued}</td>
                                        <td className="border border-gray-300 px-2.5 @[640px]:px-3 py-1 text-center">{formattedDate}</td>
                                    </tr>
                                    <tr>
                                        <td className="border border-gray-300 px-2.5 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold whitespace-nowrap">{label('الموظف', 'Employee')}</td>
                                        <td className="border border-gray-300 px-2.5 @[640px]:px-3 py-1 text-center truncate max-w-[140px] @[640px]:max-w-[160px]">
                                            <span className="font-bold">{employeeId}</span> - {employeeName}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Customer Info Section */}
                    <div className="mb-4 @[640px]:mb-6 rounded-lg border border-gray-300 overflow-hidden bg-gray-50/50">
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
                    <div className="min-h-[120px] overflow-x-auto print:overflow-visible">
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
                                        <td className="border-l border-gray-300 py-2 text-center font-medium">{item.unitPrice.toFixed(2)}</td>
                                        <td className="py-2 text-center font-bold text-gray-900 bg-gray-50/80">{item.subtotal.toFixed(2)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Footer Totals & Financials */}
                    <div className="mt-5 flex flex-col @[640px]:flex-row gap-4 @[640px]:gap-5" data-print-footer>
                        {/* Summary & Word Amount */}
                        <div className="flex-1 flex flex-col justify-between space-y-3 min-w-0">
                            <div className="flex flex-col @[440px]:flex-row gap-2.5 @[440px]:gap-5 items-stretch @[440px]:items-center bg-gray-50 border border-gray-300 p-2.5 @[440px]:p-3 rounded-lg">
                                <div className="flex-1 flex items-center justify-between @[440px]:border-l border-gray-300 @[440px]:pl-4">
                                    <span className="font-bold text-xs @[440px]:text-sm text-gray-700">{label('إجمالي الكمية', 'Total quantity')}</span>
                                    <span className="font-black text-base @[440px]:text-xl text-gray-900 bg-white px-2.5 py-0.5 @[440px]:py-1 rounded border border-gray-200">
                                        {totalQty}
                                    </span>
                                </div>
                                <div className="flex-1 flex items-center justify-between">
                                    <span className="font-bold text-xs @[440px]:text-sm text-gray-700">{label('الإجمالي العام', 'Grand total')}</span>
                                    <span className="font-black text-lg @[440px]:text-2xl text-gray-900 bg-white px-2.5 py-0.5 @[440px]:py-1 rounded border border-gray-200">
                                        {invoice.totalAmount.toFixed(2)}
                                    </span>
                                </div>
                            </div>

                            <div className="border border-gray-800 p-2.5 @[440px]:p-3 text-center rounded bg-white relative">
                                <span className="absolute -top-2.5 right-3 bg-white px-1.5 text-[11px] font-bold text-gray-600">{label('المبلغ بالحروف', 'Amount in Arabic')}</span>
                                <p className="font-bold text-gray-900 text-xs @[440px]:text-sm @[640px]:text-base leading-relaxed">
                                    فقط وقدره ( {tafqeet(Number(invoice.totalAmount))} ) لا غير.
                                </p>
                            </div>
                        </div>

                        {/* Financial Balances */}
                        <div className="w-full @[640px]:w-64 @[760px]:w-72 border-2 border-gray-900 rounded-lg overflow-hidden bg-white shrink-0" data-print-financials>
                            <div className="bg-gray-900 text-white text-center p-2 font-bold text-xs">
                                {status.settlement} · {status.returns} · {invoice.paymentMethod}
                            </div>
                            <div className="grid grid-cols-[3fr_2fr] text-xs">
                                {labels.map(([en, arabic, value]) => (
                                    <Fragment key={en}>
                                        <div className="bg-gray-100 p-1.5 font-bold text-gray-700 border-t border-gray-200">{ar ? arabic : en}</div>
                                        <div className="p-1.5 font-black text-center border-t border-gray-200 break-words">
                                            {value == null ? (label('تحتاج مراجعة', 'Needs review')) :
                                                value.toLocaleString(label('ar-EG', 'en-GB'), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </div>
                                    </Fragment>
                                ))}
                            </div>
                            <p className="border-t p-1.5 text-center text-[11px]">
                                {label('بالجنيه المصري حتى', 'EGP as of')} {cairoTime(invoice.asOf, ar)} {label('بتوقيت القاهرة', '(Cairo)')}
                            </p>
                        </div>
                    </div>

                    {/* Signatures */}
                    <div className="mt-8 @[640px]:mt-12 flex justify-between gap-4 px-2 @[480px]:px-8 @[640px]:px-16 text-sm @[640px]:text-lg font-bold">
                        <div className="text-center w-28 @[640px]:w-40 flex flex-col items-center">
                            <div className="h-10 @[640px]:h-12 border-b-2 border-dashed border-gray-400 w-full mb-2"></div>
                            <span className="text-gray-600 text-xs @[640px]:text-sm">{label('توقيع المستلم', 'Received by')}</span>
                        </div>
                        <div className="text-center w-28 @[640px]:w-40 flex flex-col items-center">
                            <div className="h-10 @[640px]:h-12 border-b-2 border-dashed border-gray-400 w-full mb-2"></div>
                            <span className="text-gray-600 text-xs @[640px]:text-sm">{label('توقيع المسئول', 'Authorized by')}</span>
                        </div>
                    </div>

                </div>
            </div>
        </div>
    );
}

