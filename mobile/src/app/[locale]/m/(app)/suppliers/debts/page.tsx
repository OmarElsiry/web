import { getSuppliersOverview } from '@/app/actions/suppliers';
import { SupplierDirectory } from '@/components/mobile/suppliers/SupplierScreens';

export default async function MobileSupplierPayablesPage() {
  const overview = await getSuppliersOverview().catch(() => null);
  return <SupplierDirectory overview={overview} payables />;
}
