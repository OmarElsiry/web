'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Pencil, X } from 'lucide-react';
import { useLocale } from 'next-intl';
import { managePaymentCorrection } from '@/app/actions/payment-corrections';
import { getPaymentMethodLabel, normalizePaymentMethod, PAYMENT_METHODS, roundCurrency } from '@/lib/customer-payments';

type PaymentKind = 'customer' | 'supplier';
type PaymentQuote = Extract<Awaited<ReturnType<typeof managePaymentCorrection>>, { version: string }>;
type Props = {
  kind: PaymentKind;
  paymentId: string;
  onClose: () => void;
  onSaved: (result: { id: string; balance: number }, operation: 'edit' | 'cancel') => void;
};

const buttonClass = 'inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-secondary disabled:opacity-50';
const primaryClass = 'min-h-10 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50';
const dangerClass = 'min-h-10 rounded-lg bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50';
const fieldClass = 'min-h-11 min-w-0 rounded-lg border border-border bg-background p-2';
const balanceClass = 'grid grid-cols-2 gap-3 rounded-lg bg-secondary p-3 text-sm';
const warningClass = 'rounded-lg bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100';

const errorCopy: Record<string, [string, string]> = {
  forbidden: ['ما عندكش صلاحية لتصحيح الدفعة دي.', 'You do not have permission to correct this payment.'],
  payment_missing: ['الدفعة غير موجودة أو اتلغت.', 'This payment is unavailable or has been cancelled.'],
  payment_changed: ['الدفعة أو كشف الحساب اتغيّر. حمّل آخر بيانات قبل التأكيد.', 'The payment or account changed. Reload the latest details to continue.'],
  supplier_history_conflict: ['التعديل هيبوّظ تسلسل رصيد المورد. راجع الدفعات اللاحقة.', 'This change would invalidate later supplier balances.'],
  payment_history_conflict: ['التعديل هيبوّظ تسلسل الرصيد. راجع الحساب والدفعات اللاحقة.', 'This change would invalidate the account history.'],
  ledger_order_ambiguous: ['فيه حركات قديمة مسجلة في نفس اللحظة. لازم مراجعة ترتيبها.', 'Older entries share the same posting time and need review.'],
  ledger_changed: ['فيه عملية تانية على الحساب. حاول مرة تانية.', 'Another change is in progress. Try again.'],
  payment_dependency: ['التغيير هيأثر على دفعة لاحقة. راجع كشف الحساب الأول.', 'This change would affect a later payment. Review the account statement first.'],
  exceeds_balance: ['المبلغ أكبر من المستحق في كشف الحساب.', 'The amount exceeds the outstanding balance.'],
  invalid_payment: ['راجع مبلغ الدفعة وتاريخها وطريقة الدفع.', 'Check the amount, date and payment method.'],
};

const getErrorText = (key: string, isAr: boolean) =>
  (errorCopy[key] ?? ['تعذر تنفيذ طلب التصحيح. حاول مرة تانية.', 'Could not complete the correction. Try again.'])[isAr ? 0 : 1];

export function paymentCorrectionNotice(operation: 'edit' | 'cancel', isAr: boolean): string {
  if (operation === 'cancel') return isAr ? 'تم إلغاء الدفعة.' : 'Payment cancelled.';
  return isAr ? 'تم تصحيح الدفعة.' : 'Payment corrected.';
}

export function PaymentCorrectionButton({ onClick }: { onClick: () => void }) {
  const isAr = useLocale() === 'ar';
  return (
    <button type="button" className={buttonClass} onClick={onClick}>
      <Pencil aria-hidden size={14} />
      {isAr ? 'تصحيح الدفعة' : 'Correct payment'}
    </button>
  );
}

