'use server';

import { writeAs } from '@/lib/write-actor';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { findDefaultWarehouse } from '@/lib/default-warehouse';
import { createAdminClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentUser } from './permissions';

const stockTags = [CACHE_TAGS.INVENTORY, CACHE_TAGS.PRODUCTS, CACHE_TAGS.DASHBOARD, CACHE_TAGS.TRANSACTIONS, CACHE_TAGS.LOCATIONS];
const idSchema = z.string().trim().min(1).max(200);
const stockAdjustmentSchema = z.object({
    productId: idSchema,
    inventoryId: idSchema.nullable(),
    revision: z.number().int().nonnegative().max(2147483647).nullable(),
    currentStock: z.number().int().min(-2147483648).max(2147483647),
    actualStock: z.number().int().nonnegative().max(2147483647),
    reason: z.string().trim().max(500).optional(),
});
const stocktakeRequestSchema = z.object({
    requestId: z.string().uuid(),
    warehouseId: idSchema.nullable(),
    adjustments: z.array(stockAdjustmentSchema).min(1).max(5000),
});

export type StockAdjustment = z.infer<typeof stockAdjustmentSchema>;
type StocktakeRequest = z.infer<typeof stocktakeRequestSchema>;
type StocktakeResult = { id: string } | { error: string };

export async function getStocktakeItems() {
    const key = buildCacheKey({ namespace: 'actions:stocktake:items' });
    const { value } = await appCache.getOrSet(
        key,
        async () => {
            const prisma = getPrisma();
            const warehouse = await findDefaultWarehouse(prisma);
            const products = await prisma.product.findMany({
                where: { archivedAt: null },
                select: {
                    id: true,
                    name: true,
                    sku: true,
                    category: { select: { name: true } },
                    baseSellingPrice: true,
                    inventoryItems: { include: { location: true } },
                },
                orderBy: { name: 'asc' }
            });

            return products.map(p => {
                const item = p.inventoryItems.find(row => row.locationId === warehouse?.id);
                return {
                    id: p.id,
                    name: p.name,
                    sku: p.sku,
                    category: p.category?.name || 'Uncategorized',
                    price: Number(p.baseSellingPrice),
                    stock: item?.quantity ?? 0,
                    warehouseId: warehouse?.id ?? null,
                    inventoryId: item?.id ?? null,
                    revision: item?.revision ?? null,
                    locations: p.inventoryItems.map(row => ({
                        id: row.locationId,
                        name: row.location.name,
                        quantity: row.quantity,
                    })),
                };
            });
        },
        { ttlMs: 20_000, tags: [CACHE_TAGS.INVENTORY, CACHE_TAGS.PRODUCTS, CACHE_TAGS.LOCATIONS] }
    );
    return value;
}

export async function reconcileStock(input: StocktakeRequest): Promise<{ success: true } | { success: false; error: string }> {
    const actor = await getCurrentUser();
    if (!actor) return { success: false, error: 'forbidden' };
    const parsed = stocktakeRequestSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: 'invalid_stocktake' };
    const { requestId, warehouseId, adjustments } = parsed.data;

    try {
        let result: StocktakeResult;
        if (getDatabaseTransportMode() === 'supabase-https') {
            const client = await createAdminClient();
            const { data, error } = await client.rpc('reconcile_stocktake', {
                p_actor: actor.id, p_request: requestId, p_warehouse: warehouseId, p_adjustments: adjustments,
            });
            if (error) throw error;
            result = data;
        } else {
            const payload = JSON.stringify(adjustments);
            const [row] = await writeAs(actor.id, tx => tx.$queryRaw<{ result: StocktakeResult }[]>`
                SELECT public.reconcile_stocktake(${actor.id}::text, ${requestId}::uuid, ${warehouseId}::text, ${payload}::jsonb) AS result
            `);
            result = row.result;
        }

        if ('error' in result) {
            if (result.error === 'stale_stocktake') appCache.invalidateTags(stockTags);
            return { success: false, error: result.error };
        }

        appCache.invalidateTags(stockTags);
        revalidatePath('/[locale]', 'layout');
        return { success: true };
    } catch (error) {
        console.error('Stocktake reconciliation failed', error);
        return { success: false, error: 'stocktake_failed' };
    }
}
