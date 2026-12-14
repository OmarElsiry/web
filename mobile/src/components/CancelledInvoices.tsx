'use client';

import { useCallback, useState } from 'react';
import { getCancelledInvoices } from '@/app/actions/invoices';
import { cairoTime } from '@/lib/invoice-summary';

export function CancelledInvoices({ ar }: { ar: boolean }) {
    const [rows, setRows] = useState<Awaited<ReturnType<typeof getCancelledInvoices>>>();
    const [failed, setFailed] = useState(false);
    const label = (arabic: string, english: string) => ar ? arabic : english;

    const load = useCallback(async (event: React.ToggleEvent<HTMLDetailsElement>) => {
        if (!event.currentTarget.open) return;
        setFailed(false);
        setRows(undefined);
        try {
            setRows(await getCancelledInvoices());
        } catch {
            setFailed(true);
        }
    }, []);

    return <details onToggle={load} className="rounded-xl border border-border p-3 text-xs">
        <summary className="cursor-pointer font-bold">{label('الفواتير الملغاة', 'Cancelled invoices')}</summary>
        <p className="my-2 text-muted-foreground">{label(
            'آخر ٥٠ فاتورة ملغاة. لا تُحتسب ضمن المبيعات أو المديونية.',
            'Up to 50 recent cancellations. These amounts are excluded from sales and debt.',
        )}</p>
        {failed && <p role="alert">{label('تعذّر تحميل الفواتير الملغاة.', 'Could not load cancellations.')}</p>}
        {!failed && !rows && <p role="status">{label('جارٍ التحميل…', 'Loading…')}</p>}
        {rows?.length === 0 && <p>{label('لا توجد فواتير ملغاة.', 'No cancelled invoices.')}</p>}
        {rows?.map(row => (
            <div key={row.id} className="flex flex-wrap items-center gap-2 border-t border-border py-2">
                <strong>{label('ملغاة', 'Cancelled')} #{row.id.slice(0, 8).toUpperCase()}</strong>
                <span>{row.customerName || label('عميل نقدي', 'Walk-in')}</span>
                {row.issued && <span>{label('وقت الإصدار', 'Issued')} {cairoTime(row.issued, ar)}</span>}
                {row.totalAmount != null && <span className="ms-auto tabular-nums">
                    {row.totalAmount.toLocaleString(label('ar-EG', 'en-GB'), { style: 'currency', currency: 'EGP' })}
                </span>}
            </div>
        ))}
    </details>;
}
