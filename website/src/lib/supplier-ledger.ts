import { normalizePaymentMethod, roundCurrency, type PaymentMethod } from './customer-payments';

export type SupplierSettlementMode = 'FULL' | 'PARTIAL' | 'UNPAID';

export function normalizeSupplierAmount(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const amount = roundCurrency(value);
  return amount > 0 && amount <= 1_000_000_000_000 ? amount : null;
}

export interface SupplierSupplyMetadata {
  kind: 'SUPPLIER_SUPPLY';
  entryId: string;
  supplierId: string;
  supplierName: string;
  totalAmount: number;
  amountPaid: number;
  unpaidAmount: number;
  previousBalance: number;
  newBalance: number;
  settlementMode: SupplierSettlementMode;
  method: PaymentMethod;
  supplyDate: string | null;
  itemsSummary: string;
  notes: string;
  transactionId: string | null;
}

export interface SupplierPaymentMetadata {
  kind: 'SUPPLIER_PAYMENT';
  entryId: string;
  supplierId: string;
  supplierName: string;
  amountPaid: number;
  previousBalance: number;
  remainingBalance: number;
  method: PaymentMethod;
  paymentDate: string | null;
  notes: string;
}

export type SupplierLedgerMetadata = SupplierSupplyMetadata | SupplierPaymentMetadata;

export interface SupplierLedgerEntry {
  id: string;
  entryId: string;
  kind: 'SUPPLIER_SUPPLY' | 'SUPPLIER_PAYMENT' | 'SUPPLIER_RETURN';
  creditAmount?: number;
  cashRecovery?: number;
  supplierId: string;
  supplierName: string;
  totalAmount: number;
  amountPaid: number;
  unpaidAmount: number;
  previousBalance: number;
  balanceAfter: number;
  method: PaymentMethod;
  settlementMode?: SupplierSettlementMode;
  eventDate: string | null;
  recordedAt: string;
  recordedBy: string;
  itemsSummary: string;
  notes: string;
  transactionId: string | null;
}

export interface SupplierSummaryTotals {
  totalBilled: number;
  totalPaid: number;
  currentBalance: number;
  suppliesCount: number;
  paymentsCount: number;
}

export function normalizeOptionalDateIso(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  const iso = new Date(parsed).toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed) && !iso.startsWith(trimmed)) return null;
  return iso;
}

export function resolveSettlementModeFromAmounts(
  amountPaid: number,
  unpaidAmount: number,
): SupplierSettlementMode {
  if (unpaidAmount === 0) return 'FULL';
  if (amountPaid === 0) return 'UNPAID';
  return 'PARTIAL';
}

export function calculateSupplyNumbers(input: {
  currentBalance: number;
  totalAmount: number;
  settlementMode: SupplierSettlementMode;
  partialPaid?: number;
}): {
  previousBalance: number;
  totalAmount: number;
  amountPaid: number;
  unpaidAmount: number;
  newBalance: number;
} {
  const previousBalance = Math.max(0, roundCurrency(input.currentBalance));
  const totalAmount = Math.max(0, roundCurrency(input.totalAmount));

  let amountPaid = 0;
  if (input.settlementMode === 'FULL') {
    amountPaid = totalAmount;
  } else if (input.settlementMode === 'PARTIAL') {
    const rawPaid = Number.isFinite(input.partialPaid) ? Number(input.partialPaid) : 0;
    amountPaid = Math.min(totalAmount, Math.max(0, roundCurrency(rawPaid)));
  }

  const unpaidAmount = Math.max(0, roundCurrency(totalAmount - amountPaid));
  const newBalance = Math.max(0, roundCurrency(previousBalance + unpaidAmount));

  return {
    previousBalance,
    totalAmount,
    amountPaid,
    unpaidAmount,
    newBalance,
  };
}

export type SupplyValidationResult =
  | {
      valid: true;
      totalAmount: number;
      amountPaid: number;
      unpaidAmount: number;
      previousBalance: number;
      newBalance: number;
      settlementMode: SupplierSettlementMode;
      method: PaymentMethod;
      supplyDate: string | null;
      itemsSummary: string;
      notes: string;
    }
  | {
      valid: false;
      errorAr: string;
      errorEn: string;
    };

