'use server';

import getPrisma from '@/lib/prisma';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { PrismaClient } from '@/generated/client';
import { getCurrentUser } from './permissions';
import { getDefaultPermissions } from '@/lib/permissions';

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
