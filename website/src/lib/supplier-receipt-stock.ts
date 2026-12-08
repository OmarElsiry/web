import { z } from 'zod';

export const MAX_RECEIPT_STOCK_LINES = 50;

const requiredId = z.string().trim().min(1).max(150);
const price = z.number().min(0).max(1_000_000_000_000);
const quantity = z.number().int().positive().max(2_147_483_647);
const newProduct = z.object({
  name: z.string().trim().min(1).max(200),
  sku: z.string().trim().min(1).max(80),
  categoryId: requiredId.optional(),
  newCategoryName: z.string().trim().min(1).max(120).optional(),
  costPrice: price,
  baseSellingPrice: price,
}).refine((product) => Boolean(product.categoryId) !== Boolean(product.newCategoryName));

export const supplierReceiptStockSchema = z.object({
  locationId: requiredId.nullable(),
  items: z.array(z.union([
    z.object({ productId: requiredId, quantity }).strict(),
    z.object({ newProduct, quantity }).strict(),
  ])).min(1).max(MAX_RECEIPT_STOCK_LINES),
});

export type SupplierReceiptStock = z.input<typeof supplierReceiptStockSchema>;

export function readSupplierReceiptStock(fields: FormData): SupplierReceiptStock | undefined {
  if (!fields.has('linkStock')) return undefined;
  const getText = (name: string) => String(fields.get(name) ?? '').trim();

  return {
    locationId: getText('stock.locationId') || null,
    items: fields.getAll('stock.row').map((rowId) => {
      const read = (field: string) => getText(`stock.${rowId}.${field}`);
      const quantity = Number(read('quantity'));
      const productId = read('productId');
      if (productId) return { productId, quantity };

      return {
        quantity,
        newProduct: {
          name: read('name'),
          sku: read('sku'),
          categoryId: read('categoryId') || undefined,
          newCategoryName: read('newCategoryName') || undefined,
          costPrice: Number(read('costPrice') || NaN),
          baseSellingPrice: Number(read('baseSellingPrice') || NaN),
        },
      };
    }),
  };
}
