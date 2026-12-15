'use server';

import { getCurrentUser } from './permissions';
import { requireInvoiceAccess } from '@/lib/invoice-settlements';
import { archiveDates, maxInvoices } from '@/lib/invoice-archive';
import getPrisma from '@/lib/prisma';

export async function archiveInvoiceIds(from: string, to: string) {
  const actor = await getCurrentUser();
  await requireInvoiceAccess(actor?.id);
  const invoices = await getPrisma().invoice.findMany({
    where: { date: archiveDates(from, to) },
    select: { id: true },
    orderBy: { date: 'asc' },
    take: maxInvoices + 1,
  });
  return invoices.map(({ id }) => id);
}