export function PaymentCorrectionDialog({ kind, paymentId, onClose, onSaved }: Props) {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const [quote, setQuote] = useState<PaymentQuote | null>(null);
  const [operation, setOperation] = useState<'edit' | 'cancel'>('edit');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('CASH');
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [reload, setReload] = useState(0);
  const saving = useRef(false);
  const formId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP' });
  const isCancellation = operation === 'cancel';
  const normalizedAmount = roundCurrency(Number(amount));
  const projectedBalance = quote
    ? roundCurrency(quote.balance + quote.amount - (isCancellation ? 0 : normalizedAmount))
    : 0;

  useEffect(() => {
    let active = true;
    void managePaymentCorrection(kind, paymentId).then((result) => {
      if (!active) return;
      if ('version' in result) {
        setQuote(result);
        setAmount(String(result.amount));
        setMethod(normalizePaymentMethod(result.method));
        setDate(result.date?.slice(0, 10) ?? '');
        setNotes(result.notes);
      } else {
        setError('error' in result ? result.error : 'payment_missing');
      }
    }).catch(() => { if (active) setError('save_failed'); });
    return () => { active = false; };
  }, [kind, paymentId, reload]);

  function reloadQuote() {
    setQuote(null);
    setError('');
    setReload((previous) => previous + 1);
  }

  function close() {
    if (!saving.current) onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quote || saving.current) return;

    setError('');
    saving.current = true;
    setPending(true);
    try {
      const result = await managePaymentCorrection(kind, paymentId, isCancellation
        ? { operation, version: quote.version }
        : { operation, version: quote.version, amount: normalizedAmount, method, date: date || null, notes });
      if ('error' in result) {
        setError(result.error);
      } else if ('version' in result) {
        setError('save_failed');
      } else {
        onSaved(result, operation);
      }
    } catch {
      setError('save_failed');
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  const title = isCancellation
    ? (isAr ? 'إلغاء الدفعة' : 'Cancel payment')
    : (isAr ? 'تصحيح الدفعة' : 'Correct payment');

  const body = (
    <form id={formId} onSubmit={submit} className="space-y-4">
      {!quote && !error && <p role="status">{isAr ? 'جارٍ تحميل الدفعة…' : 'Loading payment…'}</p>}
      {quote && (
        <>
          <p className="text-sm font-bold" dir="auto">{quote.partyName}</p>
          {isCancellation ? (
            <p className={warningClass}>
              {isAr
                ? `هيتم إلغاء قيد الدفعة بقيمة ${money.format(quote.amount)}. أي ردّ أو تحصيل للأموال يتم خارج النظام.`
                : `The ${money.format(quote.amount)} payment entry will be cancelled. Any refund or collection is handled outside the app.`}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                {isAr ? 'المبلغ (ج.م)' : 'Amount (EGP)'}
                <input
                  type="number" inputMode="decimal" min="0.01" max="1000000000000" step="0.01"
                  required value={amount} onChange={(event) => setAmount(event.target.value)}
                  disabled={pending} className={fieldClass}
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                {isAr ? 'طريقة الدفع' : 'Payment method'}
                <select value={method} onChange={(event) => setMethod(event.target.value)} disabled={pending} className={fieldClass}>
                  {PAYMENT_METHODS.map((value) => <option key={value} value={value}>{getPaymentMethodLabel(value, isAr)}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-medium sm:col-span-2">
                {isAr ? 'تاريخ الدفعة (اختياري)' : 'Payment date (optional)'}
                <input type="date" value={date} onChange={(event) => setDate(event.target.value)} disabled={pending} className={fieldClass} />
              </label>
              <label className="grid gap-1 text-sm font-medium sm:col-span-2">
                {isAr ? 'ملاحظات' : 'Notes'}
                <textarea rows={2} maxLength={300} value={notes} onChange={(event) => setNotes(event.target.value)} disabled={pending} className={fieldClass} />
              </label>
            </div>
          )}
          <dl className={balanceClass}>
            <div>
              <dt className="text-xs">{isAr ? 'المستحق الحالي' : 'Current balance'}</dt>
              <dd className="font-bold tabular-nums">{money.format(quote.balance)}</dd>
            </div>
            <div>
              <dt className="text-xs">{isAr ? 'المستحق بعد التصحيح' : 'Balance after correction'}</dt>
              <dd className="font-bold tabular-nums">{isCancellation || normalizedAmount > 0 ? money.format(projectedBalance) : '—'}</dd>
            </div>
          </dl>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">{getErrorText(error, isAr)}</p>
      )}
    </form>
  );

  const footer = (
    <div className="flex flex-wrap justify-end gap-2">
      {error === 'payment_changed' ? (
        <button type="button" className={buttonClass} onClick={reloadQuote} disabled={pending}>
          {isAr ? 'تحميل آخر البيانات' : 'Reload latest details'}
        </button>
      ) : quote && (
        <>
          <button
            type="button"
            className={buttonClass}
            disabled={pending}
            onClick={() => {
              setOperation(isCancellation ? 'edit' : 'cancel');
              setError('');
            }}
          >
            {isCancellation ? (isAr ? 'رجوع للتعديل' : 'Back to editing') : (isAr ? 'إلغاء الدفعة' : 'Cancel payment')}
          </button>
          <button type="submit" form={formId} className={isCancellation ? dangerClass : primaryClass} disabled={pending}>
            {pending ? (isAr ? 'جارٍ الحفظ…' : 'Saving…') : isCancellation
              ? (isAr ? 'تأكيد إلغاء الدفعة' : 'Confirm cancellation')
              : (isAr ? 'حفظ التصحيح' : 'Save correction')}
          </button>
        </>
      )}
      {!quote && <button type="button" className={buttonClass} onClick={close}>{isAr ? 'إغلاق' : 'Close'}</button>}
    </div>
  );

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      dir={isAr ? 'rtl' : 'ltr'}
      onCancel={(event) => { event.preventDefault(); close(); }}
      className="m-auto max-h-[88dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-border bg-card text-card-foreground shadow-xl backdrop:bg-black/50"
    >
      <header className="flex items-center justify-between gap-3 border-b border-border p-4">
        <h2 id={titleId} className="text-lg font-bold">{title}</h2>
        <button type="button" className={buttonClass} aria-label={isAr ? 'إغلاق' : 'Close'} onClick={close} disabled={pending}>
          <X aria-hidden size={16} />
        </button>
      </header>
      <div className="p-4">{body}</div>
      <footer className="border-t border-border p-4">{footer}</footer>
    </dialog>
  );
}
