'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { createAdminClient } from '@/lib/supabase/server';
import { saleInvoiceCorrectionSchema, type SaleInvoiceSnapshot } from '@/lib/sale-invoice-correction';
import { appCache, CACHE_TAGS } from '@/lib/cache';
import { getDefaultPermissions } from '@/lib/permissions';
import { saleDraftSchema, supplierDraftSchema, type OrderKind, type OrderDraft } from '@/lib/order-draft';
import { runOrderRpc } from '@/lib/order-rpc';
import { getCurrentUser } from './permissions';

async function getDraftActor(kind: OrderKind) {
  const session = await getCurrentUser();
  if (!session) return null;
  const actor = await getPrisma().user.findUnique({
    where: { id: session.id },
    select: { id: true, role: true, permissions: true },
  });
  const permission = kind === 'sale' ? 'invoices' : 'movements';
  if (!actor || actor.role === 'READ_ONLY') return null;
  const permissions = actor.permissions?.length ? actor.permissions : getDefaultPermissions(actor.role);
  return actor.role === 'ROOT' || permissions.includes(permission) ? actor.id : null;
}

export async function listOrderDrafts(kind: OrderKind, supplierId?: string) {
  const actor = await getDraftActor(kind);
  if (!actor) return [];
  const prefix = `order-draft:${kind}:`;
  const rows = await getPrisma().auditLog.findMany({
    where: { action: 'ORDER_EDIT_DRAFT', id: { startsWith: prefix } },
    select: { id: true, reason: true },
    orderBy: { timestamp: 'desc' },
  });
  return rows.flatMap((row) => {
    if (!row.reason) return [];
    const original: OrderDraft & { supplierId?: string } = JSON.parse(row.reason);
    if (supplierId && supplierId !== original.supplierId) return [];
    return [{
      id: row.id.slice(prefix.length),
      date: original.supplyDate ?? original.date,
      name: original.name,
      totalAmount: original.totalAmount,
    }];
  });
}

export async function manageOrderDraft(
  kind: OrderKind,
  id: string,
  operation: 'begin' | 'read' | 'save' | 'discard',
  input?: unknown,
): Promise<{ error: string } | { original: OrderDraft } | { id: string }> {
  if (!['sale', 'supplier'].includes(kind) || typeof id !== 'string' || !id || id.length > 150) {
    return { error: 'invalid_order' };
  }
  try {
    const actor = await getDraftActor(kind);
    if (!actor) return { error: 'forbidden' };
    const schema = kind === 'sale' ? saleDraftSchema : supplierDraftSchema;
    const payload = operation === 'save' ? schema.safeParse(input) : null;
    if (payload && !payload.success) return { error: 'invalid_order' };
    const result = await runOrderRpc<{ original: OrderDraft } | { id: string }>({
      p_actor: actor, p_kind: kind, p_id: id, p_operation: operation, p_payload: payload?.data ?? null,
    });
    if (!('error' in result) && operation !== 'read') {
      appCache.invalidateTags([
        CACHE_TAGS.PRODUCTS, CACHE_TAGS.INVENTORY, CACHE_TAGS.INVOICES, CACHE_TAGS.CUSTOMERS,
        CACHE_TAGS.TRANSACTIONS, CACHE_TAGS.DASHBOARD, CACHE_TAGS.DEBTS, CACHE_TAGS.AUDIT, CACHE_TAGS.LOCATIONS,
      ]);
      revalidatePath('/[locale]', 'layout');
    }
    return result;
  } catch (error) {
    console.error('Order draft operation failed', error);
    return { error: 'save_failed' };
  }
}

export async function getOrderEditorOptions(kind: OrderKind) {
  if (!(await getDraftActor(kind))) throw new Error('Forbidden');
  const prisma = getPrisma();
  const [products, locations] = await Promise.all([
    prisma.product.findMany({
      select: { id: true, name: true, sku: true, baseSellingPrice: true },
      orderBy: { name: 'asc' },
    }),
    kind === 'supplier'
      ? prisma.location.findMany({ select: { id: true, name: true, type: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }] })
      : [],
  ]);
  return { products: products.map((product) => ({ ...product, baseSellingPrice: Number(product.baseSellingPrice) })), locations };
}

export async function correctSaleInvoice(invoiceId: string, input?: unknown): Promise<
  { error: string } | { invoice: SaleInvoiceSnapshot } | { id: string }
