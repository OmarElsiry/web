'use server';

import getPrisma from '@/lib/prisma';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';

export async function getDebts() {
    try {
        const key = buildCacheKey({ namespace: 'actions:debts' });
        const { value } = await appCache.getOrSet(
            key,
            async () => {
                const prisma = getPrisma();
                const [customers, suppliers] = await Promise.all([
                    prisma.customer.findMany({
                        where: { balance: { gt: 0 } },
                        orderBy: { balance: 'desc' }
                    }),
                    prisma.supplier.findMany({
                        where: { balance: { gt: 0 } },
                        orderBy: { balance: 'desc' }
                    })
                ]);

                return {
                    success: true as const,
                    clientDebts: customers.map(c => ({
                        id: c.id,
                        name: c.name,
                        phone: c.phone,
                        balance: Number(c.balance)
                    })),
                    sellerDebts: suppliers.map(s => ({
                        id: s.id,
                        name: s.name,
                        phone: s.phone,
                        balance: Number(s.balance)
                    }))
                };
            },
            { ttlMs: 30_000, tags: [CACHE_TAGS.DEBTS, CACHE_TAGS.CUSTOMERS] }
        );

        return value;
    } catch (error) {
        console.error('Error fetching debts:', error);
        return { success: false as const, error: 'Failed to fetch debts' };
    }
}
