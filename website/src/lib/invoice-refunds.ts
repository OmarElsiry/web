import { roundCurrency } from './customer-payments';

interface SoldLine {
  id: string;
  productId: string;
  quantity: number;
}

interface ReturnedLine {
  invoiceItemId: string | null;
  productId: string;
  quantity: number;
}

export function calculateRefundableQuantities(lines: SoldLine[], refunds: ReturnedLine[]) {
  const byLine = new Map<string, number>();
  const legacy = new Map<string, number>();
  for (const refund of refunds) {
    if (refund.invoiceItemId) {
      byLine.set(refund.invoiceItemId, (byLine.get(refund.invoiceItemId) ?? 0) + refund.quantity);
    } else {
      legacy.set(refund.productId, (legacy.get(refund.productId) ?? 0) + refund.quantity);
    }
  }

  const remaining = new Map<string, number>();
  const ordered = [...lines].sort((left, right) => {
    if (left.id === right.id) return 0;
    return left.id < right.id ? -1 : 1;
  });
  for (const line of ordered) {
    const available = Math.max(0, line.quantity - (byLine.get(line.id) ?? 0));
    const legacyQuantity = legacy.get(line.productId) ?? 0;
    remaining.set(line.id, Math.max(0, available - legacyQuantity));
    legacy.set(line.productId, Math.max(0, legacyQuantity - available));
  }
  return remaining;
}

export function getQuotedRefundAmount(unitPrice: number, quantity: number, previouslyReturned = 0) {
  return roundCurrency(
    roundCurrency(unitPrice * (previouslyReturned + quantity)) - roundCurrency(unitPrice * previouslyReturned),
  );
}
