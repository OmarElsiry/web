'use server';

import { findDefaultWarehouse } from '@/lib/default-warehouse';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { appCache, CACHE_TAGS } from '@/lib/cache';
import { normalizePaymentMethod, roundCurrency } from '@/lib/customer-payments';
import { getDefaultPermissions } from '@/lib/permissions';
import { getWriteActor, writeAs } from '@/lib/write-actor';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { supplierReceiptCorrectionSchema, type SupplierReceiptSnapshot } from '@/lib/supplier-receipt-correction';
import { supplierReceiptStockSchema, type SupplierReceiptStock } from '@/lib/supplier-receipt-stock';
import {
  computeSupplierSummaryFromEntries,
  extractSupplierLedgerFromAuditLogs,
  normalizeOptionalDateIso,
  normalizeSupplierAmount,
  parseSupplierLedgerMetadata,
  validateSupplierSupply,
  type AuditLogSupplierRow,
  type SupplierLedgerEntry,
  type SupplierLedgerMetadata,
  type SupplierSettlementMode,
  type SupplierSummaryTotals,
} from '@/lib/supplier-ledger';

export interface SupplierOverviewItem {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  balance: number;
  totalBilled: number;
  totalPaid: number;
  suppliesCount: number;
  paymentsCount: number;
  lastActivityAt: string | null;
  createdAt: string;
}

export interface SuppliersDashboardPayload {
  suppliers: SupplierOverviewItem[];
  totalOwedToSuppliers: number;
  totalBilledAllSuppliers: number;
  totalPaidAllSuppliers: number;
  suppliersWithDebtCount: number;
}

export interface SupplierDetailPayload {
  supplier: SupplierOverviewItem;
  entries: SupplierLedgerEntry[];
  totals: SupplierSummaryTotals;
}

type SupplierError = { success: false; error: string; errorEn: string } & (
  | { code?: undefined; currentBalance?: undefined }
  | { code: 'balance_changed'; currentBalance: number }
);

const errors = {
  forbidden: ['ليست لديك صلاحية إدارة الموردين.', 'You do not have permission to manage suppliers.'],
  missingName: ['يرجى إدخال اسم المورد.', 'Enter a supplier name.'],
  supplier_not_found: ['يرجى اختيار مورد مسجل.', 'Choose an existing supplier.'],
  invalid_entry: ['يرجى مراجعة بيانات الحركة.', 'Review the entry details.'],
  stockRequired: ['أضف صنفًا مستلمًا واحدًا على الأقل عشان يدخل المخزون.', 'Add at least one received item to post the stock.'],
  invalidStock: ['يرجى اختيار الصنف والمخزن وإدخال كمية صحيحة.', 'Choose the product and location, and enter a positive whole quantity.'],
  invalidReceiptStock: ['راجع الأصناف والكميات والمخزن وبيانات المنتجات الجديدة.', 'Check the products, quantities, location, and new product details.'],
  catalogForbidden: ['إضافة منتج جديد تتطلب صلاحية المنتجات والأسعار.', 'Adding a new product requires Products & Pricing permission.'],
  duplicateSku: ['كود أحد الأصناف مستخدم بالفعل. اختر الصنف الموجود أو اكتب كودًا مختلفًا.', 'A product SKU already exists. Select the existing product or enter a different SKU.'],
  invalidAmount: ['يرجى إدخال مبلغ سداد صحيح أكبر من صفر.', 'Enter a valid payment amount greater than zero.'],
  invalidDate: ['يرجى إدخال تاريخ دفعة صحيح.', 'Enter a valid payment date.'],
  balance_limit: ['رصيد المورد يتجاوز الحد المسموح به.', 'The supplier balance exceeds the supported limit.'],
  balance_changed: ['تغيّر الرصيد المستحق. راجع المبلغ المحدّث قبل تسجيل الدفعة.', 'The outstanding balance changed. Review the updated amount before recording the payment.'],
  no_balance: ['لا يوجد رصيد مستحق لهذا المورد.', 'This supplier has no outstanding balance.'],
  exceeds_balance: ['مبلغ الدفعة أكبر من الرصيد المستحق.', 'The payment exceeds the outstanding balance.'],
  save: ['تعذر الحفظ. حاول مرة أخرى.', 'Unable to save. Try again.'],
} as const;

function failure([error, errorEn]: readonly [string, string]): SupplierError {
  return { success: false, error, errorEn };
}