export function validateSupplierSupply(input: {
  currentBalance: number;
  totalAmount: number;
  settlementMode: SupplierSettlementMode;
  partialPaid?: number;
  method?: string | null;
  supplyDate?: string | null;
  itemsSummary?: string | null;
  notes?: string | null;
}): SupplyValidationResult {
  const totalAmount = normalizeSupplierAmount(input.totalAmount);
  if (totalAmount === null) {
    return {
      valid: false,
      errorAr: 'يرجى إدخال إجمالي قيمة البضاعة (يجب أن يكون أكبر من صفر).',
      errorEn: 'Please enter a valid total supply amount greater than zero.',
    };
  }

  const mode = input.settlementMode;
  if (mode !== 'FULL' && mode !== 'PARTIAL' && mode !== 'UNPAID') {
    return {
      valid: false,
      errorAr: 'يرجى اختيار حالة الدفع (مدفوع بالكامل، دفع جزء، أو آجل بالكامل).',
      errorEn: 'Please choose a payment status (Paid in full, Partial, or Unpaid).',
    };
  }

  if (mode === 'PARTIAL') {
    const rawPaid = normalizeSupplierAmount(Number(input.partialPaid));
    if (rawPaid === null || rawPaid >= totalAmount) {
      return {
        valid: false,
        errorAr: 'الدفعة الجزئية يجب أن تكون أكبر من صفر وأقل من إجمالي قيمة البضاعة.',
        errorEn: 'A partial payment must be greater than zero and less than the receipt total.',
      };
    }
  }

  const supplyDate = normalizeOptionalDateIso(input.supplyDate);
  if (input.supplyDate?.trim() && !supplyDate) {
    return {
      valid: false,
      errorAr: 'يرجى إدخال تاريخ استلام صحيح.',
      errorEn: 'Please enter a valid receipt date.',
    };
  }

  const calc = calculateSupplyNumbers({
    currentBalance: input.currentBalance,
    totalAmount,
    settlementMode: mode,
    partialPaid: input.partialPaid,
  });

  const resolvedMode = resolveSettlementModeFromAmounts(calc.amountPaid, calc.unpaidAmount);

  return {
    valid: true,
    totalAmount: calc.totalAmount,
    amountPaid: calc.amountPaid,
    unpaidAmount: calc.unpaidAmount,
    previousBalance: calc.previousBalance,
    newBalance: calc.newBalance,
    settlementMode: resolvedMode,
    method: normalizePaymentMethod(input.method),
    supplyDate,
    itemsSummary: (input.itemsSummary || '').trim().slice(0, 240),
    notes: (input.notes || '').trim().slice(0, 300),
  };
}

export type SupplierPaymentValidationResult =
  | {
      valid: true;
      amountPaid: number;
      previousBalance: number;
      remainingBalance: number;
      isFullSettlement: boolean;
      method: PaymentMethod;
      paymentDate: string | null;
      notes: string;
    }
  | {
      valid: false;
      errorAr: string;
      errorEn: string;
    };

export function validateSupplierPayment(input: {
  currentBalance: number;
  amount: number;
  payFullBalance?: boolean;
  method?: string | null;
  paymentDate?: string | null;
  notes?: string | null;
}): SupplierPaymentValidationResult {
  const previousBalance = roundCurrency(input.currentBalance);
  if (!Number.isFinite(previousBalance) || previousBalance <= 0) {
    return {
      valid: false,
      errorAr: 'لا توجد مستحقات متبقية لهذا المورد حالياً.',
      errorEn: 'This supplier currently has no unpaid balance.',
    };
  }

  const amountPaid = input.payFullBalance ? previousBalance : normalizeSupplierAmount(input.amount);
  if (amountPaid === null) {
    return {
      valid: false,
      errorAr: 'يرجى إدخال مبلغ سداد صحيح أكبر من صفر.',
      errorEn: 'Please enter a valid payment amount greater than zero.',
    };
  }

  if (amountPaid > previousBalance) {
    return {
      valid: false,
      errorAr: `مبلغ السداد (${amountPaid}) أكبر من المستحق للمورد (${previousBalance}).`,
      errorEn: `Payment amount (${amountPaid}) exceeds current supplier balance (${previousBalance}).`,
    };
  }

  const paymentDate = normalizeOptionalDateIso(input.paymentDate);
  if (input.paymentDate?.trim() && !paymentDate) {
    return {
      valid: false,
      errorAr: 'يرجى إدخال تاريخ دفعة صحيح.',
      errorEn: 'Please enter a valid payment date.',
    };
  }

  const remainingBalance = Math.max(0, roundCurrency(previousBalance - amountPaid));

  return {
    valid: true,
    amountPaid,
    previousBalance,
    remainingBalance,
    isFullSettlement: remainingBalance === 0,
    method: normalizePaymentMethod(input.method),
    paymentDate,
    notes: (input.notes || '').trim().slice(0, 300),
  };
}

