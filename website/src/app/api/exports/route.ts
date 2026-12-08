import { createObjectCsvStringifier } from 'csv-writer';
import { NextRequest, NextResponse } from 'next/server';
import { jsonErrorResponse, ValidationError } from '@/lib/errors';
import getPrisma from '@/lib/prisma';
import { checkApiRateLimit, requireApiAuth, sanitizeCsvCell } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const rate = checkApiRateLimit(req, 'api-exports');
  if (!rate.allowed) return rate.response;

  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const rawType = searchParams.get('type') || 'daily';
  if (rawType !== 'daily' && rawType !== 'monthly' && rawType !== 'all') {
    return jsonErrorResponse(new ValidationError('Query parameter "type" must be "daily", "monthly", or "all".'));
  }

  const now = new Date();
  const endDate = new Date(now);
  endDate.setHours(23, 59, 59, 999);

  let startDate: Date | undefined;
  if (rawType === 'monthly') {
    startDate = new Date(now.getFullYear(), now.getMonth(), 1);
  } else if (rawType === 'daily') {
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  }

  try {
    const prisma = getPrisma();
    // Explicit slim query — removed unused items/product join that previously wasted DB I/O
    const invoices = await prisma.invoice.findMany({
      where: startDate
        ? {
            date: { gte: startDate, lte: endDate },
          }
        : undefined,
      include: {
        customer: { select: { name: true } },
      },
      orderBy: { date: 'desc' },
    });

    const csvStringifier = createObjectCsvStringifier({
      header: [
        { id: 'id', title: 'INVOICE ID' },
        { id: 'date', title: 'DATE' },
        { id: 'customer', title: 'CUSTOMER' },
        { id: 'totalAmount', title: 'TOTAL AMOUNT' },
        { id: 'paymentMethod', title: 'PAYMENT METHOD' },
      ],
    });

    const records = invoices.map((inv) => ({
      id: sanitizeCsvCell(inv.id),
      date: new Date(inv.date).toISOString().split('T')[0],
      customer: sanitizeCsvCell(inv.customer?.name || inv.customerName || 'Walk-in'),
      totalAmount: Number(inv.totalAmount).toFixed(2),
      paymentMethod: sanitizeCsvCell(inv.paymentMethod),
    }));

    const csvString = `\uFEFF${csvStringifier.getHeaderString()}${csvStringifier.stringifyRecords(records)}`;

    return new NextResponse(csvString, {
      status: 200,
      headers: {
        ...rate.headers,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="sales_export_${rawType}_${now.toISOString().split('T')[0]}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return jsonErrorResponse(error);
  }
}
