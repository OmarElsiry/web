import { roundCurrency } from './customer-payments';

export interface InvoiceSettlement {
    liveBalance: number | null;
    invoiceDue: number | null;
    refundedAmount: number;
    debtApplied: number | null;
    asOf: string;
}

type InvoiceAmounts = InvoiceSettlement & {
    totalAmount: number;
    amountPaid: number;
    previousBalance: number;
    currentBalance: number;
};

export function invoiceStatus(invoice: Pick<InvoiceAmounts, 'invoiceDue' | 'totalAmount' | 'refundedAmount'>, ar: boolean) {
    const label = (arabic: string, english: string) => ar ? arabic : english;
    const net = roundCurrency(invoice.totalAmount - invoice.refundedAmount);
    let settlement = label('غير مسددة', 'Unpaid');
    if (invoice.invoiceDue == null) settlement = label('تحتاج مراجعة', 'Needs review');
    else if (invoice.invoiceDue === 0) settlement = label('مسوّاة', 'Settled');
    else if (invoice.invoiceDue < net) settlement = label('مسددة جزئيًا', 'Partially paid');
    let returns = label('بدون مرتجع', 'No returns');
    if (invoice.refundedAmount > 0) {
        if (net <= 0) returns = label('مرتجع كامل', 'Fully refunded');
        else returns = label('مرتجع جزئي', 'Partially refunded');
    }
    return { settlement, returns };
}

export function invoiceFinancials(invoice: InvoiceAmounts) {
    const rows: Array<[string, string, number | null]> = [
        ['Grand Total', 'قيمة الفاتورة', invoice.totalAmount],
        ['Amount Paid', 'المدفوع وقت البيع', invoice.amountPaid],
        ['Previous Balance', 'الرصيد السابق', invoice.previousBalance],
        ['Invoice Due at Issue', 'متبقي الفاتورة وقت البيع', Math.max(0, roundCurrency(invoice.totalAmount - invoice.amountPaid))],
        ['Customer Balance at Issue', 'رصيد العميل وقت البيع', invoice.currentBalance],
    ];
    if (invoice.refundedAmount > 0) {
        const cash = invoice.debtApplied == null ? null : roundCurrency(invoice.refundedAmount - invoice.debtApplied);
        rows.push(['Returns', 'المرتجعات', invoice.refundedAmount],
            ['Debt Reduction', 'خصم من المديونية', invoice.debtApplied],
            ['Cash to Reimburse', 'المطلوب ردّه للعميل', cash],
            ['Net after Returns', 'الصافي بعد المرتجعات', roundCurrency(invoice.totalAmount - invoice.refundedAmount)]);
    }
    rows.push(['Invoice Due Now', 'متبقي الفاتورة الآن', invoice.invoiceDue]);
    if (invoice.liveBalance != null) rows.push(['Customer Balance Now', 'رصيد العميل الآن', invoice.liveBalance]);
    return rows;
}

export function cairoTime(value: string | Date, ar = false) {
    // Invoice dates are UTC timestamp-without-time-zone in PostgREST.
    const utc = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(value);
    const date = new Date(utc ? value + 'Z' : value);
    return new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-GB', {
        dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Cairo',
    }).format(date);
}

export function invoiceLink(origin: string, id: string, locale: string) {
    const site = new URL(process.env.NEXT_PUBLIC_INVOICE_URL || origin);
    if (!['https:', 'http:'].includes(site.protocol)) throw new Error('Invalid invoice origin');
    if (!/^[a-zA-Z0-9_-]{1,150}$/.test(id)) throw new Error('Invalid invoice ID');
    return `${site.origin}/${locale === 'ar' ? 'ar' : 'en'}/invoices/${id}/print`;
}
