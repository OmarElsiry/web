'use client';

import { useState, useRef, useCallback, useMemo, memo } from 'react';
import { X, AlertCircle, Loader2, RefreshCcw, ShieldAlert, Check } from 'lucide-react';
import { roundCurrency } from '@/lib/customer-payments';
import { getQuotedRefundAmount } from '@/lib/invoice-refunds';
import { createRefund } from '@/app/actions/refunds';
import clsx from 'clsx';

interface Product {
    name: string;
    sku: string;
}

interface InvoiceItem {
    id: string;
    productId: string;
    product: Product;
    quantity: number;
    refundableQuantity: number;
    unitPrice: number;
    subtotal: number;
}

interface Invoice {
    id: string;
    customerName: string | null;
    totalAmount: number;
    refundedAmount: number;
    items?: InvoiceItem[];
}

interface RefundModalProps {
    invoice: Invoice;
    onClose: () => void;
    onSuccess: (applied: number, reimburse: number) => void;
}

export default memo(function RefundModal({ invoice, onClose, onSuccess }: RefundModalProps) {
    const [refundItems, setRefundItems] = useState(() =>
        (invoice.items || [])
            .filter(item => item.refundableQuantity > 0)
            .map(item => ({
                itemId: item.id,
                productId: item.productId,
                name: item.product.name,
                sku: item.product.sku,
                maxQuantity: item.refundableQuantity,
                previouslyReturned: item.quantity - item.refundableQuantity,
                refundQuantity: 0,
                unitPrice: item.subtotal / item.quantity,
                condition: 'NEW' as 'NEW' | 'DEFECTIVE'
            }))
    );

    const requestRef = useRef<{ draft: string; id: string } | null>(null);
    const [reason, setReason] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleQuantityChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const itemId = e.target.dataset.id;
        const val = parseInt(e.target.value) || 0;
        if (!itemId) return;
        setRefundItems(prev => prev.map(item =>
            item.itemId === itemId
                ? { ...item, refundQuantity: Math.min(item.maxQuantity, Math.max(0, val)) }
                : item
        ));
    }, []);

    const handleConditionNew = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const itemId = e.currentTarget.dataset.id;
        if (!itemId) return;
        setRefundItems(prev => prev.map(item =>
            item.itemId === itemId ? { ...item, condition: 'NEW' } : item
        ));
    }, []);

    const handleConditionDefective = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const itemId = e.currentTarget.dataset.id;
        if (!itemId) return;
        setRefundItems(prev => prev.map(item =>
            item.itemId === itemId ? { ...item, condition: 'DEFECTIVE' } : item
        ));
    }, []);

    const handleReasonChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setReason(e.target.value);
    }, []);

    const { totalRefundAmount, hasItemsToRefund } = useMemo(() => {
        let total = 0;
        let hasAny = false;
        for (const item of refundItems) {
            if (item.refundQuantity > 0) {
                hasAny = true;
                total += getQuotedRefundAmount(item.unitPrice, item.refundQuantity, item.previouslyReturned);
            }
        }
        return { totalRefundAmount: roundCurrency(total), hasItemsToRefund: hasAny };
    }, [refundItems]);

    const exceedsRemainingValue = totalRefundAmount > roundCurrency(invoice.totalAmount - invoice.refundedAmount);

    const handleSubmit = useCallback(async () => {
        if (exceedsRemainingValue) return;
        if (!hasItemsToRefund) {
            setError('Please select at least one item to refund.');
            return;
        }

        setLoading(true);
        setError(null);

        try {
            const itemsToRefund = refundItems
                .filter(item => item.refundQuantity > 0)
                .map(item => ({
                    itemId: item.itemId,
                    expectedAvailable: item.maxQuantity,
                    productId: item.productId,
                    quantity: item.refundQuantity,
                    unitPrice: item.unitPrice,
                    condition: item.condition
                }));

            const draft = JSON.stringify({ items: itemsToRefund, reason });
            if (requestRef.current?.draft !== draft) requestRef.current = { draft, id: crypto.randomUUID() };
            const result = await createRefund({
                invoiceId: invoice.id, requestId: requestRef.current.id, items: itemsToRefund, reason
            });

            if (result.success) {
                onSuccess(result.debtApplied, result.reimburse);
            } else {
                setError(result.error || 'Failed to process refund.');
            }
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'An unexpected error occurred.');
        } finally {
            setLoading(false);
        }
    }, [exceedsRemainingValue, hasItemsToRefund, refundItems, invoice.id, reason, onSuccess]);

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 zone-fade-in">
            <div className="bg-card w-full max-w-2xl rounded-2xl border border-border shadow-lg overflow-hidden flex flex-col max-h-[90vh]">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between bg-red-50/50 dark:bg-red-950/10">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 bg-red-100 dark:bg-red-900/30 text-red-700 rounded-lg">
                            <RefreshCcw size={18} />
                        </div>
                        <div>
                            <h3 className="text-lg font-bold">Process Refund</h3>
                            <p className="text-xs text-muted-foreground font-mono mt-0.5">Invoice #{invoice.id.slice(0, 8).toUpperCase()}</p>
                        </div>
                    </div>
                    <button aria-label="Close refund" onClick={onClose} className="p-1.5 hover:bg-secondary rounded-full transition-colors">
                        <X size={18} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                    {error && (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center gap-2">
                            <AlertCircle size={16} className="shrink-0" />
                            {error}
                        </div>
                    )}

                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                            <h4 className="font-bold text-xs uppercase tracking-wider text-muted-foreground">Select Items to Refund</h4>
                            <span className="text-[10px] bg-secondary px-2 py-0.5 rounded-full font-bold">MAX QUANTITY ENFORCED</span>
                        </div>

                        <div className="border border-border rounded-xl overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-secondary/20 text-muted-foreground font-medium text-xs">
                                    <tr>
                                        <th className="px-3 py-2 text-left">Item</th>
                                        <th className="px-3 py-2 text-center">Refund Qty</th>
                                        <th className="px-3 py-2 text-center">Condition</th>
                                        <th className="px-3 py-2 text-right">Subtotal</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                    {refundItems.map(item => (
                                        <tr key={item.itemId} className={clsx("transition-colors cv-row", item.refundQuantity > 0 ? "bg-primary/5" : "hover:bg-muted/30")}>
                                            <td className="px-3 py-2.5">
                                                <div className="font-medium text-sm">{item.name}</div>
                                                <div className="text-[10px] text-muted-foreground">Available: {item.maxQuantity}</div>
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <div className="flex items-center justify-center gap-2">
                                                    <input
                                                        type="number"
                                                        data-id={item.itemId}
                                                        min="0"
                                                        max={item.maxQuantity}
                                                        aria-label={`Refund quantity for ${item.name}`}
                                                        value={item.refundQuantity}
                                                        onChange={handleQuantityChange}
                                                        className="w-14 p-1 text-center border border-border rounded-lg bg-background font-bold focus:ring-2 focus:ring-primary/20 outline-none"
                                                    />
                                                </div>
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <div className="flex justify-center gap-1">
                                                    <button
                                                        data-id={item.itemId}
                                                        onClick={handleConditionNew}
                                                        className={clsx(
                                                            "px-2 py-1 text-[10px] font-bold rounded border transition-colors",
                                                            item.condition === 'NEW' ? "bg-green-100 text-green-700 border-green-200" : "bg-secondary text-muted-foreground border-transparent opacity-50"
                                                        )}
                                                    >
                                                        NEW
                                                    </button>
                                                    <button
                                                        data-id={item.itemId}
                                                        onClick={handleConditionDefective}
                                                        className={clsx(
                                                            "px-2 py-1 text-[10px] font-bold rounded border transition-colors",
                                                            item.condition === 'DEFECTIVE' ? "bg-red-100 text-red-700 border-red-200" : "bg-secondary text-muted-foreground border-transparent opacity-50"
                                                        )}
                                                    >
                                                        DEFECTIVE
                                                    </button>
                                                </div>
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-mono font-bold text-xs sm:text-sm whitespace-nowrap">
                                                EGP {getQuotedRefundAmount(item.unitPrice, item.refundQuantity, item.previouslyReturned).toLocaleString()}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot className="bg-secondary/10 font-bold border-t border-border">
                                    <tr>
                                        <td colSpan={3} className="px-3 py-3 text-right text-xs">TOTAL REFUND</td>
                                        <td className="px-3 py-3 text-right text-red-700 text-base whitespace-nowrap">EGP {totalRefundAmount.toLocaleString()}</td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label htmlFor="refund-reason" className="text-xs font-bold flex items-center gap-2">
                            Reason for Refund <span className="text-[10px] font-normal text-muted-foreground">(Optional)</span>
                        </label>
                        <textarea
                            id="refund-reason"
                            placeholder="Customer returning item because..."
                            value={reason}
                            onChange={handleReasonChange}
                            className="w-full p-3 text-sm rounded-xl border border-border bg-background resize-none h-20 focus:ring-2 focus:ring-primary/20 outline-none transition-colors"
                        />
                    </div>

                    <div className="p-3 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-xl flex items-start gap-2.5">
                        <ShieldAlert className="text-amber-500 shrink-0 mt-0.5" size={16} />
                        <div className="text-xs text-amber-800 dark:text-amber-300">
                            <strong>Inventory Alert:</strong> &apos;New&apos; items will be restocked to the main warehouse. &apos;Defective&apos; items will only update the defective stock counter and will not be available for sale.
                        </div>
                    </div>
                </div>

                {exceedsRemainingValue && (
                    <p role="alert" className="px-4 py-2 text-sm font-semibold text-red-700 dark:text-red-300">
                        This return exceeds the remaining refundable amount of EGP {roundCurrency(invoice.totalAmount - invoice.refundedAmount).toLocaleString()}. Review previous refunds before continuing.
                    </p>
                )}

                <div className="p-4 border-t border-border bg-secondary/5 flex gap-2.5">
                    <button
                        onClick={onClose}
                        className="flex-1 py-2.5 text-xs border border-border rounded-xl font-semibold hover:bg-secondary transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleSubmit}
                        disabled={loading || !hasItemsToRefund || exceedsRemainingValue}
                        className="flex-1 py-2.5 text-xs bg-red-600 text-white rounded-xl font-bold hover:bg-red-700 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
                    >
                        {loading ? <Loader2 className="animate-spin" size={16} /> : <><Check size={16} /> Process Refund</>}
                    </button>
                </div>
            </div>
        </div>
    );
});
