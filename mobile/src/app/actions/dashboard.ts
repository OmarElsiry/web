'use server';

import { addCairoCalendarDays, cairoReportDate, endOfCairoDate, startOfCairoDate } from '@/lib/cairo-report-date';
import { aggregateWeeklyNetSales } from '@/lib/dashboard-metrics';
import getPrisma from '@/lib/prisma';

export async function getDashboardStats() {
  const prisma = getPrisma();

  const now = new Date();
  const today = cairoReportDate(now);
  const startOfToday = startOfCairoDate(today);
  const endOfToday = endOfCairoDate(today);
  const sevenDaysAgo = startOfCairoDate(addCairoCalendarDays(today, -6));

  const [
    totalRevenue,
    totalRefunds,
    inventoryCount,
    salesToday,
    refundsToday,
    recentSales,
    activeVehicles,
    weeklyInvoices,
    weeklyRefunds,
  ] = await Promise.all([
    prisma.invoice.aggregate({ _sum: { totalAmount: true } }),
    prisma.refund.aggregate({ _sum: { totalAmount: true } }),
    prisma.inventory.aggregate({ _sum: { quantity: true } }),
    prisma.invoice.aggregate({
      _sum: { totalAmount: true },
      where: { date: { gte: startOfToday, lt: endOfToday } },
    }),
    prisma.refund.aggregate({
      _sum: { totalAmount: true },
      where: { createdAt: { gte: startOfToday, lt: endOfToday } },
    }),
    prisma.invoice.findMany({
      take: 5,
      orderBy: { date: 'desc' },
      select: {
        id: true,
        date: true,
        totalAmount: true,
        paymentMethod: true,
        customerName: true,
        user: { select: { name: true, username: true } },
        items: { select: { id: true, quantity: true } },
      },
    }),
    prisma.location.count({ where: { type: 'VEHICLE' } }),
    prisma.invoice.findMany({
      where: { date: { gte: sevenDaysAgo, lt: endOfToday } },
      select: { date: true, totalAmount: true },
    }),
    prisma.refund.findMany({
      where: { createdAt: { gte: sevenDaysAgo, lt: endOfToday } },
      select: { createdAt: true, totalAmount: true },
    }),
  ]);

  const weeklyFormatted = aggregateWeeklyNetSales(
    weeklyInvoices.map((i) => ({ date: i.date, totalAmount: Number(i.totalAmount) })),
    weeklyRefunds.map((r) => ({ date: r.createdAt, totalAmount: Number(r.totalAmount) })),
    now,
  ).map(({ day, amount }) => ({ day, amount }));

  return {
    revenue:
      Number(totalRevenue._sum.totalAmount || 0) - Number(totalRefunds._sum.totalAmount || 0),
    activeInventory: inventoryCount._sum.quantity || 0,
    salesToday:
      Number(salesToday._sum.totalAmount || 0) - Number(refundsToday._sum.totalAmount || 0),
    recentSales: recentSales.map((inv) => ({
      ...inv,
      totalAmount: Number(inv.totalAmount),
      items: inv.items,
    })),
    activeVehicles,
    weeklyData: weeklyFormatted,
  };
}
