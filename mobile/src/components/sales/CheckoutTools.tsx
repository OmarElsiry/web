'use client';

export { useFavorites } from '@/lib/use-favorites';
import { useState } from 'react';
import { Star } from 'lucide-react';
import { processSale } from '@/app/actions/sales';
import { formatEgp, type PaymentMethodType } from '@/lib/mobile-erp';
import { balanceReasons, cashChange, createSaleIntent, type SaleDraft } from '@/lib/sale-checkout';
import type { useInvoiceBalance } from '@/lib/use-invoice-balance';

type Balance = ReturnType<typeof useInvoiceBalance>;

const saleErrors: Record<string, [string, string]> = {
  sign_in: ['راجع تسجيل الدخول وأعد تحميل الصفحة.', 'Check your sign-in and reload the page.'],
  balance_changed: [
    'رصيد العميل اتغيّر. اختار العميل من جديد وراجع الرصيد.',
    'Balance changed. Reselect the customer and review the balance.',
  ],
  forbidden: ['ليس لديك صلاحية تسجيل المبيعات.', 'You do not have permission to record sales.'],
  insufficient_stock: [
    'المخزون غير كافٍ. راجع الكميات المتاحة.',
    'Insufficient stock. Check the quantities available.',
  ],
  invalid_order: ['راجع الأصناف والكميات والأسعار والدفع.', 'Check the products, quantities, prices and payment.'],
  walk_in_requires_full_payment: [
    'البيع بدون عميل يتطلب سداد كامل المبلغ.',
    'A sale without a customer requires full payment.',
  ],
  contact_missing: ['العميل المحدد لم يعد موجودًا.', 'The selected customer no longer exists.'],
  contact_exists: ['يوجد عميل بنفس الاسم والهاتف.', 'A customer with this name and phone already exists.'],
  request_conflict: [
    'راجع سجل الفواتير قبل أي محاولة أخرى.',
    'Check invoice history before attempting another sale.',
  ],
};

export function useSaleCheckout(locale: string, method: PaymentMethodType, paid: number, balance: Balance) {
  const isAr = locale.startsWith('ar');
  const [tender, setTender] = useState('');
  const [intent] = useState(createSaleIntent);
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const { valid, change } = cashChange(method, paid, tender);
  const needsReason = !!balance.correction && !balance.balanceReason;
  const invalid = !valid || needsReason || paid < 0;

  async function submit(draft: SaleDraft) {
    if (invalid) return;
    const request = intent.start(draft);
    if (!request) return;
    setSaving(true);
    setError('');
    const result = await processSale(request).catch(() => ({ success: false as const, error: 'uncertain' }));
    const unknown =
      !result.success &&
      (result.error === 'uncertain' ||
        (uncertain && ['sign_in', 'forbidden', 'request_conflict'].includes(result.error)));
    intent.finish(unknown);
    setSaving(false);
    setUncertain(unknown);
    if (result.success) return result.invoice;
    const message = saleErrors[result.error]?.[isAr ? 0 : 1] ?? '';
    if (!unknown) setError((isAr ? 'لم يتم حفظ الفاتورة. ' : 'Invoice was not saved. ') + message);
    else setError(message);
  }

  function reset() {
    setTender('');
    setError('');
  }

  return {
    submit,
    saving,
    uncertain,
    locked: saving || uncertain,
    invalid,
    error,
    isAr,
    tender,
    setTender,
    change,
    valid,
    paid,
    method,
    locale,
    reset,
  };
}

type Checkout = ReturnType<typeof useSaleCheckout>;

export function CheckoutStatus({ checkout, onRetry }: { checkout: Checkout; onRetry: () => void }) {
  const { isAr, saving, uncertain, error } = checkout;
  if (saving)
    return (
      <p role="status" className="text-sm font-semibold">
        {isAr ? 'جاري حفظ الفاتورة…' : 'Saving invoice…'}
      </p>
    );
  if (!error && !uncertain) return null;
  return (
    <div
      role="alert"
      dir={isAr ? 'rtl' : 'ltr'}
      className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-950"
    >
      {error && <p>{error}</p>}
      {uncertain && (
        <>
          <p>
            {isAr
              ? 'تعذر التأكد من حفظ الفاتورة. أعد المحاولة بنفس الطلب أو راجع سجل الفواتير قبل بدء بيع آخر.'
              : 'Save status unknown. Retry this same order or check invoice history before starting another sale.'}
          </p>
          <button type="button" onClick={onRetry} className="min-h-11 rounded-lg bg-amber-900 px-3 text-white">
            {isAr ? 'إعادة المحاولة بنفس الطلب' : 'Retry same order'}
          </button>
        </>
      )}
    </div>
  );
}

