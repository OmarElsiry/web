'use client';

import { useCallback, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { getSupplierDetail } from '@/app/actions/suppliers';
import { SupplierDetail } from '@/components/suppliers/SupplierDetail';
import { PaySupplierModal, RecordSupplyModal } from '@/components/suppliers/SupplierModals';
import { Link } from '@/i18n/routing';
import { useSupplierResource } from '@/components/suppliers/useSupplierResource';
import { useSupplierStockOptions } from '@/components/suppliers/useSupplierStockOptions';

export default function SupplierPage() {
  const { supplierId } = useParams<{ supplierId: string }>();
  const locale = useLocale();
  const isAr = locale === 'ar';
  const currency = isAr ? 'ج.م' : 'EGP';
  const load = useCallback(() => getSupplierDetail(supplierId), [supplierId]);
  const { data: detail, loadError, refresh } = useSupplierResource(load);
  const [activeForm, setActiveForm] = useState<'supply' | 'payment' | null>(null);
  const suppliers = useMemo(() => detail ? [detail.supplier] : [], [detail]);
  const { products, locations } = useSupplierStockOptions(activeForm === 'supply');

  function finish() {
    setActiveForm(null);
    refresh();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4" dir={isAr ? 'rtl' : 'ltr'}>
      {loadError && (
        <div role="alert" className="rounded-2xl border border-border bg-card p-4 text-sm">
          {isAr ? 'تعذر تحميل تفاصيل المورد.' : 'Could not load this supplier.'}{' '}
          <button type="button" onClick={refresh} className="font-bold text-primary underline">
            {isAr ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      )}
      {!loadError && detail === undefined && <p role="status">{isAr ? 'جاري التحميل…' : 'Loading…'}</p>}
      {detail === null && (
        <div className="rounded-2xl border border-border bg-card p-4 text-sm">
          <p>{isAr ? 'المورد غير موجود.' : 'Supplier not found.'}</p>
          <Link href="/suppliers" className="mt-2 inline-block font-bold text-primary underline">
            {isAr ? 'رجوع للموردين' : 'Back to suppliers'}
          </Link>
        </div>
      )}
      {detail?.supplier.id === supplierId && (
        <>
          <SupplierDetail
            detail={detail}
            isAr={isAr}
            locale={locale}
            currency={currency}
            onOpenSupply={() => setActiveForm('supply')}
            onOpenPayment={() => setActiveForm('payment')}
          />
          {activeForm === 'supply' && (
            <RecordSupplyModal
              isOpen
              isAr={isAr}
              locale={locale}
              currency={currency}
              suppliers={suppliers}
              initialSupplierId={supplierId}
              products={products}
              locations={locations}
              onClose={() => setActiveForm(null)}
              onSuccess={finish}
            />
          )}
          {activeForm === 'payment' && (
            <PaySupplierModal supplier={detail.supplier} isAr={isAr} locale={locale} currency={currency} onClose={() => setActiveForm(null)} onSuccess={finish} />
          )}
        </>
      )}
    </div>
  );
}
