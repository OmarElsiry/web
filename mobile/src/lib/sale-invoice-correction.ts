import { z } from 'zod';

export const saleInvoiceCorrectionSchema = z.object({
  version: z.string().regex(/^[a-f0-9]{32}$/),
  name: z.string().trim().max(200),
  phone: z.string().trim().max(60),
  prices: z.array(z.object({
    itemId: z.string().min(1).max(150),
    unitPrice: z.number().min(0).max(1_000_000_000_000),
  }).strict()).max(500),
}).strict();

export type SaleInvoiceSnapshot = {
  version: string;
  name: string | null;
  phone: string | null;
  date: string;
  totalAmount: number;
  amountPaid: number;
  linkedCustomer: boolean;
  items: { id: string; name: string; sku: string; quantity: number; unitPrice: number; subtotal: number }[];
};
