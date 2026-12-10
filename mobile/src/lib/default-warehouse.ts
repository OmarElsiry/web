import type { Prisma } from '@/generated/client';
import { getDatabaseTransportMode } from './prisma';

export function findDefaultWarehouse(database: Prisma.TransactionClient) {
  return database.location.findFirst({
    where: { type: 'WAREHOUSE' },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true },
  });
}

export async function ensureDefaultWarehouse(database: Prisma.TransactionClient) {
  const warehouse = await findDefaultWarehouse(database);
  if (warehouse) return warehouse;

  if (getDatabaseTransportMode() === 'postgres-pg') {
    // Coordinate the first warehouse with supplier receipts after an empty setup.
    await database.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('supplier-receipt-main-warehouse', 0))`;
    const concurrentWarehouse = await findDefaultWarehouse(database);
    if (concurrentWarehouse) return concurrentWarehouse;
  }

  return database.location.create({ data: { name: 'Main Warehouse', type: 'WAREHOUSE' } });
}
