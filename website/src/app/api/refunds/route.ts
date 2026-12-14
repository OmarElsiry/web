/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import getPrisma from '@/lib/prisma';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { requireInvoiceAccess } from '@/lib/invoice-settlements';
import { jsonErrorResponse } from '@/lib/errors';
import { checkApiRateLimit, requireApiAuth } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const rateLimit = checkApiRateLimit(request, 'api:refunds:list');
  if (!rateLimit.allowed) {
    return rateLimit.response;
  }

  const auth = await requireApiAuth();
  if (!auth.ok) {
    return auth.response;
  }

  try {
    await requireInvoiceAccess(auth.userId);
    const key = buildCacheKey({ namespace: 'api:refunds:list' });
    const { value, cacheStatus } = await appCache.getOrSet(
      key,
      async () => {
        const prisma = getPrisma();
        const refunds = await prisma.refund.findMany({
          take: 100,
          select: {
            id: true,
            createdAt: true,
            totalAmount: true,
            debtApplied: true,
            reason: true,
            invoiceId: true,
            user: { select: { id: true, name: true, username: true } },
            invoice: { select: { customerName: true, customerPhone: true } },
            items: {
              select: {
                id: true,
                productId: true,
                quantity: true,
                unitPrice: true,
                condition: true,
                product: { select: { id: true, name: true, sku: true } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        });

        return refunds.map((ref: any) => ({
          id: ref.id,
          invoiceId: ref.invoiceId ?? null,
          totalAmount: Number(ref.totalAmount ?? 0),
          debtApplied: ref.debtApplied == null ? null : Number(ref.debtApplied),
          reason: ref.reason ?? null,
          createdAt:
            ref.createdAt instanceof Date
              ? ref.createdAt.toISOString()
              : String(ref.createdAt ?? new Date().toISOString()),
          user: ref.user
            ? {
                id: ref.user.id,
                name: ref.user.name ?? null,
                username: ref.user.username ?? 'staff',
              }
            : { id: '', name: null, username: 'staff' },
          invoice: ref.invoice
            ? {
                customerName: ref.invoice.customerName ?? null,
                customerPhone: ref.invoice.customerPhone ?? null,
              }
            : null,
          items: (ref.items || []).map((item: any) => {
            const unitPrice = Number(item.unitPrice ?? 0);
            const quantity = Number(item.quantity ?? 0);
            return {
              id: item.id,
              productId: item.productId,
              quantity,
              unitPrice,
              subtotal: unitPrice * quantity,
              condition: item.condition || 'NEW',
              product: item.product
                ? {
                    id: item.product.id,
                    name: item.product.name ?? '',
                    sku: item.product.sku ?? '',
                  }
                : { id: item.productId ?? '', name: '—', sku: '' },
            };
          }),
        }));
      },
      { ttlMs: 0, tags: [CACHE_TAGS.REFUNDS, CACHE_TAGS.INVOICES] },
    );

    return NextResponse.json(
      { refunds: value },
      {
        status: 200,
        headers: {
          ...rateLimit.headers,
          'Cache-Control': 'private, no-store, max-age=0',
          'X-Cache': cacheStatus,
        },
      },
    );
  } catch (error) {
    return jsonErrorResponse(error);
  }
}
