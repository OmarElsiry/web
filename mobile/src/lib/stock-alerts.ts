export const DEFAULT_LOW_STOCK_THRESHOLD = 10;
export const MAX_LOW_STOCK_THRESHOLD = 2147483647;

export function validThreshold(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= MAX_LOW_STOCK_THRESHOLD;
}

export function isLowStock(item: { totalStock: number; lowStockThreshold: number; archivedAt?: Date | string | null }) {
  return !item.archivedAt && item.totalStock <= item.lowStockThreshold;
}
