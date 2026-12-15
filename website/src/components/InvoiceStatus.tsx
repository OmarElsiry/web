import { cairoTime, invoiceFinancials, invoiceStatus, type InvoiceSettlement } from '@/lib/invoice-summary';

type Summary = InvoiceSettlement & { totalAmount: number };

export function InvoiceStatus({ invoice, ar }: { invoice: Summary; ar: boolean }) {
    if (!invoice.asOf) return null;
    const status = invoiceStatus(invoice, ar);
    return <span className="flex flex-wrap gap-1.5 text-xs font-bold">
        <span className="rounded-lg border border-border bg-secondary px-2 py-1">{status.settlement}</span>
        {invoice.refundedAmount > 0 && <span className="rounded-lg border border-amber-400 bg-amber-50 px-2 py-1 text-amber-950">
            {status.returns} · {invoice.refundedAmount.toLocaleString(ar ? 'ar-EG' : 'en-GB')}
        </span>}
    </span>;
}

export function InvoiceSettlementDetail({ invoice, ar }: {
    invoice: Parameters<typeof invoiceFinancials>[0]; ar: boolean;
}) {
    if (!invoice.asOf) return null;
    const needsReview = ar ? 'تحتاج مراجعة' : 'Needs review';
    const locale = ar ? 'ar-EG' : 'en-GB';
    return <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
        <InvoiceStatus invoice={invoice} ar={ar} />
        <p>{ar ? 'حتى' : 'As of'} {cairoTime(invoice.asOf, ar)} {ar ? 'بتوقيت القاهرة' : '(Cairo)'}</p>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {invoiceFinancials(invoice).slice(5).map(([en, arabic, amount]) => (
                <div key={en} className="flex flex-col gap-1 rounded-lg bg-secondary/50 px-3 py-2">
                    <dt className="font-medium text-muted-foreground">{ar ? arabic : en}</dt>
                    <dd className="text-base font-bold tabular-nums">{amount == null
                        ? needsReview
                        : amount.toLocaleString(locale, { style: 'currency', currency: 'EGP' })}</dd>
                </div>
            ))}
        </dl>
    </div>;
}
