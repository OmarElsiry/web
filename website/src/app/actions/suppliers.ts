'use server';

import crypto from 'node:crypto';
import { revalidatePath } from 'next/cache';
import getPrisma from '@/lib/prisma';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { getCurrentUser } from './permissions';
import { roundCurrency } from '@/lib/customer-payments';
import {
  buildSupplierLedgerAuditDetails,
  computeSupplierSummaryFromEntries,
  extractSupplierLedgerFromAuditLogs,
  serializeSupplierLedgerMetadata,
  validateSupplierPayment,
  validateSupplierSupply,
  type SupplierLedgerEntry,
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

async function resolveAuditActorId(prisma: ReturnType<typeof getPrisma>): Promise<string | null> {
  try {
    const current = await getCurrentUser();
    if (current?.id) {
      const existing = await prisma.user.findUnique({
        where: { id: current.id },
        select: { id: true },
      });
      if (existing?.id) return existing.id;
    }
    const fallback = await prisma.user.findFirst({ select: { id: true } });
    return fallback?.id ?? null;
  } catch {
    return null;
  }
}

export async function getSuppliersOverview(): Promise<SuppliersDashboardPayload> {
  const key = buildCacheKey({ namespace: 'actions:suppliers:overview' });
  const { value } = await appCache.getOrSet(
    key,
    async () => {
      const prisma = getPrisma();
      const [rawSuppliers, rawLogs] = await Promise.all([
        prisma.supplier.findMany({
          orderBy: { updatedAt: 'desc' },
        }),
        prisma.auditLog.findMany({
          where: {
            action: { in: ['SUPPLIER_SUPPLY', 'SUPPLIER_PAYMENT'] },
          },
          orderBy: { timestamp: 'desc' },
          include: {
            user: {
              select: { name: true, username: true },
            },
          },
        }),
      ]);

      const allEntries = extractSupplierLedgerFromAuditLogs(rawLogs);
      const entriesBySupplier = new Map<string, SupplierLedgerEntry[]>();
      for (const entry of allEntries) {
        const list = entriesBySupplier.get(entry.supplierId) ?? [];
        list.push(entry);
        entriesBySupplier.set(entry.supplierId, list);
      }

      let totalOwedToSuppliers = 0;
      let totalBilledAllSuppliers = 0;
      let totalPaidAllSuppliers = 0;
      let suppliersWithDebtCount = 0;

      const suppliers: SupplierOverviewItem[] = rawSuppliers.map((sup) => {
        const balance = Math.max(0, roundCurrency(Number(sup.balance ?? 0)));
        const supplierEntries = entriesBySupplier.get(sup.id) ?? [];
        const summary = computeSupplierSummaryFromEntries(supplierEntries, balance);
        const latestEntry = supplierEntries[0];

        // If supplier had an opening balance without audit entries, reflect it in totalBilled
        const effectiveTotalBilled = Math.max(
          summary.totalBilled,
          roundCurrency(summary.totalPaid + balance),
        );

        totalOwedToSuppliers = roundCurrency(totalOwedToSuppliers + balance);
        totalBilledAllSuppliers = roundCurrency(totalBilledAllSuppliers + effectiveTotalBilled);
        totalPaidAllSuppliers = roundCurrency(totalPaidAllSuppliers + summary.totalPaid);
        if (balance > 0) suppliersWithDebtCount += 1;

        return {
          id: sup.id,
          name: sup.name,
          phone: sup.phone ?? null,
          address: sup.address ?? null,
          balance,
          totalBilled: effectiveTotalBilled,
          totalPaid: summary.totalPaid,
          suppliesCount: summary.suppliesCount,
          paymentsCount: summary.paymentsCount,
          lastActivityAt:
            latestEntry?.eventDate ||
            latestEntry?.recordedAt ||
            (sup.updatedAt instanceof Date ? sup.updatedAt.toISOString() : String(sup.updatedAt)),
          createdAt:
            sup.createdAt instanceof Date ? sup.createdAt.toISOString() : String(sup.createdAt),
        };
      });

      // Sort suppliers who are owed money first (highest balance first), then by name
      suppliers.sort((a, b) => {
        if (b.balance !== a.balance) return b.balance - a.balance;
        return a.name.localeCompare(b.name, 'ar');
      });

      return {
        suppliers,
        totalOwedToSuppliers,
        totalBilledAllSuppliers,
        totalPaidAllSuppliers,
        suppliersWithDebtCount,
      };
    },
    {
      ttlMs: 25_000,
      tags: [CACHE_TAGS.SUPPLIERS, CACHE_TAGS.AUDIT, CACHE_TAGS.TRANSACTIONS],
    },
  );

  return value;
}

export async function getSupplierDetail(supplierId: string): Promise<SupplierDetailPayload | null> {
  const cleanId = (supplierId || '').trim();
  if (!cleanId) return null;

  const overview = await getSuppliersOverview();
  const supplier = overview.suppliers.find((s) => s.id === cleanId);
  if (!supplier) return null;

  const prisma = getPrisma();
  const rawLogs = await prisma.auditLog.findMany({
    where: {
      action: { in: ['SUPPLIER_SUPPLY', 'SUPPLIER_PAYMENT'] },
    },
    orderBy: { timestamp: 'desc' },
    include: {
      user: {
        select: { name: true, username: true },
      },
    },
  });

  const entries = extractSupplierLedgerFromAuditLogs(rawLogs, cleanId);
  const summary = computeSupplierSummaryFromEntries(entries, supplier.balance);

  return {
    supplier,
    entries,
    totals: {
      ...summary,
      totalBilled: supplier.totalBilled,
    },
  };
}

export async function createOrUpdateSupplier(input: {
  id?: string;
  name: string;
  phone?: string | null;
  address?: string | null;
}): Promise<{ success: true; supplierId: string } | { success: false; error: string }> {
  const name = (input.name || '').trim();
  if (!name) {
    return { success: false, error: 'يرجى إدخال اسم المورد.' };
  }

  const phone = (input.phone || '').trim() || null;
  const address = (input.address || '').trim() || null;
  const prisma = getPrisma();

  try {
    if (input.id) {
      const updated = await prisma.supplier.update({
        where: { id: input.id },
        data: { name, phone, address },
      });
      appCache.invalidateTags([CACHE_TAGS.SUPPLIERS]);
      revalidatePath('/suppliers');
      return { success: true, supplierId: updated.id };
    }

    const created = await prisma.supplier.create({
      data: {
        name,
        phone,
        address,
        balance: 0,
      },
    });
    appCache.invalidateTags([CACHE_TAGS.SUPPLIERS]);
    revalidatePath('/suppliers');
    return { success: true, supplierId: created.id };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'تعذر حفظ بيانات المورد.',
    };
  }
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
}): Promise<
  | {
      success: true;
      supplierId: string;
      supplierName: string;
      totalAmount: number;
      amountPaid: number;
      unpaidAmount: number;
      previousBalance: number;
      newBalance: number;
    }
  | {
      success: false;
      error: string;
    }