async function getSupplierProfile() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const profile = await getPrisma().user.findUnique({
    where: { id: user.id },
    select: { id: true, role: true, permissions: true },
  });
  if (!profile) return null;

  const permissions = profile.permissions?.length ? profile.permissions : getDefaultPermissions(profile.role);
  if (profile.role !== 'ROOT' && !permissions.includes('movements')) return null;
  return { id: profile.id, canCreateProducts: profile.role === 'ROOT' || permissions.includes('products') };
}

async function getSupplierActor(): Promise<string | null> {
  const profile = await getSupplierProfile();
  return profile?.id ?? null;
}

async function requireSupplierActor() {
  if (!(await getSupplierActor())) throw new Error(errors.forbidden[1]);
}

async function readSupabasePages<T>(
  queryPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const result: T[] = [];
  const pageSize = 250;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await queryPage(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    result.push(...page);
    if (page.length < pageSize) return result;
  }
}

async function readSupplierEntries(kind?: SupplierLedgerEntry['kind'], supplierId?: string) {
  const kinds = kind ? [kind] : ['SUPPLIER_SUPPLY', 'SUPPLIER_PAYMENT', 'SUPPLIER_RETURN'];
  let logs: AuditLogSupplierRow[];
  if (getDatabaseTransportMode() === 'supabase-https') {
    const client = await createAdminClient();
    const query = client.from('AuditLog')
      .select('id, reason, timestamp, user:User!AuditLog_userId_fkey(name, username)')
      .in('action', kinds)
      .eq('status', true)
      .order('timestamp', { ascending: false })
      .order('id', { ascending: false });
    if (supplierId) query.like('reason', `%${supplierId}%`);
    logs = await readSupabasePages((from, to) =>
      query.range(from, to).overrideTypes<AuditLogSupplierRow[], { merge: false }>(),
    );
  } else {
    logs = await getPrisma().auditLog.findMany({
      where: {
        action: { in: kinds },
        status: true,
        ...(supplierId ? { reason: { contains: supplierId } } : {}),
      },
      orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
      include: { user: { select: { name: true, username: true } } },
    });
  }

  return extractSupplierLedgerFromAuditLogs(logs, supplierId);
}

interface SupplierRecord {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  balance: unknown;
  createdAt: string | Date;
}

async function readSuppliers(): Promise<SupplierRecord[]> {
  if (getDatabaseTransportMode() === 'postgres-pg') return getPrisma().supplier.findMany();
  const client = await createAdminClient();
  return readSupabasePages((from, to) =>
    client.from('Supplier').select('id, name, phone, address, balance, createdAt')
      .order('id')
      .range(from, to)
      .overrideTypes<SupplierRecord[], { merge: false }>(),
  );
}

function summarizeSupplier(supplier: SupplierRecord, entries: SupplierLedgerEntry[]): SupplierOverviewItem {
  const balance = Math.max(0, roundCurrency(Number(supplier.balance ?? 0)));
  const summary = computeSupplierSummaryFromEntries(entries, balance);
  return {
    id: supplier.id,
    name: supplier.name,
    phone: supplier.phone,
    address: supplier.address,
    balance,
    totalBilled: summary.totalBilled,
    totalPaid: summary.totalPaid,
    suppliesCount: summary.suppliesCount,
    paymentsCount: summary.paymentsCount,
    lastActivityAt: entries[0]?.recordedAt ?? null,
    createdAt: new Date(supplier.createdAt).toISOString(),
  };
}

export async function getSuppliersOverview(): Promise<SuppliersDashboardPayload> {
  await requireSupplierActor();
  const [rows, entries] = await Promise.all([
    readSuppliers(),
    readSupplierEntries(),
  ]);

  const entriesBySupplier = new Map<string, SupplierLedgerEntry[]>();
  for (const entry of entries) {
    const existing = entriesBySupplier.get(entry.supplierId);
    if (existing) existing.push(entry);
    else entriesBySupplier.set(entry.supplierId, [entry]);
  }

  const suppliers = rows.map((row) => summarizeSupplier(row, entriesBySupplier.get(row.id) ?? []));
  suppliers.sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name, 'ar'));

  return {
    suppliers,
    totalOwedToSuppliers: roundCurrency(suppliers.reduce((total, row) => total + row.balance, 0)),
    totalBilledAllSuppliers: roundCurrency(suppliers.reduce((total, row) => total + row.totalBilled, 0)),
    totalPaidAllSuppliers: roundCurrency(suppliers.reduce((total, row) => total + row.totalPaid, 0)),
    suppliersWithDebtCount: suppliers.filter(({ balance }) => balance > 0).length,
  };
}

