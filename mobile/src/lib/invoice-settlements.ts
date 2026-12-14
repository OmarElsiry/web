import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { createAdminClient } from '@/lib/supabase/server';
import { hasBusinessPermission } from '@/lib/permissions';
import { AuthorizationError } from '@/lib/errors';
import type { InvoiceSettlement } from './invoice-summary';

export async function requireInvoiceAccess(actorId?: string, allowProfits = false) {
    if (!actorId) throw new AuthorizationError();
    const actor = await getPrisma().user.findUnique({
        where: { id: actorId },
        select: { role: true, permissions: true },
    });
    const invoiceAccess = hasBusinessPermission(actor, 'invoices');
    if (!invoiceAccess && !(allowProfits && hasBusinessPermission(actor, 'profits'))) throw new AuthorizationError();
    return invoiceAccess;
}

export async function getInvoiceSettlements(actorId: string, ids: string[]) {
    type Result = Record<string, InvoiceSettlement>;
    if (getDatabaseTransportMode() === 'supabase-https') {
        const client = await createAdminClient();
        const { data, error } = await client.rpc('invoice_settlements', { p_actor: actorId, p_ids: ids });
        if (error) throw new Error(error.message);
        return data as Result;
    }
    const [row] = await getPrisma().$queryRaw<{ result: Result }[]>`
        SELECT public.invoice_settlements(${actorId}::text, ${JSON.stringify(ids)}::jsonb) AS result`;
    return row.result;
}

// Both print formats use the same guarded snapshot and never expose raw audit data.
export async function loadInvoiceDocument(actorId: string, id: string) {
    await requireInvoiceAccess(actorId);
    const prisma = getPrisma();
    const [invoice, summaries] = await Promise.all([
        prisma.invoice.findUnique({
            where: { id },
            select: {
                id: true, date: true, customerId: true, customerName: true, customerAddress: true,
                customerPhone: true, paymentMethod: true, totalAmount: true, amountPaid: true,
                previousBalance: true, currentBalance: true,
                user: { select: { id: true, name: true, username: true, phone: true, address: true } },
                customer: { select: { name: true, address: true, phone: true, governorate: true } },
                items: { select: {
                    id: true, quantity: true, unitPrice: true, subtotal: true,
                    product: { select: { name: true, sku: true, unit: true } },
                } },
            },
        }),
        getInvoiceSettlements(actorId, [id]),
    ]);
    if (!invoice || !Object.hasOwn(summaries, id)) {
        const audit = await prisma.auditLog.findUnique({
            where: { id: 'order-draft:sale:' + id },
            select: { action: true },
        });
        if (audit?.action === 'ORDER_EDIT_DISCARDED') {
            return { cancelled: true as const };
        }
        return null;
    }
    return {
        ...invoice,
        ...summaries[id],
        cancelled: false as const,
        totalAmount: Number(invoice.totalAmount),
        previousBalance: Number(invoice.previousBalance || 0),
        amountPaid: Number(invoice.amountPaid || 0),
        currentBalance: Number(invoice.currentBalance || 0),
        customerName: invoice.customerName || invoice.customer?.name,
        customerAddress: invoice.customerAddress || invoice.customer?.address,
        customerPhone: invoice.customerPhone || invoice.customer?.phone,
        items: invoice.items.map(item => ({
            id: item.id, quantity: Number(item.quantity),
            unitPrice: Number(item.unitPrice), subtotal: Number(item.subtotal),
            productCode: item.product.sku, productName: item.product.name, productUnit: item.product.unit,
        })),
    };
}
