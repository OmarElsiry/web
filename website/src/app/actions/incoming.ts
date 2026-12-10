'use server';

import getPrisma from '@/lib/prisma';
import { ensureDefaultWarehouse, findDefaultWarehouse } from '@/lib/default-warehouse';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { revalidatePath } from 'next/cache';

export async function getIncomingTransactions() {
    const key = buildCacheKey({ namespace: 'actions:incoming:list' });
    const { value } = await appCache.getOrSet(
        key,
        async () => {
            const prisma = getPrisma();

            const transactions = await prisma.transaction.findMany({
                where: { type: 'IN' },
                orderBy: { date: 'desc' },
                include: {
                    supplier: true,
                    items: {
                        include: {
                            product: true
                        }
                    }
                }
            });

            return transactions.flatMap(tx =>
                tx.items.map(item => ({
                    id: item.id,
                    transactionId: tx.id,
                    productName: item.product.name,
                    quantity: item.quantity,
                    supplier: tx.supplier?.name || tx.notes || 'External Supplier',
                    costPrice: Number(item.product.costPrice) * item.quantity,
                    status: 'received' as const,
                    date: tx.date
                }))
            );
        },
        { ttlMs: 25_000, tags: [CACHE_TAGS.TRANSACTIONS, CACHE_TAGS.INVENTORY] }
    );
    return value;
}

export async function getIncomingWarehouse() {
    const key = buildCacheKey({ namespace: 'actions:incoming:warehouse' });
    const { value } = await appCache.getOrSet(
        key,
        () => findDefaultWarehouse(getPrisma()),
        { ttlMs: 60_000, tags: [CACHE_TAGS.LOCATIONS] }
    );
    return value;
}

export async function createIncomingStock(data: {
    productId: string;
    quantity: number;
    notes?: string;
}) {
    const prisma = getPrisma();

    const result = await prisma.$transaction(async (tx) => {
        const { id: locationId } = await ensureDefaultWarehouse(tx);
        // 1. Create Transaction (type: IN)
        const transaction = await tx.transaction.create({
            data: {
                type: 'IN',
                notes: data.notes || `Stock in from Purchase Order`,
                toLocationId: locationId,
                items: {
                    create: {
                        productId: data.productId,
                        quantity: data.quantity
                    }
                }
            }
        });

        // 2. Update Inventory (Increment)
        const inventory = await tx.inventory.upsert({
            where: {
                productId_locationId: {
                    productId: data.productId,
                    locationId
                }
            },
            update: {
                quantity: { increment: data.quantity }
            },
            create: {
                productId: data.productId,
                locationId,
                quantity: data.quantity
            }
        });

        return { transaction, inventory };
    });

    appCache.invalidateTags([
        CACHE_TAGS.INVENTORY,
        CACHE_TAGS.LOCATIONS,
        CACHE_TAGS.PRODUCTS,
        CACHE_TAGS.DASHBOARD,
        CACHE_TAGS.TRANSACTIONS,
    ]);
    revalidatePath('/inventory');
    revalidatePath('/incoming');
    revalidatePath('/dashboard');
    return result;
}
