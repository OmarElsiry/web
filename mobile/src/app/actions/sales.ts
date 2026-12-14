'use server';

import type { SaleRequest } from '@/lib/sale-checkout';
import getPrisma from '@/lib/prisma';
import { findDefaultWarehouse } from '@/lib/default-warehouse';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from './permissions';
import { runOrderRpc } from '@/lib/order-rpc';

export async function getProducts() {
    // Availability is shared by sales and receipts on both surfaces.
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
        lowStockThreshold: p.lowStockThreshold,
        category: p.category,
        stock: stockMap.get(p.id) || 0
    }));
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

export async function processSale(request: SaleRequest) {
    try {
        const actor = await getCurrentUser();
        if (!actor || actor.id !== request.sellerId) return { success: false as const, error: 'sign_in' };

        const { requestId, items, method, amountPaid, customerId, buyer, balanceCorrection, balanceReason } = request;
        if (!requestId || (balanceCorrection && (!balanceReason?.trim() || balanceReason.length > 300))) {
            return { success: false as const, error: 'invalid_order' };
        }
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
                items, customerId, amountPaid, balanceCorrection, balanceReason, requestId, method, origin: 'mobile',
                name: buyer?.customerName, phone: buyer?.customerPhone, address: buyer?.customerAddress,
            },
        });

        if ('error' in result) return { success: false as const, error: result.error };
        if (!result.id) return { success: false as const, error: 'uncertain' };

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
        return { success: true as const, invoice: result };
    } catch (error) {
        console.error('Sale processing failed', error);
        return { success: false as const, error: 'uncertain' };
    }
}
