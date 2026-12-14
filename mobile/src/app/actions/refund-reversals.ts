'use server';

import { revalidatePath } from 'next/cache';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { createAdminClient } from '@/lib/supabase/server';
import { appCache, CACHE_TAGS } from '@/lib/cache';
import { calculateRefundableQuantities } from '@/lib/invoice-refunds';
import { hasBusinessPermission } from '@/lib/permissions';
import { getCurrentUser } from './permissions';

async function reviewer() {
  const actor = await getCurrentUser();
  if (!actor) return null;
  const profile = await getPrisma().user.findUnique({
    where: { id: actor.id }, select: { role: true, permissions: true },
  });
  if (!profile || !['ROOT', 'ADMIN'].includes(profile.role) || !hasBusinessPermission(profile, 'invoices')) return null;
  return actor.id;
}

type ArchivedRefund = {
  id: string;
  invoiceId: string | null;
  restoredDebt: number;
  payout: number;
  reason: string;
  products: Record<string, { name: string; sku: string }>;
  receipt: { reason: string | null; createdAt: string; totalAmount: number };
  items: { id: string; productId: string; quantity: number; unitPrice: number; condition: string }[];
};

export async function getRefundReversals() {
  if (!await reviewer()) return null;
  const rows = await getPrisma().auditLog.findMany({
    where: { action: 'ORDER_REFUND_REVERSED' },
    orderBy: { timestamp: 'desc' }, take: 100,
    select: { timestamp: true, reason: true, user: { select: { username: true } } },
  });
  return rows.map(row => ({
    ...JSON.parse(row.reason!) as ArchivedRefund,
    actor: row.user.username,
    reversedAt: row.timestamp,
  }));
}

export async function reverseRefund(id: string, review: {
  total: number; debtApplied: number; reason: string; payoutReviewed: boolean;
}) {
  const actor = await reviewer();
  if (!actor) return { error: 'forbidden' };
  if (!id || typeof id !== 'string' || id.length > 150 || !review || review.payoutReviewed !== true ||
    typeof review.reason !== 'string' || !review.reason.trim() || review.reason.length > 300 ||
    !Number.isFinite(review.total) || !Number.isFinite(review.debtApplied)) return { error: 'review_required' };

  const payload = {
    total: review.total, debtApplied: review.debtApplied, reason: review.reason.trim(),
    payoutReviewed: true, origin: 'mobile',
  };
  type Result = { error?: string; id?: string };
  let result: Result;
  if (getDatabaseTransportMode() === 'supabase-https') {
    const client = await createAdminClient();
    const { data, error } = await client.rpc('reverse_order_refund', {
      p_actor: actor, p_refund_id: id, p_payload: payload,
    });
    if (error) throw new Error('Unable to confirm refund reversal');
    result = data;
  } else {
    const [row] = await getPrisma().$queryRaw<{ result: Result }[]>`
      SELECT public.reverse_order_refund(${actor}::text,${id}::text,${JSON.stringify(payload)}::jsonb) AS result`;
    result = row.result;
  }
  if (result.error) return { error: result.error };
  if (result.id !== id) throw new Error('Unable to confirm refund reversal');
  appCache.invalidateTags([
    CACHE_TAGS.CUSTOMERS, CACHE_TAGS.DEBTS, CACHE_TAGS.REFUNDS, CACHE_TAGS.INVENTORY,
    CACHE_TAGS.PRODUCTS, CACHE_TAGS.INVOICES, CACHE_TAGS.DASHBOARD, CACHE_TAGS.TRANSACTIONS, CACHE_TAGS.AUDIT,
  ]);
  revalidatePath('/[locale]', 'layout');
  return { error: null };
}

// Load the original invoice even when it has fallen outside the recent 50.
// The regular refund quote and submission still recheck every line under lock.
export async function getReplacementInvoice(id: string) {
  if (!await reviewer() || typeof id !== 'string' || id.length > 150) return null;
  const invoice = await getPrisma().invoice.findUnique({
    where: { id },
    select: {
      id: true, customerName: true, totalAmount: true,
      items: { select: {
        id: true, productId: true, product: { select: { name: true, sku: true } },
        quantity: true, unitPrice: true, subtotal: true,
      } },
      refunds: { select: {
        totalAmount: true, items: { select: { invoiceItemId: true, productId: true, quantity: true } },
      } },
    },
  });
  if (!invoice) return null;
  const available = calculateRefundableQuantities(invoice.items, invoice.refunds.flatMap(r => r.items));
  return {
    id, customerName: invoice.customerName, totalAmount: Number(invoice.totalAmount),
    refundedAmount: invoice.refunds.reduce((sum, r) => sum + Number(r.totalAmount), 0),
    items: invoice.items.map(item => ({
      ...item, quantity: Number(item.quantity), subtotal: Number(item.subtotal), unitPrice: Number(item.unitPrice),
      refundableQuantity: available.get(item.id) ?? 0,
    })),
  };
}
