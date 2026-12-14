'use server';

import { calculateRefundableQuantities } from '@/lib/invoice-refunds';
import { headers } from 'next/headers';
import QRCode from 'qrcode';
import { invoiceLink } from '@/lib/invoice-summary';
import { getInvoiceSettlements, loadInvoiceDocument, requireInvoiceAccess } from '@/lib/invoice-settlements';
import getPrisma from '@/lib/prisma';
import { PrismaClient } from '@/generated/client';
import { getCurrentUser } from './permissions';
import { getDefaultPermissions } from '@/lib/permissions';

export async function getInvoices() {
    const prisma: PrismaClient = getPrisma();

    const actor = await getCurrentUser();
    if (!actor) return [];
    const canView = await requireInvoiceAccess(actor.id, true);
    const invoices = await prisma.invoice.findMany({
        take: 50,
        orderBy: { date: 'desc' },
        select: {
            id: true,
            date: true,
            totalAmount: true,
            paymentMethod: true,
            customerName: true,
            customerPhone: true,
            customerAddress: true,
            customerId: true,
            previousBalance: true,
            amountPaid: true,
            currentBalance: true,
            user: {
                select: { id: true, name: true, username: true, phone: true, address: true }
            },
            items: {
                select: {
                    id: true,
                    productId: true,
                    quantity: true,
                    unitPrice: true,
                    subtotal: true,
                    product: {
                        select: { id: true, name: true, sku: true, unit: true, baseSellingPrice: true }
                    }
                }
            },
            refunds: {
                select: {
                    items: { select: { invoiceItemId: true, productId: true, quantity: true } }
                }
            }
        }
    });

    // Profit reports use this action too. Keep account and contact details private
    // when the role has only the profits permission.
    if (!canView) return invoices.map(inv => ({
        id: inv.id, date: inv.date, customerName: inv.customerName, totalAmount: Number(inv.totalAmount),
        items: inv.items.map(item => ({
            productId: item.productId, quantity: item.quantity,
            unitPrice: Number(item.unitPrice), subtotal: Number(item.subtotal),
            product: { name: item.product.name, sku: item.product.sku },
        })),
    }));

    const settlements = await getInvoiceSettlements(actor.id, invoices.map(inv => inv.id));
    return invoices.filter(inv => Object.hasOwn(settlements, inv.id)).map(({ refunds, ...inv }) => {
        const refundable = calculateRefundableQuantities(inv.items, refunds.flatMap(ref => ref.items));

        return {
            ...inv,
            ...settlements[inv.id],
            totalAmount: Number(inv.totalAmount),
            previousBalance: Number(inv.previousBalance || 0),
            amountPaid: Number(inv.amountPaid || 0),
            currentBalance: Number(inv.currentBalance || 0),
            items: inv.items.map(item => ({
                ...item,
                product: {
                    ...item.product,
                    baseSellingPrice: Number(item.product.baseSellingPrice),
                },
                unitPrice: Number(item.unitPrice),
                subtotal: Number(item.subtotal),
                refundableQuantity: refundable.get(item.id) ?? 0
            }))
        };
    });
}


export async function getCurrentInvoiceReportDue(invoiceIds: string[]) {
    const user = await getCurrentUser();
    const permissions = user?.permissions.length ? user.permissions : getDefaultPermissions(user?.role ?? '');
    if (!user || (user.role !== 'ROOT' && !permissions.includes('invoices'))) {
        throw new Error('Unauthorized');
    }
    if (!Array.isArray(invoiceIds) || invoiceIds.length > 50 ||
        invoiceIds.some((id) => typeof id !== 'string' || !id || id.length > 150)) {
        throw new Error('Invalid invoice selection');
    }
    if (invoiceIds.length === 0) return 0;

    const invoices = await getPrisma().invoice.findMany({
        where: { id: { in: invoiceIds } },
        select: { customer: { select: { id: true, balance: true } } },
    });
    const balances = new Map<string, number>();
    for (const { customer } of invoices) {
        if (customer) balances.set(customer.id, Math.max(0, Math.round(Number(customer.balance) * 100)));
    }
    return [...balances.values()].reduce((sum, cents) => sum + cents, 0) / 100;
}

export async function getInvoiceById(id: string, locale: string) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,150}$/.test(id)) return null;
    const actor = await getCurrentUser();
    const invoice = actor && await loadInvoiceDocument(actor.id, id);
    if (!invoice || invoice.cancelled) return invoice;
    const request = await headers();
    const origin = request.get('origin') || `https://${request.get('host')}`;
    const url = invoiceLink(origin, invoice.id, locale);
    const qr = await QRCode.toDataURL(url, { margin: 4, scale: 6 });
    return { ...invoice, url, qr };
}

export async function getCancelledInvoices() {
    const actor = await getCurrentUser();
    await requireInvoiceAccess(actor?.id);
    const prefix = 'order-draft:sale:';
    const cancelled = await getPrisma().auditLog.findMany({
        where: { action: 'ORDER_EDIT_DISCARDED', id: { startsWith: prefix } },
        select: { id: true, reason: true },
        orderBy: { timestamp: 'desc' },
        take: 50,
    });
    return cancelled.map(({ id, reason }) => {
        const original = JSON.parse(reason || '{}');
        return {
            id: id.slice(prefix.length),
            customerName: typeof original.name === 'string' ? original.name : null,
            issued: typeof original.date === 'string' ? original.date : null,
            totalAmount: original.totalAmount == null ? null : Number(original.totalAmount),
        };
    });
}
