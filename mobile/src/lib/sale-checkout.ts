import { roundMoney, type PaymentMethodType } from './mobile-erp';

export type SaleDraft = {
  sellerId?: string;
  items: { productId: string; quantity: number; unitPrice: number }[];
  method: PaymentMethodType;
  customerId?: string;
  buyer?: { customerName?: string; customerPhone?: string; customerAddress?: string };
  amountPaid: number;
  balanceCorrection?: { expected: number; value: number };
  balanceReason?: string;
};

export type SaleRequest = SaleDraft & { requestId: string };

// Keep the exact submitted values (including actor) for an uncertain retry.
// This also closes the gap before React renders the disabled submit button.
export function createSaleIntent() {
  let pending: SaleRequest | undefined;
  let busy = false;
  return {
    start(draft: SaleDraft) {
      if (busy) return;
      pending ??= { ...draft, requestId: crypto.randomUUID() };
      busy = true;
      return pending;
    },
    finish(uncertain: boolean) {
      busy = false;
      if (!uncertain) pending = undefined;
    },
  };
}

export function cashChange(method: PaymentMethodType, paid: number, tender: string) {
  if (method !== 'CASH' || !tender.trim()) return { change: 0, valid: true };
  const received = Number(tender);
  const change = roundMoney(received - paid);
  const valid = Number.isFinite(received) && received >= 0 && roundMoney(received) === received && change >= 0;
  return { change, valid };
}

export const balanceReasons = {
  correction: { ar: 'تصحيح رصيد سابق', en: 'Opening balance correction' },
  settlement: { ar: 'تسوية مع العميل', en: 'Customer settlement' },
  discount: { ar: 'خصم متفق عليه', en: 'Agreed discount' },
  other: { ar: 'سبب آخر', en: 'Other' },
};

export function adjustmentReason(reason: keyof typeof balanceReasons, details: string, isAr: boolean) {
  if (reason === 'other') return details.trim();
  return balanceReasons[reason][isAr ? 'ar' : 'en'];
}

export function readFavorites(value: string | null) {
  try {
    const ids: unknown = JSON.parse(value ?? '[]');
    return new Set<string>(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set<string>();
  }
}
