'use server';

import getPrisma from '@/lib/prisma';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { PrismaClient } from '@/generated/client';

// Update type definition if not global, but for now we'll imply it from usage
export async function getInvoices() {
    const key = buildCacheKey({ namespace: 'actions:invoices:list' });
    const { value } = await appCache.getOrSet(
        key,
        async () => {
            const prisma: PrismaClient = getPrisma();

            // Fetch latest 50 for now (pagination can be added later)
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
                            items: { select: { productId: true, quantity: true } }
                        }
                    }
                }
            });

            return invoices.map(({ refunds, ...inv }) => {
                const refundedQtyMap = new Map<string, number>();
                refunds?.forEach(ref => {
                    ref.items.forEach(ri => {
                        const current = refundedQtyMap.get(ri.productId) || 0;
                        refundedQtyMap.set(ri.productId, current + ri.quantity);
                    });
                });

                return {
                    ...inv,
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
                        refundableQuantity: Math.max(0, item.quantity - (refundedQtyMap.get(item.productId) || 0))
                    }))
                };
            });
        },
        { ttlMs: 25_000, tags: [CACHE_TAGS.INVOICES, CACHE_TAGS.REFUNDS] }
    );
    return value;
}

export async function getInvoiceById(id: string) {
    const prisma: PrismaClient = getPrisma();
    const invoice = await prisma.invoice.findUnique({
        where: { id },
        include: {
            user: {
                select: { id: true, name: true, username: true, phone: true, address: true } // Employee/User details
            },
            customer: true,
            items: {
                include: {
                    product: {
                        include: {
                            category: true
                        }
                    }
                }
            },
            refunds: {
                include: { items: true }
            }
        }
    });

    if (!invoice) return null;

    const refundedQtyMap = new Map<string, number>();
    invoice.refunds?.forEach(ref => {
        ref.items.forEach(ri => {
            const current = refundedQtyMap.get(ri.productId) || 0;
            refundedQtyMap.set(ri.productId, current + ri.quantity);
        });
    });

    return {
        ...invoice,
        totalAmount: Number(invoice.totalAmount),
        previousBalance: Number(invoice.previousBalance || 0),
        amountPaid: Number(invoice.amountPaid || 0),
        currentBalance: Number(invoice.currentBalance || 0),
        items: invoice.items.map(item => ({
            ...item,
            unitPrice: Number(item.unitPrice),
            subtotal: Number(item.subtotal),
            refundableQuantity: Math.max(0, item.quantity - (refundedQtyMap.get(item.productId) || 0)),
            // Ensure product fields are accessible
            productCode: item.product.sku,
            productName: item.product.name,
            productUnit: item.product.unit,
            categoryName: item.product.category?.name
        }))
    };
}

type InvoiceTx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];
type IncomingInvoiceItem = { id: string; productId: string; quantity: number; unitPrice: number };
type ExistingInvoiceItem = { id: string; productId: string; quantity: number };

async function adjustInventoryStock(
    tx: InvoiceTx,
    productId: string,
    locationId: string | undefined,
    delta: number
) {
    if (!locationId || delta === 0) return;
    const inventory = await tx.inventory.findFirst({ where: { productId, locationId } });
    if (!inventory) return;
    const newStock = inventory.quantity + delta;
    if (newStock < 0) {
        const product = await tx.product.findUnique({ where: { id: productId } });
        throw new Error(`Insufficient stock for ${product?.name || productId}. Available: ${inventory.quantity}`);
    }
    await tx.inventory.update({ where: { id: inventory.id }, data: { quantity: newStock } });
}

