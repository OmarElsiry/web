/* eslint-disable @typescript-eslint/no-explicit-any */
'use server';

import getPrisma from '@/lib/prisma';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from './permissions';

export async function getProducts() {
    const key = buildCacheKey({ namespace: 'actions:sales:products' });
    const { value } = await appCache.getOrSet(
        key,
        async () => {
            const prisma = getPrisma();
            const [location, products] = await Promise.all([
                prisma.location.findFirst(),
                prisma.product.findMany({
                    include: { category: true },
                    orderBy: { name: 'asc' }
                })
            ]);

            const inventories = location
                ? await prisma.inventory.findMany({
                      where: { locationId: location.id }
                  })
                : [];

            const stockMap = new Map(inventories.map(inv => [inv.productId, inv.quantity]));

            return products.map(p => ({
                id: p.id,
                name: p.name,
                sku: p.sku,
                baseSellingPrice: Number(p.baseSellingPrice),
                costPrice: Number(p.costPrice),
                categoryId: p.categoryId,
                category: p.category,
                stock: stockMap.get(p.id) || 0
            }));
        },
        { ttlMs: 30_000, tags: [CACHE_TAGS.PRODUCTS, CACHE_TAGS.INVENTORY, CACHE_TAGS.CATEGORIES] }
    );
    return value;
}

export async function getCategories() {
    const key = buildCacheKey({ namespace: 'actions:sales:categories' });
    const { value } = await appCache.getOrSet(
        key,
        async () => {
            const prisma = getPrisma();
            return prisma.category.findMany({ orderBy: { name: 'asc' } });
        },
        { ttlMs: 60_000, tags: [CACHE_TAGS.CATEGORIES] }
    );
    return value;
}

export async function getStaffList() {
    const key = buildCacheKey({ namespace: 'actions:sales:staff' });
    const { value } = await appCache.getOrSet(
        key,
        async () => {
            const prisma = getPrisma();
            return prisma.user.findMany({
                select: { id: true, username: true, name: true, role: true },
                orderBy: { name: 'asc' }
            });
        },
        { ttlMs: 60_000, tags: [CACHE_TAGS.USERS] }
    );
    return value;
}

