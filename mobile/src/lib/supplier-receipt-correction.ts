import { z } from 'zod';

const price = z.number().min(0).max(1_000_000_000_000);

export const supplierReceiptCorrectionSchema = z.object({
  version: z.string().regex(/^[a-f0-9]{32}$/),
  name: z.string().trim().min(1).max(140),
  phone: z.string().trim().max(60),
  totalAmount: price.positive(),
  prices: z.array(z.object({
    productId: z.string().min(1).max(150),
    unitPrice: price.nullable(),
  }).strict()).max(50),
}).strict();

export type SupplierReceiptCorrection = z.infer<typeof supplierReceiptCorrectionSchema>;

export type SupplierReceiptSnapshot = {
  version: string;
  name: string;
  phone: string | null;
  date: string;
  totalAmount: number;
  amountPaid: number;
  items: { productId: string; name: string; sku: string; quantity: number; unitPrice: number | null }[];
};
