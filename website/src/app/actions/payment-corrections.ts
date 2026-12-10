'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { appCache, CACHE_TAGS } from '@/lib/cache';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { createAdminClient } from '@/lib/supabase/server';
import { getCurrentUser } from './permissions';

const version = z.string().regex(/^[a-f0-9]{32}$/);
const inputSchema = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('cancel'), version }).strict(),
  z.object({ operation: z.literal('edit'), version, amount: z.number().min(0.01).max(1e12),
    method: z.enum(['CASH', 'INSTAPAY', 'TRANSFER', 'OTHER']), date: z.string().nullable().optional(),
    notes: z.string().max(300).optional() }).strict(),
]);

type PaymentResult = { error: string } | { id: string; balance: number } | {
  id: string; version: string; amount: number; method: string; date: string | null;
  notes: string; partyName: string; balance: number;
};

export async function managePaymentCorrection(kind: 'customer' | 'supplier', id: string, input?: unknown): Promise<PaymentResult> {
  if (!['customer', 'supplier'].includes(kind) || typeof id !== 'string' || !id || id.length > 150) {
    return { error: 'invalid_payment' };
  }
  const parsed = input === undefined ? null : inputSchema.safeParse(input);
  if (parsed && !parsed.success) return { error: 'invalid_payment' };
  try {
    const actor = await getCurrentUser();
    if (!actor) return { error: 'forbidden' };
    const payload = parsed?.data ?? null;
    let result: PaymentResult;
    if (getDatabaseTransportMode() === 'supabase-https') {
      const admin = await createAdminClient();
      const { data, error } = await admin.rpc('manage_payment_correction', {
        p_actor: actor.id, p_kind: kind, p_id: id, p_payload: payload,
      });
      if (error) throw error;
      result = data;
    } else {
      const serialized = payload === null ? null : JSON.stringify(payload);
      const [row] = await getPrisma().$queryRaw<{ result: PaymentResult }[]>`
        SELECT public.manage_payment_correction(${actor.id}::text, ${kind}::text, ${id}::text, ${serialized}::jsonb) AS result`;
      result = row.result;
    }
    if ('id' in result && !('version' in result)) {
      appCache.invalidateTags([CACHE_TAGS.AUDIT, CACHE_TAGS.CUSTOMERS, CACHE_TAGS.DEBTS, CACHE_TAGS.SUPPLIERS, CACHE_TAGS.INVOICES, CACHE_TAGS.DASHBOARD]);
      revalidatePath('/[locale]', 'layout');
    }
    return result;
  } catch (error) {
    console.error('Payment correction failed', error);
    return { error: 'save_failed' };
  }
}
