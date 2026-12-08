/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import getPrisma from '@/lib/prisma';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { jsonErrorResponse, ValidationError } from '@/lib/errors';
import { checkApiRateLimit, requireApiAuth } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const rateLimit = checkApiRateLimit(request, 'reports:debts');
  if (!rateLimit.allowed) {
    return rateLimit.response;
  }

  const auth = await requireApiAuth();
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const { searchParams } = new URL(request.url);
    const governorate = searchParams.get('governorate')?.trim() || undefined;
    const customerId = searchParams.get('customerId')?.trim() || undefined;

    if (governorate && governorate.length > 80) {
      throw new ValidationError('Invalid governorate filter.');
    }
    if (customerId && customerId.length > 80) {
      throw new ValidationError('Invalid customerId filter.');
    }

    const cacheKey = buildCacheKey({
      namespace: 'api:reports:debts',
      query: { governorate, customerId },
    });

    const { value, cacheStatus } = await appCache.getOrSet(
      cacheKey,
      async () => {
        const prisma = getPrisma();
        const where: any = {
          balance: { gt: 0 },
        };

        if (governorate) {
          where.governorate = governorate;
        }

        if (customerId) {
          where.id = customerId;
        }

        const [customers, uniqueGovernorates] = await Promise.all([
          prisma.customer.findMany({
            where,
            orderBy: [{ governorate: 'asc' }, { name: 'asc' }],
          }),
          prisma.customer.findMany({
            select: { governorate: true },
            distinct: ['governorate'],
            where: {
              governorate: { not: null },
            },
          }),
        ]);

        const governoratesList = uniqueGovernorates
          .map((c: { governorate: string | null }) => c.governorate)
          .filter(Boolean);

        return {
          customers,
          governorates: governoratesList,
        };
      },
      { ttlMs: 30_000, tags: [CACHE_TAGS.DEBTS, CACHE_TAGS.CUSTOMERS] },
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
