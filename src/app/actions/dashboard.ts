'use server';

import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { aggregateWeeklyNetSales } from '@/lib/dashboard-metrics';
import getPrisma from '@/lib/prisma';

export async function getDashboardStats() {
  const cacheKey = buildCacheKey({ namespace: 'dashboard:stats' });

  const { value } = await appCache.getOrSet(
    cacheKey,
    async () => {
      const prisma = getPrisma();

      const now = new Date();
      const startOfToday = new Date(now);
      startOfToday.setHours(0, 0, 0, 0);

      const sevenDaysAgo = new Date(startOfToday);
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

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
          where: { date: { gte: startOfToday } },
        }),
        prisma.refund.aggregate({
          _sum: { totalAmount: true },
          where: { createdAt: { gte: startOfToday } },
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
          where: { date: { gte: sevenDaysAgo } },
          select: { date: true, totalAmount: true },
        }),
        prisma.refund.findMany({
          where: { createdAt: { gte: sevenDaysAgo } },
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
    },
    {
      ttlMs: 30_000,
      tags: [CACHE_TAGS.DASHBOARD, CACHE_TAGS.INVOICES, CACHE_TAGS.INVENTORY, CACHE_TAGS.REFUNDS],
    },
  );

  return value;
}
