export const PAYMENT_METHODS = ['CASH', 'INSTAPAY', 'TRANSFER', 'OTHER'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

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
