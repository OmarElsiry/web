import { NextResponse } from 'next/server';
import getPrisma from '@/lib/prisma';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { jsonErrorResponse } from '@/lib/errors';
import { checkApiRateLimit, requireApiAuth } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const rateLimit = checkApiRateLimit(request, 'reports:inventory');
  if (!rateLimit.allowed) {
    return rateLimit.response;
  }

  const auth = await requireApiAuth();
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const cacheKey = buildCacheKey({ namespace: 'api:reports:inventory' });

    const { value, cacheStatus } = await appCache.getOrSet(
      cacheKey,
      async () => {
        const prisma = getPrisma();
        const products = await prisma.product.findMany({
          where: { archivedAt: null },
          include: {
            category: true,
            inventoryItems: {
              include: {
                location: true,
              },
            },
          },
          orderBy: {
            name: 'asc',
          },
        });

        const formattedProducts = products.map((p) => {
          const totalStock = p.inventoryItems.reduce((acc, curr) => acc + curr.quantity, 0);
          const costPrice = Number(p.costPrice);
          const baseSellingPrice = Number(p.baseSellingPrice);

          return {
            id: p.id,
            name: p.name,
            sku: p.sku,
            unit: p.unit,
            category: p.category?.name || 'Uncategorized',
            costPrice,
            baseSellingPrice,
            lowStockThreshold: p.lowStockThreshold,
            totalStock,
            totalCostValue: totalStock * costPrice,
            totalSellValue: totalStock * baseSellingPrice,
            locations: p.inventoryItems.map((inv) => ({
              locationName: inv.location.name,
              quantity: inv.quantity,
            })),
          };
        });

        const summary = formattedProducts.reduce(
          (acc, p) => {
            acc.totalUniqueItems += 1;
            acc.totalStockQuantity += p.totalStock;
            acc.totalCostValuation += p.totalCostValue;
            acc.totalRetailValuation += p.totalSellValue;
            return acc;
          },
          {
            totalUniqueItems: 0,
            totalStockQuantity: 0,
            totalCostValuation: 0,
            totalRetailValuation: 0,
          },
        );

        return {
          products: formattedProducts,
          summary,
        };
      },
      { ttlMs: 30_000, tags: [CACHE_TAGS.INVENTORY, CACHE_TAGS.PRODUCTS, CACHE_TAGS.CATEGORIES] },
    );

    return NextResponse.json(value, {
      headers: {
        ...rateLimit.headers,
        'X-Cache': cacheStatus,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return jsonErrorResponse(error);
  }
}
