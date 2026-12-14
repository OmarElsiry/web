'use server';

import { writeAs } from '@/lib/write-actor';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { createAdminClient } from '@/lib/supabase/server';
import { getCurrentUser } from './permissions';
import { findDefaultWarehouse } from '@/lib/default-warehouse';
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
                    supplier: tx.supplier?.name || tx.notes || '—',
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
    requestId: string;
    productId: string;
    quantity: number;
    notes?: string;
}) {
    if (!data.productId?.trim() || !data.requestId || !Number.isInteger(data.quantity)
        || data.quantity < 1 || data.quantity > 2147483647 || (data.notes?.length ?? 0) > 500) {
        throw new Error('invalid_incoming');
    }
    const actor = await getCurrentUser();
    if (!actor) throw new Error('forbidden');
    const notes = data.notes?.trim() || null;
    type Receipt = { id: string } | { error: string };
    let result: Receipt;
    if (getDatabaseTransportMode() === 'supabase-https') {
        const admin = await createAdminClient();
        const { data: receipt, error } = await admin.rpc('receive_direct_stock', {
            p_actor: actor.id, p_request: data.requestId, p_product: data.productId,
            p_quantity: data.quantity, p_notes: notes,
        });
        if (error) throw error;
        result = receipt;
    } else {
        const [row] = await writeAs(actor.id, tx => tx.$queryRaw<{ result: Receipt }[]>`
            SELECT public.receive_direct_stock(${actor.id}::text, ${data.requestId}::uuid,
                ${data.productId}::text, ${data.quantity}::integer, ${notes}::text) AS result`);
        result = row.result;
    }
    if ('error' in result) throw new Error(result.error);
    appCache.invalidateTags([
        CACHE_TAGS.AUDIT,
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