export async function getSupplierDetail(supplierId: string): Promise<SupplierDetailPayload | null> {
  await requireSupplierActor();
  const cleanId = supplierId.trim();
  if (!cleanId) return null;

  const row = await getPrisma().supplier.findUnique({ where: { id: cleanId } });
  if (!row) return null;
  const entries = await readSupplierEntries(undefined, cleanId);
  const supplier = summarizeSupplier(row, entries);

  return {
    supplier,
    entries,
    totals: {
      totalBilled: supplier.totalBilled,
      totalPaid: supplier.totalPaid,
      currentBalance: supplier.balance,
      suppliesCount: supplier.suppliesCount,
      paymentsCount: supplier.paymentsCount,
    },
  };
}

export async function getSupplierReceiptHistory(): Promise<SupplierLedgerEntry[]> {
  await requireSupplierActor();
  return readSupplierEntries('SUPPLIER_SUPPLY');
}

function invalidateSupplierViews() {
  revalidatePath('/[locale]/(dashboard)/suppliers', 'layout');
  revalidatePath('/[locale]/m/(app)/suppliers', 'layout');
}

export async function getSupplierReceiptStockOptions() {
  const profile = await getSupplierProfile();
  if (!profile) throw new Error(errors.forbidden[1]);

  const prisma = getPrisma();
  const [products, warehouse, categories] = await Promise.all([
    prisma.product.findMany({ where: { archivedAt: null }, select: { id: true, name: true, sku: true }, orderBy: { name: 'asc' } }),
    findDefaultWarehouse(prisma),
    profile.canCreateProducts
      ? prisma.category.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } })
      : [],
  ]);
  return { products, warehouse, categories, canCreateProducts: profile.canCreateProducts };
}

export async function createOrUpdateSupplier(input: {
  id?: string;
  name: string;
  phone?: string | null;
  address?: string | null;
}): Promise<{ success: true; supplierId: string } | SupplierError> {
  const name = (input.name || '').trim().slice(0, 140);
  if (!name) return failure(errors.missingName);

  try {
    const actor = await getWriteActor('movements');
    if (!actor) return failure(errors.forbidden);

    const data = {
      name,
      phone: input.phone?.trim().slice(0, 60) || null,
      address: input.address?.trim().slice(0, 300) || null,
    };
    const supplier = await writeAs(actor.id, tx => input.id
      ? tx.supplier.update({ where: { id: input.id }, data })
      : tx.supplier.create({ data }));

    invalidateSupplierViews();
    return { success: true, supplierId: supplier.id };
  } catch (error) {
    console.error('Could not save supplier', error);
    return failure(errors.save);
  }
}

function supplierEntryError(result: { error: unknown }): SupplierError {
  switch (result.error) {
    case 'forbidden': return failure(errors.forbidden);
    case 'supplier_not_found': return failure(errors.supplier_not_found);
    case 'invalid_entry': return failure(errors.invalid_entry);
    case 'invalid_stock': return failure(errors.invalidReceiptStock);
    case 'catalog_forbidden': return failure(errors.catalogForbidden);
    case 'duplicate_sku': return failure(errors.duplicateSku);
    case 'balance_limit': return failure(errors.balance_limit);
    case 'balance_changed':
      if ('currentBalance' in result && typeof result.currentBalance === 'number') {
        return { ...failure(errors.balance_changed), code: 'balance_changed', currentBalance: result.currentBalance };
      }
      return failure(errors.save);
    case 'no_balance': return failure(errors.no_balance);
    case 'exceeds_balance': return failure(errors.exceeds_balance);
    default: return failure(errors.save);
  }
}

async function writeSupplierEntry(
  actor: string,
  kind: SupplierLedgerMetadata['kind'],
  payload: Record<string, unknown> & { stock?: SupplierReceiptStock },
  requestId?: string,
): Promise<SupplierLedgerMetadata | SupplierError> {
  if (requestId && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestId)) {
    return failure(errors.invalid_entry);
  }
  const entryId = requestId?.toLowerCase() ?? randomUUID();
  let result: unknown;

  if (getDatabaseTransportMode() === 'supabase-https') {
    const client = await createAdminClient();
    const functionName = payload.stock ? 'record_supplier_stock_receipt' : 'record_supplier_ledger_entry';
    const { data, error } = await client.rpc(functionName, {
      p_actor_id: actor,
      p_entry_id: entryId,
      p_kind: kind,
      p_payload: payload,
    });
    if (error) throw new Error(error.message);
    result = data;
  } else {
    const json = JSON.stringify(payload);
    const [row] = await writeAs(actor, tx => payload.stock
      ? tx.$queryRaw<{ entry: unknown }[]>`
          SELECT public.record_supplier_stock_receipt(
            ${actor}::text, ${entryId}::text, ${kind}::text, ${json}::jsonb
          ) AS entry`
      : tx.$queryRaw<{ entry: unknown }[]>`
          SELECT public.record_supplier_ledger_entry(
            ${actor}::text, ${entryId}::text, ${kind}::text, ${json}::jsonb
          ) AS entry`);
    result = row?.entry;
  }

  if (result && typeof result === 'object' && 'error' in result) return supplierEntryError(result);

  const entry = parseSupplierLedgerMetadata(JSON.stringify(result));
  if (!entry || entry.kind !== kind) return failure(errors.save);

  invalidateSupplierEntry(entry, Boolean(payload.stock));
  return entry;
}

