export const PAYMENT_METHODS = ['CASH', 'INSTAPAY', 'TRANSFER', 'OTHER'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface CustomerPaymentMetadata {
  kind: 'CUSTOMER_PAYMENT';
  customerId: string;
  customerName: string;
  amount: number;
  previousBalance: number;
  remainingBalance: number;
  method: PaymentMethod;
  notes: string;
  eventDate?: string | null;
}

export interface CustomerPaymentRecord {
  id: string;
  customerId: string;
  customerName: string;
  amount: number;
  previousBalance: number;
  remainingBalance: number;
  method: PaymentMethod;
  notes: string;
  eventDate?: string | null;
  recordedAt: string;
  recordedBy: string;
}

export type PaymentValidationCode = 'NO_DEBT' | 'INVALID_AMOUNT' | 'EXCEEDS_BALANCE';

export type PaymentValidationResult =
  | {
      valid: true;
      normalizedAmount: number;
      previousBalance: number;
      remainingBalance: number;
      isFullSettlement: boolean;
      method: PaymentMethod;
      notes: string;
    }
  | {
      valid: false;
      code: PaymentValidationCode;
      errorAr: string;
      errorEn: string;
    };

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function normalizePaymentMethod(method?: string | null): PaymentMethod {
  const upper = (method || '').trim().toUpperCase();
  if ((PAYMENT_METHODS as readonly string[]).includes(upper)) {
    return upper as PaymentMethod;
  }
  return 'CASH';
}

export function getPaymentMethodLabel(method: PaymentMethod, isAr: boolean): string {
  switch (method) {
    case 'CASH':
      return isAr ? 'كاش (نقدي)' : 'Cash';
    case 'INSTAPAY':
      return isAr ? 'إنستا باي' : 'InstaPay';
    case 'TRANSFER':
      return isAr ? 'تحويل بنكي' : 'Bank Transfer';
    case 'OTHER':
      return isAr ? 'طريقة أخرى' : 'Other';
  }
}

export function calculatePaymentPreview(
  currentBalance: number,
  amount: number,
): {
  previousBalance: number;
  amount: number;
  remainingBalance: number;
  isFullSettlement: boolean;
} {
  const previousBalance = Math.max(0, roundCurrency(currentBalance));
  const safeAmount = Number.isFinite(amount) && amount > 0 ? roundCurrency(amount) : 0;
  const remainingBalance = Math.max(0, roundCurrency(previousBalance - safeAmount));
  return {
    previousBalance,
    amount: safeAmount,
    remainingBalance,
    isFullSettlement: previousBalance > 0 && safeAmount > 0 && remainingBalance === 0,
  };
}

export function validateCustomerPayment(input: {
  currentBalance: number;
  amount: number;
  method?: string | null;
  notes?: string | null;
}): PaymentValidationResult {
  const previousBalance = roundCurrency(input.currentBalance);
  if (!Number.isFinite(previousBalance) || previousBalance <= 0) {
    return {
      valid: false,
      code: 'NO_DEBT',
      errorAr: 'لا توجد مديونية مستحقة على هذا العميل حالياً.',
      errorEn: 'This customer currently has no outstanding balance.',
    };
  }

  const normalizedAmount = roundCurrency(input.amount);
  if (!Number.isFinite(input.amount) || normalizedAmount <= 0) {
    return {
      valid: false,
      code: 'INVALID_AMOUNT',
      errorAr: 'يرجى إدخال مبلغ دفعة صحيح أكبر من صفر.',
      errorEn: 'Please enter a valid payment amount greater than zero.',
    };
  }

  if (normalizedAmount > previousBalance) {
    return {
      valid: false,
      code: 'EXCEEDS_BALANCE',
      errorAr: `المبلغ المدخل (${normalizedAmount}) أكبر من المديونية الحالية (${previousBalance}).`,
      errorEn: `Payment amount (${normalizedAmount}) exceeds current balance (${previousBalance}).`,
    };
  }

  const remainingBalance = Math.max(0, roundCurrency(previousBalance - normalizedAmount));
  const method = normalizePaymentMethod(input.method);
  const notes = (input.notes || '').trim().slice(0, 300);

  return {
    valid: true,
    normalizedAmount,
    previousBalance,
    remainingBalance,
    isFullSettlement: remainingBalance === 0,
    method,
    notes,
  };
}

export function buildPaymentAuditDetails(meta: CustomerPaymentMetadata): string {
  const noteSuffix = meta.notes ? ` | ملاحظة: ${meta.notes}` : '';
  return `تسجيل دفعة من عميل: ${meta.customerName} | الدفعة: ${meta.amount} | المديونية: ${meta.previousBalance} → ${meta.remainingBalance} | ${meta.method}${noteSuffix}`;
}

export function serializePaymentMetadata(meta: CustomerPaymentMetadata): string {
  return JSON.stringify(meta);
}

export function parsePaymentMetadata(raw: string | null | undefined): CustomerPaymentMetadata | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return null;

  try {
    const parsed = JSON.parse(trimmed) as Partial<CustomerPaymentMetadata> & { paymentDate?: unknown };
    if (
      parsed.kind !== 'CUSTOMER_PAYMENT' ||
      typeof parsed.customerId !== 'string' ||
      !parsed.customerId ||
      typeof parsed.amount !== 'number' ||
      !Number.isFinite(parsed.amount) ||
      parsed.amount <= 0
    ) {
      return null;
    }

    const previousBalance =
      typeof parsed.previousBalance === 'number' && Number.isFinite(parsed.previousBalance)
        ? roundCurrency(parsed.previousBalance)
        : 0;
    const remainingBalance =
      typeof parsed.remainingBalance === 'number' && Number.isFinite(parsed.remainingBalance)
        ? roundCurrency(parsed.remainingBalance)
        : Math.max(0, roundCurrency(previousBalance - parsed.amount));

    return {
      kind: 'CUSTOMER_PAYMENT',
      customerId: parsed.customerId,
      customerName: typeof parsed.customerName === 'string' ? parsed.customerName : '',
      amount: roundCurrency(parsed.amount),
      previousBalance,
      remainingBalance,
      method: normalizePaymentMethod(parsed.method),
      notes: typeof parsed.notes === 'string' ? parsed.notes : '',
      ...(typeof parsed.paymentDate === 'string' ? { eventDate: parsed.paymentDate } : {}),
    };
  } catch {
    return null;
  }
}

export interface AuditLogPaymentRow {
  id: string;
  reason: string | null;
  timestamp: string | Date;
  user?: { name?: string | null; username?: string | null } | null;
}

export function extractCustomerPaymentsFromAuditLogs(
  logs: AuditLogPaymentRow[],
  customerId: string,
): CustomerPaymentRecord[] {
  const records: CustomerPaymentRecord[] = [];
  for (const log of logs) {
    const meta = parsePaymentMetadata(log.reason);
    if (!meta || meta.customerId !== customerId) continue;

    const recordedAt =
      log.timestamp instanceof Date ? log.timestamp.toISOString() : String(log.timestamp);
    records.push({
      id: log.id,
      customerId: meta.customerId,
      customerName: meta.customerName,
      amount: meta.amount,
      previousBalance: meta.previousBalance,
      remainingBalance: meta.remainingBalance,
      method: meta.method,
      notes: meta.notes,
      ...(meta.eventDate ? { eventDate: meta.eventDate } : {}),
      recordedAt,
      recordedBy: log.user?.name || log.user?.username || 'System',
    });
  }
  return records;
}
