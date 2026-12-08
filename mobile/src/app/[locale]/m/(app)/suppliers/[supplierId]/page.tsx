import { getSupplierDetail } from '@/app/actions/suppliers';
import { SupplierStatement } from '@/components/mobile/suppliers/SupplierScreens';

export default async function MobileSupplierStatementPage({
  params,
}: {
  params: Promise<{ supplierId: string }>;
}) {
  const { supplierId } = await params;
  const detail = await getSupplierDetail(supplierId).catch(() => undefined);
  return <SupplierStatement detail={detail} />;
}