export function serializeSupplierLedgerMetadata(meta: SupplierLedgerMetadata): string {
  return JSON.stringify(meta);
}

function parseSupplyMetaObject(parsed: Partial<SupplierSupplyMetadata>): SupplierSupplyMetadata | null {
  if (
    typeof parsed.supplierId !== 'string' ||
    !parsed.supplierId ||
    typeof parsed.totalAmount !== 'number' ||
    !Number.isFinite(parsed.totalAmount)
  ) {
    return null;
  }

  const totalAmount = roundCurrency(parsed.totalAmount);
  const amountPaid = roundCurrency(Number(parsed.amountPaid ?? 0));
  const unpaidAmount = roundCurrency(
    typeof parsed.unpaidAmount === 'number' ? parsed.unpaidAmount : Math.max(0, totalAmount - amountPaid),
  );
  const previousBalance = roundCurrency(Number(parsed.previousBalance ?? 0));
  const newBalance = roundCurrency(
    typeof parsed.newBalance === 'number' ? parsed.newBalance : previousBalance + unpaidAmount,
  );

  return {
    kind: 'SUPPLIER_SUPPLY',
    entryId: typeof parsed.entryId === 'string' ? parsed.entryId : '',
    supplierId: parsed.supplierId,
    supplierName: typeof parsed.supplierName === 'string' ? parsed.supplierName : '',
    totalAmount,
    amountPaid,
    unpaidAmount,
    previousBalance,
    newBalance,
    settlementMode: resolveSettlementModeFromAmounts(amountPaid, unpaidAmount),
    method: normalizePaymentMethod(parsed.method),
    supplyDate: typeof parsed.supplyDate === 'string' ? parsed.supplyDate : null,
    itemsSummary: typeof parsed.itemsSummary === 'string' ? parsed.itemsSummary : '',
    notes: typeof parsed.notes === 'string' ? parsed.notes : '',
    transactionId: typeof parsed.transactionId === 'string' ? parsed.transactionId : null,
  };
}

function parsePaymentMetaObject(parsed: Partial<SupplierPaymentMetadata>): SupplierPaymentMetadata | null {
  if (
    typeof parsed.supplierId !== 'string' ||
    !parsed.supplierId ||
    typeof parsed.amountPaid !== 'number' ||
    !Number.isFinite(parsed.amountPaid)
  ) {
    return null;
  }

  const amountPaid = roundCurrency(parsed.amountPaid);
  const previousBalance = roundCurrency(Number(parsed.previousBalance ?? 0));
  const remainingBalance = roundCurrency(
    typeof parsed.remainingBalance === 'number'
      ? parsed.remainingBalance
      : Math.max(0, previousBalance - amountPaid),
  );

  return {
    kind: 'SUPPLIER_PAYMENT',
    entryId: typeof parsed.entryId === 'string' ? parsed.entryId : '',
    supplierId: parsed.supplierId,
    supplierName: typeof parsed.supplierName === 'string' ? parsed.supplierName : '',
    amountPaid,
    previousBalance,
    remainingBalance,
    method: normalizePaymentMethod(parsed.method),
    paymentDate: typeof parsed.paymentDate === 'string' ? parsed.paymentDate : null,
    notes: typeof parsed.notes === 'string' ? parsed.notes : '',
  };
}

export function parseSupplierLedgerMetadata(raw: string | null | undefined): SupplierLedgerMetadata | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return null;

  try {
    const parsed = JSON.parse(trimmed) as Partial<SupplierLedgerMetadata>;
    if (parsed.kind === 'SUPPLIER_SUPPLY') {
      return parseSupplyMetaObject(parsed);
    }
    if (parsed.kind === 'SUPPLIER_PAYMENT') {
      return parsePaymentMetaObject(parsed);
    }
    return null;
  } catch {
    return null;
  }
}

export interface AuditLogSupplierRow {
  id: string;
  reason: string | null;
  timestamp: string | Date;
  user?: { name?: string | null; username?: string | null } | null;
}