export function CashTender({ checkout, total }: { checkout: Checkout; total: number }) {
  const { isAr, method, tender, setTender, paid, valid, change, locale } = checkout;
  function handleSetTender(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setTender(e.target.value);
  }
  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-2 text-sm print:hidden">
      {paid < 0 && <p role="alert">{isAr ? 'المدفوع لا يمكن أن يكون سالبًا.' : 'Payment cannot be negative.'}</p>}
      {paid > total && (
        <p className="rounded-lg bg-amber-50 p-2 text-amber-950">
          {isAr
            ? 'المدفوع الزائد يخفض رصيد العميل. لحساب الباقي أدخل المبلغ المستلم في خانة النقد فقط.'
            : 'Excess paid reduces the customer balance. For change, enter the extra cash only in Cash received.'}
        </p>
      )}
      {method === 'CASH' && (
        <>
          <label className="block font-bold">
            {isAr ? 'النقد المستلم (اختياري)' : 'Cash received (optional)'}
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              dir="ltr"
              placeholder={isAr ? 'أدخل النقد لحساب الباقي' : 'Enter cash to calculate change'}
              value={tender}
              onChange={handleSetTender}
              aria-invalid={!valid}
              className="mt-1 block min-h-[44px] w-full rounded-xl border border-current/25 bg-transparent px-3 font-medium placeholder:font-normal"
            />
          </label>
          {!valid && (
            <p role="alert" className="text-red-800 dark:text-red-300">
              {isAr
                ? 'أدخل مبلغًا صحيحًا لا يقل عن المدفوع أو عدّل المدفوع.'
                : 'Enter cash at least equal to the payment, or adjust the payment.'}
            </p>
          )}
          {valid && (
            <p role="status" className="flex justify-between gap-2">
              {isAr ? 'الباقي للعميل' : 'Change due'} <strong>{formatEgp(change, locale)}</strong>
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function BalanceAdjustment({ balance, isAr }: { balance: Balance; isAr: boolean }) {
  if (!balance.correction) return null;
  function handleBalanceSetReason(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return balance.setReason(e.target.value as keyof typeof balanceReasons);
  }
  function handleBalanceSetDetails(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return balance.setDetails(e.target.value);
  }
  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 print:hidden"
    >
      <p>
        {isAr ? 'هيتعدل الرصيد السابق عند الحفظ' : 'Saving will change the opening balance'}{' '}
        <bdi dir="ltr">
          {balance.correction.expected} → {balance.previous}
        </bdi>
        <button type="button" className="mx-2 font-bold underline" onClick={balance.reset}>
          {isAr ? 'تراجع' : 'Undo'}
        </button>
      </p>
      <label className="block font-semibold">
        {isAr ? 'سبب تعديل الرصيد' : 'Reason for balance adjustment'}
        <select
          value={balance.reason}
          onChange={handleBalanceSetReason}
          className="mt-1 block min-h-11 w-full rounded-lg border border-amber-300 bg-white px-2 text-amber-950"
        >
          {Object.entries(balanceReasons).map(([key, label]) => (
            <option key={key} value={key}>
              {isAr ? label.ar : label.en}
            </option>
          ))}
        </select>
      </label>
      {balance.reason === 'other' && (
        <label className="block">
          {isAr ? 'اكتب السبب (مطلوب)' : 'Enter a reason (required)'}
          <input
            required
            maxLength={300}
            value={balance.details}
            onChange={handleBalanceSetDetails}
            className="mt-1 block min-h-11 w-full rounded-lg border border-amber-300 bg-white px-2 text-amber-950"
          />
        </label>
      )}
    </div>
  );
}

export function FavoriteButton({
  active,
  isAr,
  product,
  toggle,
}: {
  active: boolean;
  isAr: boolean;
  product: { id: string; name: string };
  toggle: (id: string) => void;
}) {
  function handleToggle() {
    return toggle(product.id);
  }
  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={active}
      aria-label={(isAr ? 'تحديد كمفضل ' : 'Mark as favorite ') + product.name}
      title={(isAr ? 'المفضلة ' : 'Favorite ') + product.name}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl hover:bg-amber-100 hover:text-amber-900 aria-pressed:text-amber-600"
    >
      <Star size={18} fill={active ? 'currentColor' : 'none'} />
    </button>
  );
}