function invalidateSupplierEntry(entry: SupplierLedgerMetadata, hasStock: boolean) {
  const tags: string[] = [CACHE_TAGS.AUDIT, CACHE_TAGS.DASHBOARD];
  if (entry.kind === 'SUPPLIER_SUPPLY' && entry.transactionId) {
    tags.push(CACHE_TAGS.TRANSACTIONS, CACHE_TAGS.INVENTORY, CACHE_TAGS.PRODUCTS);
    if (hasStock) {
      tags.push(CACHE_TAGS.CATEGORIES, CACHE_TAGS.LOCATIONS);
      revalidatePath('/[locale]/(dashboard)/products', 'page');
    }
    revalidatePath('/[locale]/(dashboard)/incoming', 'page');
    revalidatePath('/[locale]/reports/inventory', 'page');
    revalidatePath('/[locale]/m/(app)/inventory', 'page');
  }
  appCache.invalidateTags(tags);
  invalidateSupplierViews();
}

async function readReceivingStock(input: {
  productId?: string | null;
  locationId?: string | null;
  quantity?: number | null;
  stock?: SupplierReceiptStock;
}, canCreateProducts: boolean): Promise<
  { productId: string | null; locationId: string | null; quantity: number | null; stock?: SupplierReceiptStock } | SupplierError
> {
  const productId = input.productId?.trim() || null;
  const locationId = input.locationId?.trim() || null;
  const quantity = input.quantity ?? null;

  if ((productId || locationId || quantity !== null)
    && (!productId || !locationId || quantity === null
      || !Number.isInteger(quantity) || quantity <= 0 || quantity > 2_147_483_647)) {
    return failure(errors.invalidStock);
  }
  if (input.stock === undefined && !productId) return failure(errors.stockRequired);

  let stock: SupplierReceiptStock | undefined;
  if (input.stock !== undefined) {
    const parsed = supplierReceiptStockSchema.safeParse(input.stock);
    if (!parsed.success || productId || locationId || quantity !== null) return failure(errors.invalidReceiptStock);
    if (!canCreateProducts && parsed.data.items.some((item) => 'newProduct' in item)) {
      return failure(errors.catalogForbidden);
    }
    stock = parsed.data;
  }

  const receivingLocationId = stock?.locationId ?? locationId;
  if (receivingLocationId) {
    const warehouse = await findDefaultWarehouse(getPrisma());
    if (warehouse?.id !== receivingLocationId) return failure(errors.invalidStock);
  }
  return { productId, locationId, quantity, ...(stock ? { stock } : {}) };
}

export async function recordSupplierSupplyAction(input: {
  supplierId?: string;
  newSupplierName?: string;
  newSupplierPhone?: string;
  totalAmount: number;
  settlementMode: SupplierSettlementMode;
  partialPaid?: number;
  method?: string;
  supplyDate?: string | null;
  itemsSummary?: string | null;
  notes?: string | null;
  productId?: string | null;
  quantity?: number | null;
  locationId?: string | null;
  stock?: SupplierReceiptStock;
  requestId?: string;
}): Promise<
  | { success: true; supplierId: string; supplierName: string; totalAmount: number; amountPaid: number; unpaidAmount: number; previousBalance: number; newBalance: number }
  | SupplierError