export function extractSupplierLedgerFromAuditLogs(
  logs: AuditLogSupplierRow[],
  supplierId?: string,
): SupplierLedgerEntry[] {
  const entries: SupplierLedgerEntry[] = [];

  function appendReturn(log: AuditLogSupplierRow) {
    if (log.reason?.includes('"SUPPLIER_RETURN"')) {
      let returned: Record<string, unknown> | null = null;
      try {
        returned = JSON.parse(log.reason);
      } catch {
        /* Skip invalid audit records. */
      }
      if (returned?.kind === 'SUPPLIER_RETURN' && typeof returned.supplierId === 'string') {
        if (!supplierId || supplierId === returned.supplierId) {
          entries.push({
            id: log.id,
            entryId: log.id,
            kind: 'SUPPLIER_RETURN',
            supplierId: returned.supplierId,
            supplierName: String(returned.supplierName ?? ''),
            totalAmount: Number(returned.totalCredit),
            amountPaid: 0,
            unpaidAmount: 0,
            previousBalance: Number(returned.previousBalance),
            balanceAfter: Number(returned.remainingBalance),
            creditAmount: Number(returned.creditAmount),
            cashRecovery: Number(returned.cashRecovery),
            method: 'OTHER',
            eventDate: null,
            recordedAt: new Date(log.timestamp).toISOString(),
            recordedBy: log.user?.name || log.user?.username || 'System',
            itemsSummary: '',
            notes: '',
            transactionId: String(returned.transactionId ?? '') || null,
          });
        }
        return true;
      }
    }
    return false;
  }
  for (const log of logs) {
    if (appendReturn(log)) continue;
    const meta = parseSupplierLedgerMetadata(log.reason);
    if (!meta) continue;
    if (supplierId && meta.supplierId !== supplierId) continue;

    const recordedAt = log.timestamp instanceof Date ? log.timestamp.toISOString() : String(log.timestamp);
    const recordedBy = log.user?.name || log.user?.username || 'System';

    if (meta.kind === 'SUPPLIER_SUPPLY') {
      entries.push({
        id: log.id,
        entryId: meta.entryId || log.id,
        kind: 'SUPPLIER_SUPPLY',
        supplierId: meta.supplierId,
        supplierName: meta.supplierName,
        totalAmount: meta.totalAmount,
        amountPaid: meta.amountPaid,
        unpaidAmount: meta.unpaidAmount,
        previousBalance: meta.previousBalance,
        balanceAfter: meta.newBalance,
        method: meta.method,
        settlementMode: meta.settlementMode,
        eventDate: meta.supplyDate,
        recordedAt,
        recordedBy,
        itemsSummary: meta.itemsSummary,
        notes: meta.notes,
        transactionId: meta.transactionId,
      });
    } else {
      entries.push({
        id: log.id,
        entryId: meta.entryId || log.id,
        kind: 'SUPPLIER_PAYMENT',
        supplierId: meta.supplierId,
        supplierName: meta.supplierName,
        totalAmount: 0,
        amountPaid: meta.amountPaid,
        unpaidAmount: 0,
        previousBalance: meta.previousBalance,
        balanceAfter: meta.remainingBalance,
        method: meta.method,
        eventDate: meta.paymentDate,
        recordedAt,
        recordedBy,
        itemsSummary: '',
        notes: meta.notes,
        transactionId: null,
      });
    }
  }

  return entries;
}

export function computeSupplierSummaryFromEntries(
  entries: SupplierLedgerEntry[],
  currentBalance: number,
): SupplierSummaryTotals {
  let totalBilled = 0;
  let totalPaid = 0;
  let suppliesCount = 0;
  let paymentsCount = 0;

  for (const entry of entries) {
    if (entry.kind === 'SUPPLIER_SUPPLY') {
      totalBilled = roundCurrency(totalBilled + entry.totalAmount);
      totalPaid = roundCurrency(totalPaid + entry.amountPaid);
      suppliesCount += 1;
    } else if (entry.kind === 'SUPPLIER_RETURN') {
      totalBilled = roundCurrency(totalBilled - (entry.creditAmount ?? 0));
    } else {
      totalPaid = roundCurrency(totalPaid + entry.amountPaid);
      paymentsCount += 1;
    }
  }

  return {
    totalBilled,
    totalPaid,
    currentBalance: Math.max(0, roundCurrency(currentBalance)),
    suppliesCount,
    paymentsCount,
  };
}
