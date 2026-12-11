'use server';

import getPrisma from '@/lib/prisma';
import { findDefaultWarehouse } from '@/lib/default-warehouse';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from './permissions';
import { runOrderRpc } from '@/lib/order-rpc';

export async function getProducts() {
    const key = buildCacheKey({ namespace: 'actions:sales:products' });
    const { value } = await appCache.getOrSet(
        key,
        async () => {
            const prisma = getPrisma();
            const [location, products] = await Promise.all([
                findDefaultWarehouse(prisma),
                prisma.product.findMany({
                    where: { archivedAt: null },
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
    _userId?: string,
    _staffId?: string,
    amountPaid?: number,
    customerId?: string
) {
    try {
        const actor = await getCurrentUser();
        if (!actor) return { success: false, error: 'Sign in to complete an order.' };

        const result = await runOrderRpc<{
            id: string;
            totalAmount: number;
            previousBalance: number;
            amountPaid: number;
            currentBalance: number;
            items: { productId: string; quantity: number; unitPrice: number; subtotal: number }[];
        }>({
            p_actor: actor.id,
            p_payload: {
                items, customerId, amountPaid, method: paymentMethod,
                name: buyerInfo?.customerName, phone: buyerInfo?.customerPhone, address: buyerInfo?.customerAddress,
            },
        });

        if ('error' in result) {
            const errors: Record<string, string> = {
                forbidden: 'You do not have permission to record sales.',
                insufficient_stock: 'Insufficient stock for this order. Refresh the available quantities and try again.',
                invalid_order: 'Check the products, quantities, prices and payment.',
                walk_in_requires_full_payment: 'A sale without a customer must be paid in full. Select a customer to sell on credit.',
                contact_missing: 'The selected customer no longer exists.',
                contact_exists: 'A customer with this name and phone already exists.',
            };
            return { success: false, error: errors[result.error] ?? 'Unable to complete the sale.' };
        }

        appCache.invalidateTags([
            CACHE_TAGS.INVENTORY,
            CACHE_TAGS.PRODUCTS,
            CACHE_TAGS.DASHBOARD,
            CACHE_TAGS.INVOICES,
            CACHE_TAGS.CUSTOMERS,
            CACHE_TAGS.DEBTS,
            CACHE_TAGS.TRANSACTIONS,
            CACHE_TAGS.AUDIT,
        ]);
        revalidatePath('/[locale]', 'layout');
        return { success: true, invoice: result };
    } catch (error) {
        console.error('Sale processing failed', error);
        return { success: false, error: 'Unable to complete the sale.' };
    }
}