> {
  const prisma = getPrisma();

  try {
    let supplierId = (input.supplierId || '').trim();
    let supplierRecord = supplierId
      ? await prisma.supplier.findUnique({ where: { id: supplierId } })
      : null;

    if (!supplierRecord) {
      const newName = (input.newSupplierName || '').trim();
      if (!newName) {
        return { success: false, error: 'يرجى اختيار المورد أو كتابة اسم مورد جديد.' };
      }
      supplierRecord = await prisma.supplier.create({
        data: {
          name: newName,
          phone: (input.newSupplierPhone || '').trim() || null,
          balance: 0,
        },
      });
      supplierId = supplierRecord.id;
    }

    const currentBalance = Math.max(0, roundCurrency(Number(supplierRecord.balance ?? 0)));
    const validation = validateSupplierSupply({
      currentBalance,
      totalAmount: input.totalAmount,
      settlementMode: input.settlementMode,
      partialPaid: input.partialPaid,
      method: input.method,
      supplyDate: input.supplyDate,
      itemsSummary: input.itemsSummary,
      notes: input.notes,
    });

    if (!validation.valid) {
      return { success: false, error: validation.errorAr };
    }

    const actorId = await resolveAuditActorId(prisma);
    let createdTxId: string | null = null;

    // Optional physical inventory stock-in if product + location + quantity are provided
    const hasStockIn =
      Boolean(input.productId && input.locationId) &&
      typeof input.quantity === 'number' &&
      input.quantity > 0;

    if (hasStockIn && input.productId && input.locationId && input.quantity) {
      const txRecord = await prisma.transaction.create({
        data: {
          type: 'IN',
          supplierId,
          toLocationId: input.locationId,
          date: validation.supplyDate ? new Date(validation.supplyDate) : new Date(),
          notes:
            validation.itemsSummary ||
            validation.notes ||
            `توريد بضاعة من ${supplierRecord.name}`,
          createdById: actorId,
          items: {
            create: {
              productId: input.productId,
              quantity: Math.floor(input.quantity),
            },
          },
        },
      });
      createdTxId = txRecord.id;

      await prisma.inventory.upsert({
        where: {
          productId_locationId: {
            productId: input.productId,
            locationId: input.locationId,
          },
        },
        update: {
          quantity: { increment: Math.floor(input.quantity) },
        },
        create: {
          productId: input.productId,
          locationId: input.locationId,
          quantity: Math.floor(input.quantity),
        },
      });
    }

    await prisma.supplier.update({
      where: { id: supplierId },
      data: {
        balance: validation.newBalance,
      },
    });

    if (actorId) {
      const meta = {
        kind: 'SUPPLIER_SUPPLY' as const,
        entryId: crypto.randomUUID(),
        supplierId,
        supplierName: supplierRecord.name,
        totalAmount: validation.totalAmount,
        amountPaid: validation.amountPaid,
        unpaidAmount: validation.unpaidAmount,
        previousBalance: validation.previousBalance,
        newBalance: validation.newBalance,
        settlementMode: validation.settlementMode,
        method: validation.method,
        supplyDate: validation.supplyDate,
        itemsSummary: validation.itemsSummary,
        notes: validation.notes,
        transactionId: createdTxId,
      };

      await prisma.auditLog.create({
        data: {
          userId: actorId,
          action: 'SUPPLIER_SUPPLY',
          details: buildSupplierLedgerAuditDetails(meta),
          reason: serializeSupplierLedgerMetadata(meta),
          status: true,
        },
      });
    }

    appCache.invalidateTags([
      CACHE_TAGS.SUPPLIERS,
      CACHE_TAGS.AUDIT,
      CACHE_TAGS.TRANSACTIONS,
      CACHE_TAGS.INVENTORY,
      CACHE_TAGS.PRODUCTS,
      CACHE_TAGS.DASHBOARD,
    ]);
    revalidatePath('/suppliers');
    revalidatePath('/incoming');
    revalidatePath('/dashboard');

    return {
      success: true,
      supplierId,
      supplierName: supplierRecord.name,
      totalAmount: validation.totalAmount,
      amountPaid: validation.amountPaid,
      unpaidAmount: validation.unpaidAmount,
      previousBalance: validation.previousBalance,
      newBalance: validation.newBalance,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'تعذر تسجيل عملية التوريد.',
    };
  }
}

