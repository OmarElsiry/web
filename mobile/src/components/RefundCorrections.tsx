'use client';

import { localizedText } from '@/lib/localized-text';
import { useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { getRefundReversals, getReplacementInvoice, reverseRefund } from '@/app/actions/refund-reversals';
import { formatEgp } from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';

type Refund = {
  id: string;
  totalAmount: number;
  debtApplied: number | null;
  invoiceId?: string | null;
  items: { id: string; quantity: number; condition: string; product?: { name: string } | null }[];
};
export type ReplacementInvoice = NonNullable<Awaited<ReturnType<typeof getReplacementInvoice>>>;
type History = Awaited<ReturnType<typeof getRefundReversals>>;

export function useRefundCorrections(refunds: Refund[]) {
  const [history, setHistory] = useState<History>(null);
  const [selected, setSelected] = useState<Refund | null>(null);
  const [saved, setSaved] = useState<Refund | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    getRefundReversals()
      .then((result) => {
        if (active) {
          setHistory(result);
          setUnavailable(false);
        }
      })
      .catch(() => {
        if (active) setUnavailable(true);
      });
    return () => {
      active = false;
    };
  }, [refunds, saved]);
  return { history, selected, setSelected, saved, setSaved, unavailable };
}

type Corrections = ReturnType<typeof useRefundCorrections>;

const errors: Record<string, [string, string]> = {
  history_changed: [
    'تغيرت الفاتورة أو الحساب أو حدث مرتجع لاحق. لا يمكن العكس بأمان.',
    'Invoice, account or return history changed. Reversal is blocked.',
  ],
  stock_changed: [
    'تغير المخزون أو بيانات الصنف بعد المرتجع. لا يمكن العكس بأمان.',
    'Stock or product details changed after this return. Reversal is blocked.',
  ],
  legacy_refund: [
    'سجل المخزن الأصلي غير متاح لهذا المرتجع القديم.',
    'The original warehouse record is unavailable for this earlier return.',
  ],
  refund_reversed: ['تم عكس هذا المرتجع من قبل. حدّث القائمة.', 'Already reversed. Refresh the list.'],
  forbidden: ['ليس لديك صلاحية عكس المرتجعات.', 'You do not have permission to reverse returns.'],
  review_required: ['راجع المبالغ وأدخل السبب.', 'Review the amounts and enter a reason.'],
  unknown: [
    'تعذر تأكيد الحفظ. أعد المحاولة بنفس الطلب أو راجع السجل.',
    'Save status unknown. Retry the same reversal or review history.',
  ],
};

