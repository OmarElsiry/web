// Only application data belongs in this file. Authentication, request caches
// and user secrets must stay out of the export.
export const backupTables = [
  'User', 'Category', 'Product', 'Location', 'Inventory', 'Supplier', 'Transaction',
  'TransactionItem', 'CustomerGroup', 'Customer', 'Invoice', 'InvoiceItem', 'Refund',
  'RefundItem', 'Expense', 'AuditLog', 'zone_internal.changes', 'zone_internal.drawer',
  'zone_internal.refund_receipts', 'zone_internal.favorites',
] as const;

export function backupQuery(table: typeof backupTables[number]) {
  if (!backupTables.includes(table)) throw new Error('Unknown backup table');
  const source = table.startsWith('zone_internal.') ? table : `public."${table}"`;
  const columns = table === 'User' ? 'id, username, name, role, phone, address, permissions, "branchId", "baseSalary", "commissionRate", "createdAt", "updatedAt"' : '*';
  return `DECLARE backup_rows NO SCROLL CURSOR FOR SELECT row_to_json(r)::text AS row FROM (SELECT ${columns} FROM ${source}) r`;
}

export async function writeBackup(
  read: (table: typeof backupTables[number]) => AsyncIterable<string>,
  write: (chunk: string) => Promise<void>,
) {
  await write(`{"version":1,"exportedAt":"${new Date().toISOString()}","data":{`);
  for (const [index, table] of backupTables.entries()) {
    await write(`${index ? ',' : ''}"${table}":[`);
    let first = true;
    for await (const row of read(table)) {
      await write((first ? '' : ',') + row);
      first = false;
    }
    await write(']');
  }
  await write('}}');
}