export async function recordSupplierPaymentAction(input: {
  supplierId: string;
  amount: number;
  payFullBalance?: boolean;
  method?: string;
  paymentDate?: string | null;
  notes?: string | null;
}): Promise<
  | {
      success: true;
      supplierId: string;
      supplierName: string;
      amountPaid: number;
      previousBalance: number;
      remainingBalance: number;
    }
  | {
      success: false;
      error: string;
    }
> {
  const prisma = getPrisma();
  const cleanId = (input.supplierId || '').trim();
  if (!cleanId) {
    return { success: false, error: 'يرجى اختيار المورد.' };
  }

  try {
    const supplier = await prisma.supplier.findUnique({ where: { id: cleanId } });
    if (!supplier) {
      return { success: false, error: 'لم يتم العثور على المورد.' };
    }

    const currentBalance = Math.max(0, roundCurrency(Number(supplier.balance ?? 0)));
    const validation = validateSupplierPayment({
      currentBalance,
      amount: input.amount,
      payFullBalance: input.payFullBalance,
      method: input.method,
      paymentDate: input.paymentDate,
      notes: input.notes,
    });

    if (!validation.valid) {
      return { success: false, error: validation.errorAr };
    }

    await prisma.supplier.update({
      where: { id: cleanId },
      data: {
        balance: validation.remainingBalance,
      },
    });

    const actorId = await resolveAuditActorId(prisma);
    if (actorId) {
      const meta = {
        kind: 'SUPPLIER_PAYMENT' as const,
        entryId: crypto.randomUUID(),
        supplierId: cleanId,
        supplierName: supplier.name,
        amountPaid: validation.amountPaid,
        previousBalance: validation.previousBalance,
        remainingBalance: validation.remainingBalance,
        method: validation.method,
        paymentDate: validation.paymentDate,
        notes: validation.notes,
      };

      await prisma.auditLog.create({
        data: {
          userId: actorId,
          action: 'SUPPLIER_PAYMENT',
          details: buildSupplierLedgerAuditDetails(meta),
          reason: serializeSupplierLedgerMetadata(meta),
          status: true,
        },
      });
    }

    appCache.invalidateTags([
      CACHE_TAGS.SUPPLIERS,
      CACHE_TAGS.AUDIT,
      CACHE_TAGS.DASHBOARD,
    ]);
    revalidatePath('/suppliers');
    revalidatePath('/dashboard');

    return {
      success: true,
      supplierId: cleanId,
      supplierName: supplier.name,
      amountPaid: validation.amountPaid,
      previousBalance: validation.previousBalance,
      remainingBalance: validation.remainingBalance,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'تعذر تسجيل الدفعة للمورد.',
    };
  }
}
