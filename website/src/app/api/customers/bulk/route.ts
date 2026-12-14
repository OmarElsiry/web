import { NextResponse } from 'next/server';
import { appCache, CACHE_TAGS } from '@/lib/cache';
import { jsonErrorResponse, ValidationError } from '@/lib/errors';
import { authorizedWrite } from '@/lib/write-actor';
import {
  bulkCustomerImportSchema,
  checkApiRateLimit,
  requireApiAuth,
} from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const rate = checkApiRateLimit(request, 'api-customers-bulk');
  if (!rate.allowed) return rate.response;

  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = bulkCustomerImportSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonErrorResponse(
        new ValidationError(
          'Invalid customer bulk import payload.',
          parsed.error.issues.map((i) => ({
            field: i.path.join('.') || undefined,
            issue: i.message,
          })),
        ),
      );
    }

    const validData = parsed.data.map((item) => ({
      name: item.name,
      phone: item.phone || null,
      address: item.address || null,
      governorate: item.governorate || null,
      balance: item.balance,
    }));

    const result = await authorizedWrite('customers', tx => tx.customer.createMany({
      data: validData,
      skipDuplicates: true,
    }));

    appCache.invalidateTags([CACHE_TAGS.CUSTOMERS, CACHE_TAGS.DEBTS, CACHE_TAGS.DASHBOARD]);

    return NextResponse.json(
      {
        message: `Successfully imported ${result.count} customers.`,
        createdCount: result.count,
      },
      { headers: rate.headers },
    );
  } catch (error) {
    return jsonErrorResponse(error);
  }
}