> {
  if (typeof invoiceId !== 'string' || !invoiceId || invoiceId.length > 150) return { error: 'invalid_order' };

  try {
    const actor = await getDraftActor('sale');
    if (!actor) return { error: 'forbidden' };
    const parsed = input === undefined ? null : saleInvoiceCorrectionSchema.safeParse(input);
    if (parsed && !parsed.success) return { error: 'invalid_order' };

    type Result = { error: string } | SaleInvoiceSnapshot | { id: string };
    let result: Result;
    if (getDatabaseTransportMode() === 'supabase-https') {
      const client = await createAdminClient();
      const { data, error } = await client.rpc('correct_sale_invoice', {
        p_actor: actor, p_invoice_id: invoiceId, p_payload: parsed?.data ?? null,
      });
      if (error) throw new Error(error.message);
      result = data;
    } else {
      const payload = parsed ? JSON.stringify(parsed.data) : null;
      const [row] = await getPrisma().$queryRaw<{ result: Result }[]>`
        SELECT public.correct_sale_invoice(${actor}::text, ${invoiceId}::text, ${payload}::jsonb) AS result`;
      result = row.result;
    }

    if ('error' in result) return result;
    if ('version' in result) return { invoice: result };

    appCache.invalidateTags([CACHE_TAGS.INVOICES, CACHE_TAGS.CUSTOMERS, CACHE_TAGS.AUDIT, CACHE_TAGS.DASHBOARD, CACHE_TAGS.DEBTS]);
    revalidatePath('/[locale]', 'layout');
    return result;
  } catch (error) {
    console.error('Sale invoice correction failed', error);
    return { error: 'save_failed' };
  }
}

export async function cancelSaleInvoice(
  invoiceId: string,
  confirmation?: { version: string; paymentAcknowledged: boolean },
): Promise<{ error: string } | { version: string; totalAmount: number; amountPaid: number } | { id: string }> {
  if (typeof invoiceId !== 'string' || !invoiceId || invoiceId.length > 150) return { error: 'invalid_order' };
  if (confirmation !== undefined && (
    !confirmation || typeof confirmation.version !== 'string' || !/^[a-f0-9]{32}$/.test(confirmation.version)
    || typeof confirmation.paymentAcknowledged !== 'boolean'
  )) return { error: 'invalid_order' };

  try {
    const actor = await getDraftActor('sale');
    if (!actor) return { error: 'forbidden' };

    type Result = { error: string } | { version: string; totalAmount: number; amountPaid: number } | { id: string };
    const version = confirmation?.version ?? null;
    const acknowledged = confirmation?.paymentAcknowledged ?? false;
    let result: Result;
    if (getDatabaseTransportMode() === 'supabase-https') {
      const client = await createAdminClient();
      const { data, error } = await client.rpc('cancel_sale_invoice', {
        p_actor: actor, p_id: invoiceId, p_version: version, p_payment_acknowledged: acknowledged,
      });
      if (error) throw new Error(error.message);
      result = data;
    } else {
      const [row] = await getPrisma().$queryRaw<{ result: Result }[]>`
        SELECT public.cancel_sale_invoice(${actor}::text, ${invoiceId}::text, ${version}::text, ${acknowledged}::boolean) AS result`;
      result = row.result;
    }

    if ('id' in result) {
      appCache.invalidateTags([
        CACHE_TAGS.INVOICES, CACHE_TAGS.CUSTOMERS, CACHE_TAGS.INVENTORY, CACHE_TAGS.PRODUCTS,
        CACHE_TAGS.TRANSACTIONS, CACHE_TAGS.DASHBOARD, CACHE_TAGS.DEBTS, CACHE_TAGS.AUDIT,
      ]);
      revalidatePath('/[locale]', 'layout');
    }
    return result;
  } catch (error) {
    console.error('Sale invoice cancellation failed', error);
    return { error: 'save_failed' };
  }
}

export type SupplierCancellationQuote = {
  version: string; totalAmount: number; amountPaid: number; balanceBefore: number; balanceAfter: number;
  warehouse: string | null; blocker: string | null;
  stock: { id: string; name: string; sku: string; quantity: number; before: number; after: number }[];
};

