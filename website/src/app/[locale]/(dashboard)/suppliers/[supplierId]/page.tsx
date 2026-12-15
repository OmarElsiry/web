'use client';

import { AccountLedger } from '@/components/AccountLedger';
import { useCallback, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { getSupplierDetail } from '@/app/actions/suppliers';
import { OrderEditing } from '@/components/orders/OrderEditing';
import { PaymentCorrectionDialog, paymentCorrectionNotice } from '@/components/payments/PaymentCorrectionDialog';
import { SupplierDetail } from '@/components/suppliers/SupplierDetail';
import { PaySupplierModal, RecordSupplyModal } from '@/components/suppliers/SupplierModals';
import { Link } from '@/i18n/routing';
import { useSupplierResource } from '@/components/suppliers/useSupplierResource';

export default function SupplierPage() {
  const { supplierId } = useParams<{ supplierId: string }>();
  const locale = useLocale();
  const isAr = locale === 'ar';
  const currency = isAr ? 'ج.م' : 'EGP';
  const load = useCallback(() => getSupplierDetail(supplierId), [supplierId]);
  const { data: detail, loadError, refresh } = useSupplierResource(load);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [correctingPaymentId, setCorrectingPaymentId] = useState<string | null>(null);
  const [paymentNotice, setPaymentNotice] = useState('');
  const [activeForm, setActiveForm] = useState<'supply' | 'payment' | null>(null);
  const suppliers = useMemo(() => (detail ? [detail.supplier] : []), [detail]);

  function finish() {
    setActiveForm(null);
    refresh();
  }

  function handleSetEditingOrderId() {
    return setEditingOrderId(null);
  }
  function handleSetActiveForm() {
    return setActiveForm('supply');
  }
  function handleSetActiveForm2() {
    return setActiveForm('payment');
  }
  function handleSetCorrectingPaymentId() {
    return setCorrectingPaymentId(null);
  }
  function handlePaymentCorrectionDialogSaved(_: { id: string; balance: number }, operation: 'edit' | 'cancel') {
    setCorrectingPaymentId(null);
    setPaymentNotice(paymentCorrectionNotice(operation, isAr));
    refresh();
  }
  function handleSetActiveForm3() {
    return setActiveForm(null);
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
          <OrderEditing
            key={supplierId}
            kind="supplier"
            supplierId={supplierId}
            orderId={editingOrderId}
            onClose={handleSetEditingOrderId}
            onChanged={refresh}
          />
          {paymentNotice && (
            <p role="status" className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              {paymentNotice}
            </p>
          )}
          <AccountLedger
            key={supplierId}
            kind="supplier"
            id={supplierId}
            balance={detail.supplier.balance}
            onChange={refresh}
          />
          <SupplierDetail
            detail={detail}
            isAr={isAr}
            locale={locale}
            currency={currency}
            onEditReceipt={setEditingOrderId}
            onCorrectPayment={setCorrectingPaymentId}
            onOpenSupply={handleSetActiveForm}
            onOpenPayment={handleSetActiveForm2}
          />
          {correctingPaymentId && (
            <PaymentCorrectionDialog
              key={correctingPaymentId}
              kind="supplier"
              paymentId={correctingPaymentId}
              onClose={handleSetCorrectingPaymentId}
              onSaved={handlePaymentCorrectionDialogSaved}
            />
          )}
          {activeForm === 'supply' && (
            <RecordSupplyModal
              isOpen
              isAr={isAr}
              locale={locale}
              currency={currency}
              suppliers={suppliers}
              initialSupplierId={supplierId}
              onClose={handleSetActiveForm3}
              onSuccess={finish}
            />
          )}
          {activeForm === 'payment' && (
            <PaySupplierModal
              supplier={detail.supplier}
              isAr={isAr}
              locale={locale}
              currency={currency}
              onClose={handleSetActiveForm3}
              onSuccess={finish}
            />
          )}
        </>
      )}
    </div>
  );
}
