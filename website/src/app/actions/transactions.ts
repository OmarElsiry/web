/* eslint-disable @typescript-eslint/no-explicit-any */
'use server';

import getPrisma from '@/lib/prisma';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';

export async function getStockMovements(
    page = 1,
    limit = 50,
    filters?: {
        type?: string;
        productId?: string;
        locationId?: string;
        startDate?: string;
        endDate?: string;
    }
) {
    const key = buildCacheKey({
        namespace: 'actions:transactions:movements',
        query: {
            page,
            limit,
            type: filters?.type,
            productId: filters?.productId,
            locationId: filters?.locationId,
            startDate: filters?.startDate,
            endDate: filters?.endDate,
        },
    });

    try {
        const { value } = await appCache.getOrSet(
            key,
            async () => {
                const prisma = getPrisma();
                const skip = (page - 1) * limit;
                const whereClause: any = {};
                if (filters?.type && filters.type !== 'ALL') whereClause.type = filters.type;
                if (filters?.locationId && filters.locationId !== 'ALL') {
                    whereClause.OR = [
                        { fromLocationId: filters.locationId },
                        { toLocationId: filters.locationId }
                    ];
                }
                if (filters?.productId && filters.productId !== 'ALL') {
                    whereClause.items = {
                        some: { productId: filters.productId }
                    };
                }
                if (filters?.startDate || filters?.endDate) {
                    whereClause.date = {};
                    if (filters.startDate) whereClause.date.gte = new Date(filters.startDate);
                    if (filters.endDate) whereClause.date.lte = new Date(new Date(filters.endDate).setHours(23, 59, 59));
                }

                const [movements, total] = await Promise.all([
                    prisma.transaction.findMany({
                        where: whereClause,
                        skip,
                        take: limit,
                        orderBy: { date: 'desc' },
                        include: {
                            fromLocation: true,
                            toLocation: true,
                            items: {
                                include: {
                                    product: { select: { name: true, sku: true } }
                                }
                            },
                            supplier: true
                        }
                    }),
                    prisma.transaction.count({ where: whereClause })
                ]);

                return {
                    success: true as const,
                    movements,
                    pagination: {
                        total,
                        pages: Math.ceil(total / limit),
                        current: page
                    }
                };
            },
            { ttlMs: 20_000, tags: [CACHE_TAGS.TRANSACTIONS] }
        );
        return value;
    } catch (error) {
        console.error('Get stock movements error:', error);
        return { success: false as const, error: 'Failed to fetch stock movements' };
    }
}