function ReversalDialog({
  refund,
  close,
  onSuccess,
}: {
  refund: Refund;
  close: () => void;
  onSuccess: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const locale = useLocale();
  const ar = locale === 'ar';
  const [reason, setReason] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locked = busy || error === 'unknown';
  const confirmDiscard = useUnsavedChanges(!!reason || reviewed, locale);
  function cancel() {
    if (!busy && confirmDiscard()) close();
  }
  useEffect(() => {
    modal.current?.showModal();
  }, []);
  if (refund.debtApplied === null) return null;
  const debt = refund.debtApplied;

  async function save() {
    if (busy || !reason.trim() || !reviewed) return;
    setBusy(true);
    try {
      const result = await reverseRefund(refund.id, {
        total: refund.totalAmount,
        debtApplied: debt,
        reason,
        payoutReviewed: reviewed,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      mobileCache.invalidateTags([
        MOBILE_CACHE_TAGS.INVOICES,
        MOBILE_CACHE_TAGS.REFUNDS,
        MOBILE_CACHE_TAGS.PRODUCTS,
        MOBILE_CACHE_TAGS.INVENTORY,
        MOBILE_CACHE_TAGS.SALES,
        MOBILE_CACHE_TAGS.STOCKTAKE,
        MOBILE_CACHE_TAGS.MOVEMENTS,
        MOBILE_CACHE_TAGS.CUSTOMERS,
        MOBILE_CACHE_TAGS.DEBTS,
        MOBILE_CACHE_TAGS.DASHBOARD,
        MOBILE_CACHE_TAGS.PROFITS,
        MOBILE_CACHE_TAGS.ANALYTICS,
        MOBILE_CACHE_TAGS.LOGS,
        MOBILE_CACHE_TAGS.STAFF,
      ]);
      onSuccess();
    } catch {
      setError('unknown');
    } finally {
      setBusy(false);
    }
  }

  function handleDialogCancel(e: React.SyntheticEvent<HTMLDialogElement, Event>) {
    e.preventDefault();
    cancel();
  }
  function handleSetReason(e: React.ChangeEvent<HTMLTextAreaElement, HTMLTextAreaElement>) {
    return setReason(e.target.value);
  }
  function handleSetReviewed(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setReviewed(e.target.checked);
  }
  return (
    <dialog
      ref={modal}
      onCancel={handleDialogCancel}
      aria-labelledby="reverse-heading"
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md space-y-3 overflow-y-auto rounded-2xl border border-border bg-card p-5 text-sm text-foreground backdrop:bg-black/60"
    >
      <h2 id="reverse-heading" className="text-base font-bold">
        {ar ? 'مراجعة عكس مرتجع' : 'Review refund reversal'} #{refund.id.slice(0, 8)}
      </h2>
      <p>
        {ar
          ? 'سيتم سحب الكميات التالية من المخزن أو رصيد التالف.'
          : 'These quantities will be removed from warehouse or defective stock.'}
      </p>
      <ul>
        {refund.items.map((item) => (
          <li key={item.id}>
            {item.product?.name} × {item.quantity} ·{' '}
            {item.condition === 'NEW'
              ? localizedText(ar, 'المخزن', 'Warehouse')
              : localizedText(ar, 'تالف', 'Defective')}
          </li>
        ))}
      </ul>
      <p className="font-bold">
        {ar ? 'زيادة مديونية العميل' : 'Customer debt to restore'} {formatEgp(debt, locale)}
      </p>
      <p className="rounded-xl bg-amber-50 p-3 text-amber-950">
        {ar ? 'المبلغ السابق المطلوب ردّه للعميل' : 'Original reimbursement'}{' '}
        {formatEgp(refund.totalAmount - debt, locale)}.{' '}
        {ar
          ? 'لن يتم تحصيل أي مبلغ تلقائيًا. سجّل التصحيح كمرتجع جديد بعد العكس.'
          : 'No money is collected automatically. Enter any replacement as a new refund after reversal.'}
      </p>
      <label className="block font-semibold">
        {ar ? 'سبب العكس (مطلوب)' : 'Reason for reversal (required)'}
        <textarea
          required
          disabled={locked}
          value={reason}
          onChange={handleSetReason}
          maxLength={300}
          className="mt-1 block w-full rounded-xl border border-border bg-transparent p-2"
        />
      </label>
      <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-border p-3 has-checked:bg-primary/5">
        <input
          type="checkbox"
          checked={reviewed}
          disabled={locked}
          onChange={handleSetReviewed}
          className="mt-0.5 size-[22px] shrink-0 accent-primary"
        />
        {ar
          ? 'راجعت الدفعة الأصلية وسوّيت أي مبلغ تم صرفه.'
          : 'I checked the original payout and settled any cash already paid.'}
      </label>
      {error && (
        <p role="alert" className="text-red-700 dark:text-red-300">
          {(errors[error] ?? errors.unknown)[ar ? 0 : 1]}
        </p>
      )}
      {(!reason.trim() || !reviewed) && (
        <p role="status" className="text-sm font-semibold text-muted-foreground">
          {localizedText(ar, 'للتأكيد، اكتب السبب وحدد مربع مراجعة الدفعة.', 'Enter a reason and check the payout box to enable reversal.')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={cancel}
          className="min-h-11 flex-1 rounded-xl border border-border px-3"
        >
          {ar ? 'إلغاء' : 'Cancel'}
        </button>
        <button
          type="button"
          onClick={save}
          disabled={busy || !reviewed || !reason.trim()}
          className="min-h-[44px] flex-1 rounded-xl bg-red-700 px-3 font-bold text-white disabled:bg-neutral-200 disabled:text-neutral-600 dark:disabled:bg-neutral-800 dark:disabled:text-neutral-300 disabled:cursor-not-allowed"
        >
          {busy
            ? localizedText(ar, 'جاري الحفظ…', 'Saving…')
            : localizedText(ar, 'تأكيد العكس', 'Confirm reversal')}
        </button>
      </div>
    </dialog>
  );
}

export function RefundCorrections({
  state,
  onReversed,
  onReplace,
  onDirect,
}: {
  state: Corrections;
  onReversed: () => void;
  onReplace: (invoice: ReplacementInvoice) => void;
  onDirect?: () => void;
}) {
  const locale = useLocale();
  const ar = locale === 'ar';
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const { history, selected, saved } = state;

  async function replace() {
    if (!saved?.invoiceId) {
      state.setSaved(null);
      onDirect?.();
      return;
    }
    setLoading(true);
    try {
      const invoice = await getReplacementInvoice(saved.invoiceId);
      if (!invoice?.items.some((i) => i.refundableQuantity > 0)) {
        setFailed(true);
        return;
      }
      state.setSaved(null);
      onReplace(invoice);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  function handleStateSetSelected() {
    return state.setSelected(null);
  }
  function handleReversalDialogSuccess() {
    setFailed(false);
    state.setSaved(selected);
    state.setSelected(null);
    onReversed();
  }
  return (
    <>
      {state.unavailable && (
        <p role="alert">{ar ? 'تعذّر تحميل سجل العكس.' : 'Could not load reversal history.'}</p>
      )}
      {saved && (
        <div role="status" className="rounded-xl border border-border bg-card p-3 text-sm">
          <p>
            {ar
              ? 'تم عكس المرتجع وحفظ الأصل في السجل.'
              : 'Refund reversed. Original receipt preserved in history.'}
          </p>
          {(saved.invoiceId || onDirect) && (
            <button type="button" className="min-h-11 font-bold underline" disabled={loading} onClick={replace}>
              {ar ? 'تسجيل مرتجع بديل' : 'Enter replacement refund'}
            </button>
          )}
          {failed && (
            <p>
              {ar
                ? 'تعذّر فتح الفاتورة أو لا توجد كميات متاحة.'
                : 'Invoice unavailable or no refundable quantities remain.'}
            </p>
          )}
        </div>
      )}
      {!!history?.length && (
        <details className="rounded-xl border border-border bg-card p-3 text-xs">
          <summary className="cursor-pointer font-semibold">
            {ar ? 'سجل المرتجعات المعكوسة' : 'Reversed refund history'} ({history.length})
          </summary>
          {history.map((row) => (
            <article key={row.id} className="mt-2 space-y-1 break-words border-t border-border py-2">
              <p>
                #{row.id} · {new Date(row.reversedAt).toLocaleString(locale)} · {row.actor}
              </p>
              <p>
                {row.reason} · {formatEgp(row.receipt.totalAmount, locale)}
              </p>
              <p>
                {ar ? 'مديونية مستردة' : 'Debt restored'} {formatEgp(row.restoredDebt, locale)} ·
                {ar ? ' مبلغ الرد السابق' : ' Prior reimbursement'} {formatEgp(row.payout, locale)}
              </p>
              <p>
                {ar ? 'الأصل' : 'Original'} · {row.invoiceId} · {row.receipt.reason}
              </p>
              {row.items.map((line) => (
                <p key={line.id}>
                  {row.products?.[line.productId]?.name ?? line.productId} × {line.quantity} ·{' '}
                  {line.condition === 'NEW'
                    ? localizedText(ar, 'المخزن', 'Warehouse')
                    : localizedText(ar, 'تالف', 'Defective')}{' '}
                  · {formatEgp(line.unitPrice, locale)}
                </p>
              ))}
            </article>
          ))}
        </details>
      )}
      {selected && (
        <ReversalDialog refund={selected} close={handleStateSetSelected} onSuccess={handleReversalDialogSuccess} />
      )}
    </>
  );
}