async function syncInvoiceItems(
    tx: InvoiceTx,
    invoiceId: string,
    existingItems: ExistingInvoiceItem[],
    incomingItems: IncomingInvoiceItem[]
): Promise<number> {
    const loc = await tx.location.findFirst();
    const existingIds = new Set(incomingItems.filter(i => !i.id.startsWith('new-')).map(i => i.id));
    let totalAmount = 0;

    for (const removed of existingItems) {
        if (existingIds.has(removed.id)) continue;
        await adjustInventoryStock(tx, removed.productId, loc?.id, removed.quantity);
        await tx.invoiceItem.delete({ where: { id: removed.id } });
    }

    for (const updatedItem of incomingItems) {
        if (updatedItem.id.startsWith('new-')) {
            await adjustInventoryStock(tx, updatedItem.productId, loc?.id, -updatedItem.quantity);
            const subtotal = updatedItem.quantity * updatedItem.unitPrice;
            await tx.invoiceItem.create({
                data: { invoiceId, productId: updatedItem.productId, quantity: updatedItem.quantity, unitPrice: updatedItem.unitPrice, subtotal }
            });
            totalAmount += subtotal;
            continue;
        }

        const existingItem = existingItems.find(i => i.id === updatedItem.id);
        if (!existingItem) continue;

        await adjustInventoryStock(tx, updatedItem.productId, loc?.id, existingItem.quantity - updatedItem.quantity);
        const newSubtotal = updatedItem.quantity * updatedItem.unitPrice;
        await tx.invoiceItem.update({
            where: { id: updatedItem.id },
            data: { quantity: updatedItem.quantity, unitPrice: updatedItem.unitPrice, subtotal: newSubtotal }
        });
        totalAmount += newSubtotal;
    }

    return totalAmount;
}

async function syncCustomerRunningBalance(tx: InvoiceTx, customerId: string | null) {
    if (!customerId) return;
    const latestInvoice = await tx.invoice.findFirst({
        where: { customerId },
        orderBy: { date: 'desc' },
        select: { currentBalance: true }
    });
    if (latestInvoice) {
        await tx.customer.update({
            where: { id: customerId },
            data: { balance: Number(latestInvoice.currentBalance) }
        });
    }
}

export async function updateInvoice(
    invoiceId: string,
    data: {
        customerName?: string;
        customerPhone?: string;
        customerAddress?: string;
        paymentMethod?: 'CASH' | 'CREDIT' | 'INSTAPAY';
        amountPaid?: number;
        previousBalance?: number;
        date?: string | Date;
        items?: IncomingInvoiceItem[];
    }
) {
    if (!invoiceId) return { success: false, error: 'Invoice ID is required.' };

    const prisma: PrismaClient = getPrisma();

    try {
        const result = await prisma.$transaction(async (tx) => {
            const existing = await tx.invoice.findUnique({
                where: { id: invoiceId },
                include: { items: true, customer: true }
            });

            if (!existing) throw new Error('Invoice not found.');

            const newTotalAmount = data.items !== undefined
                ? await syncInvoiceItems(tx, invoiceId, existing.items, data.items)
                : Number(existing.totalAmount);

            const amountPaid = data.amountPaid ?? Number(existing.amountPaid);
            const previousBalance = data.previousBalance ?? Number(existing.previousBalance);
            const currentBalance = previousBalance + newTotalAmount - amountPaid;

            const updatedInvoice = await tx.invoice.update({
                where: { id: invoiceId },
                data: {
                    totalAmount: newTotalAmount,
                    amountPaid,
                    previousBalance,
                    currentBalance,
                    ...(data.date && { date: new Date(data.date) }),
                    ...(data.paymentMethod && { paymentMethod: data.paymentMethod }),
                    ...(data.customerName !== undefined && { customerName: data.customerName || null }),
                    ...(data.customerPhone !== undefined && { customerPhone: data.customerPhone || null }),
                    ...(data.customerAddress !== undefined && { customerAddress: data.customerAddress || null }),
                },
                include: { items: true }
            });

            await syncCustomerRunningBalance(tx, existing.customerId);

            return updatedInvoice;
        }, { timeout: 15000 });

        appCache.invalidateTags([
            CACHE_TAGS.INVOICES,
            CACHE_TAGS.INVENTORY,
            CACHE_TAGS.CUSTOMERS,
            CACHE_TAGS.DEBTS,
            CACHE_TAGS.DASHBOARD,
        ]);

        // Revalidate all dependent paths
        const { revalidatePath } = await import('next/cache');
        revalidatePath('/dashboard');
        revalidatePath('/invoices');
        revalidatePath('/analytics');
        revalidatePath('/profits');
        revalidatePath('/customers');
        revalidatePath('/sales');

        return {
            success: true,
            invoice: {
                ...result,
                totalAmount: Number(result.totalAmount),
                items: result.items.map(it => ({
                    ...it,
                    unitPrice: Number(it.unitPrice),
                    subtotal: Number(it.subtotal)
                }))
            }
        };
    } catch (error: any) {
        console.error('Failed to update invoice:', error);
        return { success: false, error: error.message || 'Failed to update invoice.' };
    }
}