export async function cancelSupplierReceipt(
  receiptId: string,
  confirmation?: { version: string; paymentAcknowledged: boolean },
): Promise<{ error: string } | SupplierCancellationQuote | { id: string }> {
  if (typeof receiptId !== 'string' || !receiptId || receiptId.length > 150) return { error: 'invalid_order' };
  if (confirmation !== undefined && (
    !confirmation || typeof confirmation.version !== 'string' || !/^[a-f0-9]{32}$/.test(confirmation.version)
    || typeof confirmation.paymentAcknowledged !== 'boolean'
  )) return { error: 'invalid_order' };

  try {
    const actor = await getDraftActor('supplier');
    if (!actor) return { error: 'forbidden' };

    type Result = { error: string } | SupplierCancellationQuote | { id: string };
    const version = confirmation?.version ?? null;
    const acknowledged = confirmation?.paymentAcknowledged ?? false;
    let result: Result;
    if (getDatabaseTransportMode() === 'supabase-https') {
      const client = await createAdminClient();
      const { data, error } = await client.rpc('cancel_supplier_receipt', {
        p_actor: actor, p_id: receiptId, p_version: version, p_payment_acknowledged: acknowledged,
      });
      if (error) throw new Error(error.message);
      result = data;
    } else {
      const [row] = await getPrisma().$queryRaw<{ result: Result }[]>`
        SELECT public.cancel_supplier_receipt(${actor}::text, ${receiptId}::text, ${version}::text, ${acknowledged}::boolean) AS result`;
      result = row.result;
    }

    if ('id' in result) {
      appCache.invalidateTags([
        CACHE_TAGS.INVOICES, CACHE_TAGS.CUSTOMERS, CACHE_TAGS.INVENTORY, CACHE_TAGS.PRODUCTS,
        CACHE_TAGS.TRANSACTIONS, CACHE_TAGS.DASHBOARD, CACHE_TAGS.DEBTS, CACHE_TAGS.AUDIT,
      ]);
      revalidatePath('/[locale]', 'layout');
    }
    return result;
  } catch (error) {
    console.error('Supplier receipt cancellation failed', error);
    return { error: 'save_failed' };
  }
}

export type SupplierReturnQuote = {
  version: string; warehouse: string; balance: number; creditLimit: number;
  lines: { id: string; name: string; sku: string; received: number; stock: number; available: number }[];
};

const returnInput = z.object({
  requestId: z.string().uuid(), version: z.string().regex(/^[a-f0-9]{32}$/),
  amount: z.number().min(.01).max(1e12), recoverOutside: z.boolean(),
  items: z.array(z.object({ productId: z.string().min(1).max(150), quantity: z.number().int().min(1).max(2147483647) })).min(1).max(50),
}).strict();

export async function manageSupplierReturn(receiptId: string, input?: unknown): Promise<
  { error: string } | { id: string } | SupplierReturnQuote
> {
  if (typeof receiptId !== 'string' || !receiptId || receiptId.length > 150) return { error: 'invalid_order' };
  const parsed = input === undefined ? null : returnInput.safeParse(input);
  if (parsed && !parsed.success) return { error: 'invalid_supplier_return' };
  try {
    const actor = await getDraftActor('supplier');
    if (!actor) return { error: 'forbidden' };
    const payload = parsed?.data ?? null;
    type Result = { error: string } | { id: string } | SupplierReturnQuote;
    let result: Result;
    if (getDatabaseTransportMode() === 'supabase-https') {
      const client = await createAdminClient();
      const { data, error } = await client.rpc('manage_supplier_return', { p_actor: actor, p_receipt: receiptId, p_payload: payload });
      if (error) throw error;
      result = data;
    } else {
      const json = payload === null ? null : JSON.stringify(payload);
      const [row] = await getPrisma().$queryRaw<{ result: Result }[]>`
        SELECT public.manage_supplier_return(${actor}::text,${receiptId}::text,${json}::jsonb) AS result`;
      result = row.result;
    }
    if ('id' in result) {
      appCache.invalidateTags([CACHE_TAGS.INVENTORY, CACHE_TAGS.PRODUCTS, CACHE_TAGS.TRANSACTIONS,
        CACHE_TAGS.AUDIT, CACHE_TAGS.DEBTS, CACHE_TAGS.DASHBOARD]);
      revalidatePath('/[locale]', 'layout');
    }
    return result;
  } catch (error) {
    console.error('Supplier return failed', error);
    return { error: 'save_failed' };
  }
}
