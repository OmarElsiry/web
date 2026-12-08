import { getSupplierReceiptHistory, getSuppliersOverview } from '@/app/actions/suppliers';
import { SupplierReceipts } from '@/components/mobile/suppliers/SupplierScreens';

export default async function MobileSupplierReceiptsPage() {
  const [overview, receipts] = await Promise.all([
    getSuppliersOverview().catch(() => null),
    getSupplierReceiptHistory().catch(() => null),
  ]);
  return <SupplierReceipts overview={overview} receipts={receipts} />;
}