> {
  try {
    const actor = await getSupplierProfile();
    if (!actor) return failure(errors.forbidden);
    const supplierId = input.supplierId?.trim() || null;
    const newSupplierName = input.newSupplierName?.trim().slice(0, 140) || null;
    if (!supplierId && !newSupplierName) return failure(errors.supplier_not_found);

    // This validation normalizes the input. The locked database row supplies the real balance.
    const supply = validateSupplierSupply({ ...input, currentBalance: 0 });
    if (!supply.valid) return failure([supply.errorAr, supply.errorEn]);

    const stockInput = await readReceivingStock(input, actor.canCreateProducts);
    if ('success' in stockInput) return stockInput;

    const result = await writeSupplierEntry(actor.id, 'SUPPLIER_SUPPLY', {
      supplierId,
      newSupplierName,
      newSupplierPhone: input.newSupplierPhone?.trim().slice(0, 60) || null,
      amount: supply.totalAmount,
      paid: supply.amountPaid,
      settlementMode: supply.settlementMode,
      method: supply.method,
      eventDate: supply.supplyDate,
      itemsSummary: supply.itemsSummary,
      notes: supply.notes,
      ...stockInput,
    }, input.requestId);
    if ('success' in result) return result;
    return result.kind === 'SUPPLIER_SUPPLY'
      ? {
          success: true,
          supplierId: result.supplierId,
          supplierName: result.supplierName,
          totalAmount: result.totalAmount,
          amountPaid: result.amountPaid,
          unpaidAmount: result.unpaidAmount,
          previousBalance: result.previousBalance,
          newBalance: result.newBalance,
        }
      : failure(errors.save);
  } catch (error) {
    console.error('Could not record supplier receipt', error);
    return failure(errors.save);
  }
}

export async function recordSupplierPaymentAction(input: {
  supplierId: string;
  amount: number;
  payFullBalance?: boolean;
  method?: string;
  paymentDate?: string | null;
  notes?: string | null;
  requestId?: string;
}): Promise<
  | { success: true; supplierId: string; supplierName: string; amountPaid: number; previousBalance: number; remainingBalance: number }
  | SupplierError
> {
  try {
    const actor = await getSupplierActor();
    if (!actor) return failure(errors.forbidden);
    const supplierId = input.supplierId?.trim();
    if (!supplierId) return failure(errors.supplier_not_found);
    const payFullBalance = input.payFullBalance === true;
    const amount = normalizeSupplierAmount(input.amount);
    if (amount === null) return failure(errors.invalidAmount);
    const eventDate = normalizeOptionalDateIso(input.paymentDate);
    if (input.paymentDate?.trim() && !eventDate) return failure(errors.invalidDate);

    const result = await writeSupplierEntry(actor, 'SUPPLIER_PAYMENT', {
      supplierId,
      amount: payFullBalance ? null : amount,
      payFullBalance,
      ...(payFullBalance ? { expectedBalance: amount } : {}),
      method: normalizePaymentMethod(input.method),
      eventDate,
      notes: input.notes?.trim().slice(0, 300) || '',
    }, input.requestId);
    if ('success' in result) return result;
    return result.kind === 'SUPPLIER_PAYMENT'
      ? {
          success: true,
          supplierId: result.supplierId,
          supplierName: result.supplierName,
          amountPaid: result.amountPaid,
          previousBalance: result.previousBalance,
          remainingBalance: result.remainingBalance,
        }
      : failure(errors.save);
  } catch (error) {
    console.error('Could not record supplier payment', error);
    return failure(errors.save);
  }
}

export async function correctSupplierReceipt(entryId: string, input?: unknown): Promise<
  { error: string } | { receipt: SupplierReceiptSnapshot } | { id: string }
> {
  if (typeof entryId !== 'string' || !entryId || entryId.length > 150) return { error: 'invalid_order' };

  try {
    const actor = await getSupplierActor();
    if (!actor) return { error: 'forbidden' };
    const parsed = input === undefined ? null : supplierReceiptCorrectionSchema.safeParse(input);
    if (parsed && !parsed.success) return { error: 'invalid_order' };

    type Result = { error: string } | SupplierReceiptSnapshot | { id: string };
    let result: Result;
    if (getDatabaseTransportMode() === 'supabase-https') {
      const client = await createAdminClient();
      const { data, error } = await client.rpc('correct_supplier_receipt', {
        p_actor: actor, p_entry_id: entryId, p_payload: parsed?.data ?? null,
      });
      if (error) throw new Error(error.message);
      result = data;
    } else {
      const payload = parsed ? JSON.stringify(parsed.data) : null;
      const [row] = await writeAs(actor, tx => tx.$queryRaw<{ result: Result }[]>`
        SELECT public.correct_supplier_receipt(${actor}::text, ${entryId}::text, ${payload}::jsonb) AS result`);
      result = row.result;
    }

    if ('error' in result) return result;
    if ('version' in result) return { receipt: result };

    appCache.invalidateTags([CACHE_TAGS.AUDIT, CACHE_TAGS.DASHBOARD, CACHE_TAGS.DEBTS]);
    invalidateSupplierViews();
    return result;
  } catch (error) {
    console.error('Supplier receipt correction failed', error);
    return { error: 'save_failed' };
  }
}
