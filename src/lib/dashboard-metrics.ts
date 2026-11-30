export interface DatedAmount {
  date: Date | string;
  totalAmount: number | string | { toNumber?: () => number };
}

export interface DailySalesPoint {
  day: string;
  dateKey: string;
  amount: number;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function toLocalDateKey(input: Date | string): string {
  const d = input instanceof Date ? input : new Date(input);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function toNumericAmount(val: DatedAmount['totalAmount']): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const n = Number(val);
    return Number.isFinite(n) ? n : 0;
  }
  if (val && typeof val === 'object' && typeof val.toNumber === 'function') {
    const n = val.toNumber();
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

/**
 * Aggregates 7 days of net sales (invoices minus refunds) in O(N) memory from two
 * single range queries, eliminating 14 sequential N+1 daily aggregate queries.
 */
export function aggregateWeeklyNetSales(
  invoices: readonly DatedAmount[],
  refunds: readonly DatedAmount[],
  referenceNow = new Date(),
): DailySalesPoint[] {
  const invoiceTotals = new Map<string, number>();
  for (const inv of invoices) {
    const key = toLocalDateKey(inv.date);
    invoiceTotals.set(key, (invoiceTotals.get(key) ?? 0) + toNumericAmount(inv.totalAmount));
  }

  const refundTotals = new Map<string, number>();
  for (const ref of refunds) {
    const key = toLocalDateKey(ref.date);
    refundTotals.set(key, (refundTotals.get(key) ?? 0) + toNumericAmount(ref.totalAmount));
  }

  const points: DailySalesPoint[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(referenceNow);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = toLocalDateKey(d);
    const net = (invoiceTotals.get(key) ?? 0) - (refundTotals.get(key) ?? 0);
    points.push({
      day: DAY_NAMES[d.getDay()],
      dateKey: key,
      amount: Math.round(net * 100) / 100,
    });
  }

  return points;
}
