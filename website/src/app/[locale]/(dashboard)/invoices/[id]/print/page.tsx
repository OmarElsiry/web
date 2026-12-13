/* eslint-disable react-perf/jsx-no-new-function-as-prop */
'use client';

import { useEffect, useState, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { getInvoiceById } from '@/app/actions/invoices';
import { Loader2, Printer, Settings2, X, ChevronDown, ChevronUp } from 'lucide-react';
import { tafqeet } from '@/lib/tafqeet';

export default function InvoicePrintPage() {
    const { id } = useParams();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [invoice, setInvoice] = useState<any>(null);
    const [loading, setLoading] = useState(() => Boolean(id));
    const [showSettings, setShowSettings] = useState(true);

    // Editable Data States
    const [warehouseName, setWarehouseName] = useState("المخزن الرئيسي");
    const [city, setCity] = useState("دمياط الجديدة");
    const [category, setCategory] = useState("عاملين");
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
        getInvoiceById(id as string)
            .then(data => {
                if (cancelled) return;
                setInvoice(data);
                if (data) {
                    setSequenceId(parseInt(data.id.slice(-4), 16).toString());
                    setCustomerCode("01/1/3/" + parseInt(data.id.slice(0, 3), 16));
                    setEmployeeName(data.user?.name || data.user?.username || "غير معروف");
                    setEmployeeId(data.user?.id ? parseInt(data.user.id.slice(0, 2), 16).toString() : "0");
                    setAddress(data.customer?.address || data.customerAddress || "");
                    setPhone1(data.customer?.phone || data.customerPhone || "");
                    setCustomerName(data.customer?.name || data.customerName || "عميل نقدي");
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
    }, [id]);

    const totalQty = useMemo(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        () => (invoice?.items ? invoice.items.reduce((acc: number, item: any) => acc + item.quantity, 0) : 0),
        [invoice],
    );

    if (loading) {
        return (
            <div className="flex h-screen items-center justify-center bg-gray-50">
                <div className="flex flex-col items-center gap-4 text-blue-700">
                    <Loader2 className="animate-spin" size={40} />
                    <p className="font-bold">جاري تحميل الفاتورة...</p>
                </div>
            </div>
        );
    }

    if (!invoice) {
        return (
            <div className="flex h-screen items-center justify-center bg-gray-50">
                <div className="bg-white p-10 rounded-2xl shadow-md text-center">
                    <p className="font-bold text-red-500 text-xl mb-2">الفاتورة غير موجودة</p>
                    <p className="text-gray-600">تأكد من الرابط وحاول مرة أخرى.</p>
                </div>
            </div>
        );
    }

    const formattedDate = new Date(invoice.date).toLocaleDateString('ar-EG', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });

    return (
        <div className="min-h-screen bg-gray-100 flex flex-col md:flex-row print:block" dir="rtl" data-print-invoice-wrapper>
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
                        width: 18rem !important;
                        flex-shrink: 0 !important;
                    }
                    
                    /* Force customer info grid to be multi-column */
                    [data-print-customer-grid] {
                        display: grid !important;
                        grid-template-columns: repeat(12, minmax(0, 1fr)) !important;
                    }
                    [data-print-col-6] { grid-column: span 6 / span 6 !important; }
                    [data-print-col-3] { grid-column: span 3 / span 3 !important; }
                    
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
                    {showSettings && <h2 className="font-bold text-blue-900 flex items-center gap-2"><Settings2 size={18} /> إعدادات الطباعة</h2>}
                    <button 
                        onClick={() => setShowSettings(!showSettings)} 
                        className="p-2 hover:bg-blue-100 rounded-lg text-blue-700 transition-colors mx-auto md:mx-0"
                        title={showSettings ? "إخفاء" : "إظهار"}
                    >
                        {showSettings ? <X size={20} className="hidden md:block" /> : <Settings2 size={20} />}
                        <span className="md:hidden text-sm font-bold flex items-center gap-1">
                            {showSettings ? <ChevronUp size={16}/> : <ChevronDown size={16}/>} 
                            {showSettings ? 'إخفاء الإعدادات' : 'إظهار الإعدادات'}
                        </span>
                    </button>
                </div>

                {showSettings && (
                    <div className="p-5 overflow-y-auto flex-1 space-y-4">
                        <div className="space-y-3">
                            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">بيانات الفاتورة</h3>
                            <div>
                                <label className="block text-xs font-medium text-gray-700 mb-1">الرقم المرجعي</label>
                                <input type="text" value={sequenceId} onChange={e => setSequenceId(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                            </div>
                            <div className="flex gap-2 items-center">
                                <input type="checkbox" checked={showWarehouse} onChange={(e) => setShowWarehouse(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4" title="عرض" />
                                <div className="flex-1">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">المخزن / المستودع</label>
                                    <input type="text" value={warehouseName} onChange={e => setWarehouseName(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                        </div>

                        <div className="border-t border-gray-100 pt-4 space-y-3">
                            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">بيانات العميل</h3>
                            <div className="flex gap-2">
                                <div className="flex-1">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">اسم العميل</label>
                                    <input type="text" value={customerName} onChange={e => setCustomerName(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                            <div className="flex gap-2 items-center">
                                <input type="checkbox" checked={showCustomerCode} onChange={(e) => setShowCustomerCode(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4" title="عرض" />
                                <div className="flex-1">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">كود العميل</label>
                                    <input type="text" value={customerCode} onChange={e => setCustomerCode(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div className="flex gap-2 items-center">
                                    <input type="checkbox" checked={showCity} onChange={(e) => setShowCity(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4 shrink-0" title="عرض" />
                                    <div className="flex-1 min-w-0">
                                        <label className="block text-xs font-medium text-gray-700 mb-1 truncate">المدينة</label>
                                        <input type="text" value={city} onChange={e => setCity(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                    </div>
                                </div>
                                <div className="flex gap-2 items-center">
                                    <input type="checkbox" checked={showCategory} onChange={(e) => setShowCategory(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4 shrink-0" title="عرض" />
                                    <div className="flex-1 min-w-0">
                                        <label className="block text-xs font-medium text-gray-700 mb-1 truncate">الفئة</label>
                                        <input type="text" value={category} onChange={e => setCategory(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                    </div>
                                </div>
                            </div>
                            <div className="flex gap-2 items-center">
                                <input type="checkbox" checked={showAddress} onChange={(e) => setShowAddress(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4" title="عرض" />
                                <div className="flex-1">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">العنوان</label>
                                    <input type="text" value={address} onChange={e => setAddress(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                            <div className="flex gap-2 items-center">
                                <input type="checkbox" checked={showPhone1} onChange={(e) => setShowPhone1(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4 shrink-0" title="عرض" />
                                <div className="flex-1 min-w-0">
                                    <label className="block text-xs font-medium text-gray-700 mb-1 truncate">الهاتف</label>
                                    <input type="text" value={phone1} onChange={e => setPhone1(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                        </div>

                        <div className="border-t border-gray-100 pt-4 space-y-3">
                            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">بيانات الموظف</h3>
                            <div className="grid grid-cols-3 gap-2">
                                <div className="col-span-1">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">الرقم</label>
                                    <input type="text" value={employeeId} onChange={e => setEmployeeId(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                                <div className="col-span-2">
                                    <label className="block text-xs font-medium text-gray-700 mb-1">الاسم</label>
                                    <input type="text" value={employeeName} onChange={e => setEmployeeName(e.target.value)} className="w-full text-sm p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                </div>
                            </div>
                        </div>

                        <div className="border-t border-gray-100 pt-4 space-y-3">
                            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">إعدادات الجدول</h3>
                            <div className="grid grid-cols-2 gap-2">
                                <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:bg-gray-50 p-1 rounded transition-colors">
                                    <input type="checkbox" checked={showItemCode} onChange={(e) => setShowItemCode(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4" />
                                    <span>رقم الصنف</span>
                                </label>
                                <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:bg-gray-50 p-1 rounded transition-colors">
                                    <input type="checkbox" checked={showUnit} onChange={(e) => setShowUnit(e.target.checked)} className="rounded border-gray-300 text-blue-700 focus:ring-blue-500 w-4 h-4" />
                                    <span>الوحدة</span>
                                </label>
                            </div>
                        </div>

                        <div className="border-t border-gray-100 pt-6 pb-8">
                            <button
                                onClick={() => window.print()}
                                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-xl shadow-sm transition-colors flex justify-center items-center gap-2"
                            >
                                <Printer size={20} />
                                <span>طباعة الفاتورة</span>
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
                                {showWarehouse && (
                                    <span className="bg-gray-100 text-gray-800 px-2.5 py-1 rounded font-bold text-xs @[640px]:text-sm border border-gray-200 truncate">
                                        المستودع: {warehouseName}
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Title */}
                        <div className="text-center flex flex-col items-center justify-center shrink-0">
                            <div className="border-2 @[640px]:border-4 border-gray-900 px-4 @[640px]:px-6 py-1 @[640px]:py-2 uppercase tracking-widest text-sm @[640px]:text-xl font-black rounded-lg transform rotate-0 @[640px]:-rotate-2 print:-rotate-2 whitespace-nowrap">
                                فاتورة مبيعات
                            </div>
                        </div>

                        {/* Invoice Meta */}
                        <div className="w-full @[640px]:w-auto flex justify-stretch @[640px]:justify-end min-w-0">
                            {/* eslint-disable-next-line sonarjs/table-header */}
                            <table className="w-full @[640px]:w-auto max-w-full text-xs @[640px]:text-sm border-collapse border border-gray-300 font-medium bg-gray-50">
                                <tbody>
                                    <tr>
                                        <td className="border border-gray-300 px-2.5 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold whitespace-nowrap">الرقم</td>
                                        <td className="border border-gray-300 px-2.5 @[640px]:px-3 py-1 text-center font-bold text-sm @[640px]:text-lg">{sequenceId}</td>
                                    </tr>
                                    <tr>
                                        <td className="border border-gray-300 px-2.5 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold whitespace-nowrap">التاريخ</td>
                                        <td className="border border-gray-300 px-2.5 @[640px]:px-3 py-1 text-center whitespace-nowrap">{formattedDate}</td>
                                    </tr>
                                    <tr>
                                        <td className="border border-gray-300 px-2.5 @[640px]:px-3 py-1 bg-gray-100 text-gray-700 font-bold whitespace-nowrap">الموظف</td>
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
                            <span>بيانات العميل</span>
                            {showCustomerCode && <span className="text-xs font-mono bg-white px-2 py-0.5 rounded border border-gray-200">{customerCode}</span>}
                        </div>
                        <div className="p-3 @[480px]:p-4">
                            <div className="grid grid-cols-12 gap-y-2.5 gap-x-3 @[480px]:gap-y-3 @[480px]:gap-x-4 text-xs @[480px]:text-sm" data-print-customer-grid>
                                <div className="col-span-12 @[540px]:col-span-6 flex gap-2 min-w-0" data-print-col-6>
                                    <span className="font-bold text-gray-600 shrink-0">اسم العميل:</span>
                                    <span className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 pb-1 truncate">{customerName}</span>
                                </div>
                                {showCity && (
                                    <div className="col-span-12 @[540px]:col-span-6 @[680px]:col-span-3 flex gap-2 min-w-0" data-print-col-3>
                                        <span className="font-bold text-gray-600 shrink-0">المدينة:</span>
                                        <span className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 pb-1 truncate">{city}</span>
                                    </div>
                                )}
                                {showCategory && (
                                    <div className="col-span-12 @[540px]:col-span-6 @[680px]:col-span-3 flex gap-2 min-w-0" data-print-col-3>
                                        <span className="font-bold text-gray-600 shrink-0">الفئة:</span>
                                        <span className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 pb-1 truncate">{category}</span>
                                    </div>
                                )}

                                {showAddress && (
                                    <div className="col-span-12 @[540px]:col-span-6 flex gap-2 min-w-0" data-print-col-6>
                                        <span className="font-bold text-gray-600 shrink-0">العنوان:</span>
                                        <span className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 pb-1 truncate">{address}</span>
                                    </div>
                                )}
                                {showPhone1 && (
                                    <div className="col-span-12 @[540px]:col-span-6 @[680px]:col-span-3 flex gap-2 min-w-0" data-print-col-3>
                                        <span className="font-bold text-gray-600 shrink-0">هاتف 1:</span>
                                        <span className="font-bold text-gray-900 border-b border-gray-300 flex-1 min-w-0 pb-1 truncate">{phone1}</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Line Items */}
                    <div className="min-h-[160px] overflow-x-auto">
                        <table className="w-full min-w-[520px] @[620px]:min-w-0 border-collapse border-2 border-gray-900 text-xs @[640px]:text-sm">
                            <thead>
                                <tr className="bg-gray-100 border-b-2 border-gray-900 text-gray-800">
                                    <th className="border-l border-gray-300 py-2 w-10 text-center">م</th>
                                    {showItemCode && <th className="border-l border-gray-300 py-2 w-24 text-center">رقم الصنف</th>}
                                    <th className="border-l border-gray-300 py-2 px-3 text-right">اسم الصنف</th>
                                    {showUnit && <th className="border-l border-gray-300 py-2 w-16 text-center">الوحدة</th>}
                                    <th className="border-l border-gray-300 py-2 w-16 text-center">الكمية</th>
                                    <th className="border-l border-gray-300 py-2 w-20 text-center">السعر</th>
                                    <th className="py-2 w-24 text-center font-bold">القيمة</th>
                                </tr>
                            </thead>
                            <tbody>
                                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                                {invoice.items.map((item: any, idx: number) => (
                                    <tr key={idx} className="border-b border-gray-300 even:bg-gray-50/50">
                                        <td className="border-l border-gray-300 py-2 text-center text-gray-600 font-medium">{idx + 1}</td>
                                        {showItemCode && <td className="border-l border-gray-300 py-2 text-center font-mono text-gray-600">{item.productCode || '---'}</td>}
                                        <td className="border-l border-gray-300 py-2 px-3 font-bold text-gray-900 text-right">{item.productName}</td>
                                        {showUnit && <td className="border-l border-gray-300 py-2 text-center text-gray-600">{item.productUnit || 'قطعة'}</td>}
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
                                    <span className="font-bold text-xs @[440px]:text-sm text-gray-700">إجمالي الكمية</span>
                                    <span className="font-black text-base @[440px]:text-xl text-gray-900 bg-white px-2.5 py-0.5 @[440px]:py-1 rounded border border-gray-200">
                                        {totalQty}
                                    </span>
                                </div>
                                <div className="flex-1 flex items-center justify-between">
                                    <span className="font-bold text-xs @[440px]:text-sm text-gray-700">الإجمالي العام</span>
                                    <span className="font-black text-lg @[440px]:text-2xl text-gray-900 bg-white px-2.5 py-0.5 @[440px]:py-1 rounded border border-gray-200">
                                        {invoice.totalAmount.toFixed(2)}
                                    </span>
                                </div>
                            </div>

                            <div className="border border-gray-800 p-2.5 @[440px]:p-3 text-center rounded bg-white relative">
                                <span className="absolute -top-2.5 right-3 bg-white px-1.5 text-[11px] font-bold text-gray-600">المبلغ بالحروف</span>
                                <p className="font-bold text-gray-900 text-xs @[440px]:text-sm @[640px]:text-base leading-relaxed">
                                    فقط وقدره ( {tafqeet(Number(invoice.totalAmount))} ) لا غير.
                                </p>
                            </div>
                        </div>

                        {/* Financial Balances */}
                        <div className="w-full @[640px]:w-64 @[760px]:w-72 border-2 border-gray-900 rounded-lg overflow-hidden bg-white shrink-0" data-print-financials>
                            <div className="bg-gray-900 text-white text-center py-1 font-bold text-xs @[440px]:text-sm tracking-widest">
                                كشف الحساب
                            </div>
                            <div className="grid grid-cols-2 text-xs @[440px]:text-sm divide-x divide-x-reverse divide-gray-200">
                                <div className="bg-gray-100 p-2 font-bold text-gray-700">الرصيد السابق</div>
                                <div className="p-2 font-black text-center">{Number(invoice.previousBalance || 0).toLocaleString('ar-EG')}</div>

                                <div className="bg-gray-100 p-2 font-bold text-gray-700 border-t border-gray-200">قيمة الفاتورة</div>
                                <div className="p-2 font-black text-center border-t border-gray-200 text-blue-700">{Number(invoice.totalAmount).toLocaleString('ar-EG')}</div>

                                <div className="bg-gray-100 p-2 font-bold text-gray-700 border-t border-gray-200 flex flex-col justify-center">
                                    <span>المدفوع</span>
                                    <span className="text-[10px] font-normal text-gray-600">{invoice.paymentMethod === 'CREDIT' ? 'آجل' : 'نقداً'}</span>
                                </div>
                                <div className="p-2 font-black text-center border-t border-gray-200 text-green-800 flex items-center justify-center">
                                    {Number(invoice.amountPaid || 0).toLocaleString('ar-EG')}
                                </div>

                                <div className="bg-gray-100 p-2 font-bold text-gray-700 border-t border-gray-200">متبقي الفاتورة</div>
                                <div className="p-2 font-black text-center border-t border-gray-200">
                                    {Math.max(0, Number(invoice.totalAmount) - Number(invoice.amountPaid || 0)).toLocaleString('ar-EG')}
                                </div>

                                <div className="bg-gray-200 p-2 font-black text-gray-900 border-t border-gray-300">رصيد حساب العميل بعد الفاتورة</div>
                                <div className="p-2 font-black text-center text-lg @[440px]:text-xl border-t border-gray-300 bg-gray-50 text-red-700">
                                    {Number(invoice.currentBalance || 0).toLocaleString('ar-EG')}
                                </div>
                                {invoice.refundedAmount > 0 && <>
                                    <div className="bg-gray-100 p-2 font-bold text-gray-700 border-t">المرتجعات</div>
                                    <div className="p-2 font-black text-center border-t">{invoice.refundedAmount.toLocaleString('ar-EG')}</div>
                                    {invoice.customer && <>
                                        <div className="bg-gray-100 p-2 font-bold text-gray-700 border-t">رصيد العميل الآن</div>
                                        <div className="p-2 font-black text-center border-t">{Number(invoice.customer.balance).toLocaleString('ar-EG')}</div>
                                    </>}
                                </>}
                            </div>
                        </div>
                    </div>

                    {/* Signatures */}
                    <div className="mt-8 @[640px]:mt-12 flex justify-between gap-4 px-2 @[480px]:px-8 @[640px]:px-16 text-sm @[640px]:text-lg font-bold">
                        <div className="text-center w-28 @[640px]:w-40 flex flex-col items-center">
                            <div className="h-10 @[640px]:h-12 border-b-2 border-dashed border-gray-400 w-full mb-2"></div>
                            <span className="text-gray-600 text-xs @[640px]:text-sm">توقيع المستلم</span>
                        </div>
                        <div className="text-center w-28 @[640px]:w-40 flex flex-col items-center">
                            <div className="h-10 @[640px]:h-12 border-b-2 border-dashed border-gray-400 w-full mb-2"></div>
                            <span className="text-gray-600 text-xs @[640px]:text-sm">توقيع المسئول</span>
                        </div>
                    </div>

                </div>
            </div>
        </div>
    );
}

