import { z } from 'zod';

export type OrderKind = 'sale' | 'supplier';

const currency = z.number().min(0).max(1_000_000_000_000);
const item = z.object({
  productId: z.string().min(1).max(150),
  quantity: z.number().int().positive().max(2_147_483_647),
  unitPrice: currency.nullable(),
});

const fields = {
  name: z.string().trim().max(200),
  phone: z.string().trim().max(60),
  address: z.string().trim().max(300),
  amountPaid: currency,
};

export const saleDraftSchema = z.object({
  ...fields,
  method: z.enum(['CASH', 'CREDIT', 'INSTAPAY']),
  items: z.array(item.extend({ unitPrice: currency })).min(1).max(500),
});

export const supplierDraftSchema = z.object({
  ...fields,
  method: z.enum(['CASH', 'INSTAPAY', 'TRANSFER', 'OTHER']),
  locationId: z.string().min(1).max(150).nullable(),
  items: z.array(item).max(50),
  totalAmount: currency.positive(),
  itemsSummary: z.string().trim().max(1000),
  notes: z.string().trim().max(1000),
});

export type OrderDraft = {
  date: string;
  supplyDate?: string | null;
  name: string | null;
  phone: string | null;
  address: string | null;
  method: string;
  totalAmount: number;
  amountPaid: number;
  locationId?: string | null;
  itemsSummary?: string;
  notes?: string;
  items: z.infer<typeof item>[];
};

export type OrderEditorOptions = {
  products: { id: string; name: string; sku: string; baseSellingPrice: number }[];
  locations: { id: string; name: string; type: 'WAREHOUSE' | 'VEHICLE' }[];
};