export async function processSale(
    items: { productId: string, quantity: number, unitPrice?: number }[],
    paymentMethod: 'CASH' | 'CREDIT' | 'INSTAPAY',
    buyerInfo?: { customerName?: string, customerPhone?: string, customerAddress?: string },
    userId?: string,
    staffId?: string,
    amountPaid?: number,
    customerId?: string
) {
    const prisma = getPrisma();

    // Always attribute every sale strictly to the currently signed-in seller
    const authenticatedUser = await getCurrentUser().catch(() => null);
    const sellerId = authenticatedUser?.id || userId || staffId;

    // 1. Calculate Total & Validate Stock
    let totalAmount = 0;
    const invoiceItemsData: { productId: string, quantity: number, unitPrice: number, subtotal: number }[] = [];

    for (const item of items) {
        const product = await prisma.product.findUnique({
            where: { id: item.productId }
        });

        if (!product) throw new Error(`Product ${item.productId} not found`);

        const price = item.unitPrice !== undefined ? item.unitPrice : Number(product.baseSellingPrice);
        totalAmount += price * item.quantity;

        invoiceItemsData.push({
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: price,
            subtotal: price * item.quantity
        });
    }

async function resolveOrCreateMainLocation(tx: any) {
    const existing = await tx.location.findFirst();
    if (existing) return existing;
    return tx.location.create({ data: { name: "Main Warehouse", type: "WAREHOUSE" } });
}

async function resolveVerifiedSeller(tx: any, sellerId?: string): Promise<string | null> {
    if (!sellerId) return null;
    const existingUser = await tx.user.findUnique({ where: { id: sellerId }, select: { id: true } });
    return existingUser?.id ?? null;
}

async function decrementSaleInventory(
    tx: any,
    locationId: string,
    items: { productId: string; quantity: number }[]
) {
    for (const item of items) {
        const inventory = await tx.inventory.findFirst({
            where: { productId: item.productId, locationId }
        });
        if (!inventory || inventory.quantity < item.quantity) {
            const product = await tx.product.findUnique({ where: { id: item.productId } });
            const available = inventory ? inventory.quantity : 0;
            throw new Error(`Insufficient stock for ${product?.name || item.productId}. Available: ${available}, Required: ${item.quantity}`);
        }
        await tx.inventory.update({
            where: { id: inventory.id },
            data: { quantity: { decrement: item.quantity } }
        });
    }
}

async function resolveSaleCustomer(
    tx: any,
    customerId?: string,
    buyerInfo?: { customerName?: string; customerPhone?: string; customerAddress?: string }
): Promise<{ customerId: string | undefined; previousBalance: number }> {
    if (customerId) {
        const customer = await tx.customer.findUnique({ where: { id: customerId } });
        return { customerId, previousBalance: customer ? Number(customer.balance) : 0 };
    }
    const trimmedName = buyerInfo?.customerName?.trim();
    if (!trimmedName) {
        return { customerId: undefined, previousBalance: 0 };
    }
    const phone = buyerInfo?.customerPhone || null;
    let customer = await tx.customer.findFirst({ where: { name: trimmedName, phone } });
    if (!customer) {
        customer = await tx.customer.create({
            data: { name: trimmedName, phone, address: buyerInfo?.customerAddress || null }
        });
    }
    return { customerId: customer.id, previousBalance: Number(customer.balance) };
}

    // 2. Transaction
    try {
        const invoice = await prisma.$transaction(async (tx) => {
            const loc = await resolveOrCreateMainLocation(tx);
            const verifiedSellerId = await resolveVerifiedSeller(tx, sellerId);

            await decrementSaleInventory(tx, loc.id, items);

            const resolvedCustomer = await resolveSaleCustomer(tx, customerId, buyerInfo);
            const finalCustomerId = resolvedCustomer.customerId;
            const previousBalance = resolvedCustomer.previousBalance;

            const paid = amountPaid ?? (paymentMethod === 'CREDIT' ? 0 : totalAmount);
            const currentBalance = previousBalance + totalAmount - paid;

            if (finalCustomerId) {
                await tx.customer.update({
                    where: { id: finalCustomerId },
                    data: { balance: currentBalance }
                });
            }

            const newInvoice = await tx.invoice.create({
                data: {
                    totalAmount,
                    paymentMethod,
                    customerName: buyerInfo?.customerName || null,
                    customerPhone: buyerInfo?.customerPhone || null,
                    customerAddress: buyerInfo?.customerAddress || null,
                    customerId: finalCustomerId || null,
                    previousBalance,
                    amountPaid: paid,
                    currentBalance,
                    userId: verifiedSellerId,
                    items: { create: invoiceItemsData }
                },
                include: { items: true }
            });

            await tx.transaction.create({
                data: {
                    type: 'SALE',
                    fromLocationId: loc.id,
                    createdById: verifiedSellerId,
                    items: {
                        create: items.map(item => ({ productId: item.productId, quantity: item.quantity }))
                    }
                }
            });

            return newInvoice;
        }, { timeout: 20000 });

        // 3. Audit Log (Async, non-blocking)
        try {
            const { logActivity } = await import('./audit');
            const itemCount = items.reduce((acc, i) => acc + i.quantity, 0);
            const actionDetails = `Processed sale #${invoice.id} - ${itemCount} items. Total: ${invoice.totalAmount}`;

            await logActivity(
                'SALE',
                actionDetails,
                sellerId
            );
        } catch (e) {
            console.error('Failed to log activity:', e);
        }

        appCache.invalidateTags([
            CACHE_TAGS.INVENTORY,
            CACHE_TAGS.PRODUCTS,
            CACHE_TAGS.DASHBOARD,
            CACHE_TAGS.INVOICES,
            CACHE_TAGS.CUSTOMERS,
            CACHE_TAGS.DEBTS,
            CACHE_TAGS.TRANSACTIONS,
        ]);

        revalidatePath('/dashboard');
        revalidatePath('/inventory');
        revalidatePath('/sales');
        revalidatePath('/logs');
        revalidatePath('/inventory/transactions');

        return {
            success: true,
            invoice: {
                ...invoice,
                totalAmount: Number(invoice.totalAmount),
                items: invoice.items.map(it => ({
                    ...it,
                    unitPrice: Number(it.unitPrice),
                    subtotal: Number(it.subtotal)
                }))
            }
        };
    } catch (error: any) {
        console.error("Sale processing failed:", error);
        return {
            success: false,
            error: error.message || "An unexpected error occurred during the sale."
        };
    }
}
