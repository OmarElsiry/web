'use client';

import { useEffect, useState } from 'react';
import { previewRefund, type CreateRefundInput, type RefundQuote } from '@/app/actions/refunds';

export function useRefundPreview(invoiceId: string | undefined, items: CreateRefundInput['items']) {
    const [attempt, setAttempt] = useState(0);
    const [response, setResponse] = useState<{
        invoiceId: string;
        items: typeof items;
        attempt: number;
        result: RefundQuote | { error: string };
    }>();

    useEffect(() => {
        if (!invoiceId || !items.length) return;
        let active = true;
        const timer = setTimeout(async () => {
            const result = await previewRefund(invoiceId, items).catch(() => ({ error: 'unavailable' }));
            if (active) setResponse({ invoiceId, items, attempt, result });
        }, 150);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [invoiceId, items, attempt]);

    // Changing even one line invalidates the previous confirmation immediately.
    const result = response && response.invoiceId === invoiceId && response.items === items &&
        response.attempt === attempt ? response.result : undefined;
    return {
        quote: result && !('error' in result) ? result : undefined,
        error: result && 'error' in result ? result.error : undefined,
        refresh: () => setAttempt(value => value + 1),
    };
}

export function RefundPreview({ preview, isAr }: {
    preview: ReturnType<typeof useRefundPreview>;
    isAr: boolean;
}) {
    const label = (arabic: string, english: string) => isAr ? arabic : english;
    const { quote, error } = preview;
    if (error) {
        let message = label('تعذرت معاينة المرتجع.', 'Refund preview unavailable.');
        if (error === 'refund_invoice_changed') message = label('تغيّرت الفاتورة. أعد فتحها لمراجعة الكميات والأسعار.', 'The invoice changed. Reopen it to review prices and quantities.');
        if (error === 'refund_exceeds_total') message = label('قيمة المرتجع أكبر من المتبقي في الفاتورة.', 'The return exceeds the amount left on this invoice.');
        return <p role="alert" className="text-xs text-red-800 dark:text-red-200">
            {message} <button type="button" onClick={preview.refresh} className="underline">{label('إعادة المحاولة', 'Retry')}</button>
        </p>;
    }
    if (!quote) return <p role="status" className="text-xs">{label('جارٍ حساب المرتجع…', 'Calculating refund…')}</p>;
    const money = (value: number) => value.toLocaleString(label('ar-EG', 'en-GB'), { style: 'currency', currency: 'EGP' });
    return (
        <section aria-live="polite" className="[@media(min-height:640px)]:sticky bottom-0 z-10 rounded-xl border border-border bg-white p-2.5 text-xs space-y-1.5 shadow-sm dark:bg-neutral-900">
            <dl className="grid grid-cols-2 gap-2 tabular-nums">
                {quote.balanceBefore != null && quote.balanceAfter != null && <>
                    <div><dt>{label('رصيد العميل قبل المرتجع', 'Balance before return')}</dt><dd className="font-bold">{money(quote.balanceBefore)}</dd></div>
                    <div><dt>{label('الرصيد بعد المرتجع', 'Balance after return')}</dt><dd className="font-bold">{money(quote.balanceAfter)}</dd></div>
                </>}
                <div><dt>{label('خصم من المديونية', 'Debt reduction')}</dt><dd className="font-bold">{money(quote.debtApplied)}</dd></div>
                <div><dt>{label('المطلوب ردّه للعميل', 'Cash to reimburse')}</dt><dd className="font-bold">{money(quote.reimburse)}</dd></div>
            </dl>
            {quote.balanceBefore == null && <p>{label('لا يوجد حساب عميل مرتبط.', 'No customer account linked.')}</p>}
            {quote.reimburse > 0 && <p>{label('ردّ المبلغ للعميل خارج النظام. لا تُحوّل الأموال تلقائيًا.', 'Reimburse the customer separately. No money is transferred automatically.')}</p>}
        </section>
    );
}
