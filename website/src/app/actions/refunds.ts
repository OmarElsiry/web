/* eslint-disable @typescript-eslint/no-explicit-any */
'use server'

import { randomUUID } from 'node:crypto';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { createAdminClient } from '@/lib/supabase/server';
import { requireInvoiceAccess } from '@/lib/invoice-settlements';
import { getCurrentUser } from './permissions';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { revalidatePath } from 'next/cache';
import { PrismaClient } from '@/generated/client';

export type RefundQuote = {
    total: number;
    debtApplied: number;
    reimburse: number;
    balanceBefore: number | null;
    balanceAfter: number | null;
};

export type CreateRefundInput = {
    expectedQuote?: RefundQuote;
    invoiceId?: string;
    requestId?: string;
    items: {
        itemId?: string;
        expectedAvailable?: number;
        productId: string;
        quantity: number;
        unitPrice: number;
        condition: 'NEW' | 'DEFECTIVE';
    }[];
    reason?: string;
};

const refundErrors: Record<string, string> = {
    forbidden: 'You do not have permission to register refunds.',
    refund_reversed: 'This refund was reversed. Start a new refund from the original invoice.',
    invalid_refund: 'Review the products, quantities and amounts before saving the refund.',
    refund_quote_changed: 'The account changed. Review the refreshed refund preview and confirm again.',
    refund_invoice_changed: 'The invoice price or refundable quantity changed. Refresh the invoice list and review the refund.',
    refund_exceeds_total: 'The refund and any previous returns exceed the invoice total.',
    refund_warehouse_missing: 'No warehouse is available to receive the returned units.',
};

export async function previewRefund(invoiceId: string, items: CreateRefundInput['items']): Promise<RefundQuote | { error: string }> {
    const actor = await getCurrentUser();
    if (!actor) return { error: 'forbidden' };
    if (typeof invoiceId !== 'string' || !invoiceId || invoiceId.length > 150 ||
        !Array.isArray(items) || !items.length || items.length > 500) return { error: 'invalid_refund' };
    if (getDatabaseTransportMode() === 'supabase-https') {
        const client = await createAdminClient();
        const { data, error } = await client.rpc('preview_order_refund', {
            p_actor: actor.id, p_invoice_id: invoiceId, p_items: items,
        });
        return error ? { error: 'unavailable' } : data;
    }
    const [row] = await getPrisma().$queryRaw<{ result: RefundQuote | { error: string } }[]>`
        SELECT public.preview_order_refund(${actor.id}::text, ${invoiceId}::text, ${JSON.stringify(items)}::jsonb) AS result`;
    return row.result;
}

export async function createRefund(input: CreateRefundInput) {
    try {
        const actor = await getCurrentUser();
        if (!actor) return { success: false as const, error: refundErrors.forbidden };
        const id = input.requestId ?? randomUUID();
        if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) {
            return { success: false as const, error: refundErrors.invalid_refund };
        }
        const invoiceId = input.invoiceId ?? null;
        if (invoiceId && !input.expectedQuote) {
            return { success: false as const, error: refundErrors.refund_quote_changed, code: 'refund_quote_changed' };
        }
        const payload = { items: input.items, reason: input.reason, expectedQuote: input.expectedQuote };
        let result: { error?: string; id: string; debtApplied: number; reimburse: number };
        if (getDatabaseTransportMode() === 'supabase-https') {
            const client = await createAdminClient();
            const { data, error } = await client.rpc('record_order_refund', {
                p_actor: actor.id, p_refund_id: id, p_invoice_id: invoiceId, p_payload: payload,
            });
            if (error) throw new Error(error.message);
            result = data;
        } else {
            const [row] = await getPrisma().$queryRaw<{ result: typeof result }[]>`
                SELECT public.record_order_refund(
                    ${actor.id}::text, ${id}::text, ${invoiceId}::text, ${JSON.stringify(payload)}::jsonb
                ) AS result`;
            result = row.result;
        }

        if (result.error) {
            if (result.error === 'refund_invoice_changed') appCache.invalidateTags([CACHE_TAGS.INVOICES, CACHE_TAGS.REFUNDS]);
            return { success: false as const, error: refundErrors[result.error] ?? 'Unable to save the refund.', code: result.error };
        }

        appCache.invalidateTags([
            CACHE_TAGS.CUSTOMERS, CACHE_TAGS.DEBTS, CACHE_TAGS.REFUNDS, CACHE_TAGS.INVENTORY, CACHE_TAGS.PRODUCTS,
            CACHE_TAGS.INVOICES, CACHE_TAGS.DASHBOARD, CACHE_TAGS.TRANSACTIONS, CACHE_TAGS.AUDIT,
        ]);
        revalidatePath('/[locale]', 'layout');
        return { success: true as const, debtApplied: result.debtApplied, reimburse: result.reimburse };
    } catch (error) {
        console.error('Refund creation failed:', error);
        return { success: false as const, error: 'Unable to save the refund.' };
    }
}

export async function getRefunds() {
    await requireInvoiceAccess((await getCurrentUser())?.id);
    const key = buildCacheKey({ namespace: 'actions:refunds:list' });
    try {
        const { value } = await appCache.getOrSet(
            key,
            async () => {
                const prisma: PrismaClient = getPrisma();
                const refunds = await prisma.refund.findMany({
                    take: 100,
                    select: {
                        id: true,
                        createdAt: true,
                        totalAmount: true,
                        debtApplied: true,
                        reason: true,
                        invoiceId: true,
                        user: { select: { id: true, name: true, username: true } },
                        invoice: { select: { customerName: true, customerPhone: true } },
                        items: {
                            select: {
                                id: true,
                                productId: true,
                                quantity: true,
                                unitPrice: true,
                                condition: true,
                                product: { select: { id: true, name: true, sku: true } },
                            },
                        },
                    },
                    orderBy: { createdAt: 'desc' }
                });

                return refunds.map((ref: any) => ({
                    ...ref,
                    totalAmount: Number(ref.totalAmount),
                    debtApplied: ref.debtApplied == null ? null : Number(ref.debtApplied),
                    items: (ref.items || []).map((item: any) => {
                        const unitPrice = Number(item.unitPrice);
                        return {
                            ...item,
                            unitPrice,
                            subtotal: unitPrice * Number(item.quantity),
                        };
                    })
                }));
            },
            { ttlMs: 0, tags: [CACHE_TAGS.REFUNDS, CACHE_TAGS.INVOICES] }
        );
        return value;
    } catch (error) {
        console.error("Error fetching refunds:", error);
        return [];
    }
}
