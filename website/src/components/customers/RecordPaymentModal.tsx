'use client';

import { localizedText } from '@/lib/localized-text';
import { Modal } from '@/components/ui/Modal';
import { useState, useCallback, useMemo } from 'react';
import { X, Banknote, AlertCircle, CheckCircle2, Loader2, ArrowDownRight, Wallet } from 'lucide-react';
import clsx from 'clsx';
import { runPayment } from '@/app/actions/ledger-payment';
import { useIntent } from '@/lib/use-intent';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import {
  PAYMENT_METHODS,
  calculatePaymentPreview,
  getPaymentMethodLabel,
  roundCurrency,
  validateCustomerPayment,
  type PaymentMethod,
} from '@/lib/customer-payments';

export interface PaymentTargetCustomer {
  id: string;
  name: string;
  balance: number;
}

interface RecordPaymentModalProps {
  customer: PaymentTargetCustomer;
  locale: string;
  currency: string;
  onClose: () => void;
  onSuccess: (result: {
    customerId: string;
    previousBalance: number;
    amountPaid: number;
    remainingBalance: number;
  }) => void;
}

function formatRemainingPreview(
  remainingBalance: number,
  isFullSettlement: boolean,
  locale: string,
  currency: string,
  isAr: boolean,
): string {
  if (isFullSettlement) {
    return isAr ? `0 ${currency} (خالص)` : `0 ${currency} (Settled)`;
  }
  return `${remainingBalance.toLocaleString(locale)} ${currency}`;
}

function PaymentSuccessView({
  customerName,
  amountPaid,
  remainingBalance,
  locale,
  currency,
  isAr,
  onClose,
}: {
  customerName: string;
  amountPaid: number;
  remainingBalance: number;
  locale: string;
  currency: string;
  isAr: boolean;
  onClose: () => void;
}) {
  return (
    <div className="p-6 text-center space-y-4">
      <div className="h-12 w-12 mx-auto rounded-2xl bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 flex items-center justify-center">
        <CheckCircle2 size={26} />
      </div>
      <div className="space-y-1">
        <h4 className="text-base font-extrabold text-foreground">
          {isAr ? 'تم تسجيل الدفعة بنجاح' : 'Payment Recorded Successfully'}
        </h4>
        <p className="text-xs text-muted-foreground">
          {isAr
            ? `تم خصم ${amountPaid.toLocaleString(locale)} ${currency} من مديونية ${customerName}`
            : `Deducted ${amountPaid.toLocaleString(locale)} ${currency} from ${customerName}'s balance`}
        </p>
      </div>
      <div className="rounded-xl bg-secondary/40 border border-border p-3.5 flex items-center justify-between text-sm">
        <span className="text-muted-foreground font-semibold">
          {isAr ? 'المديونية المتبقية الآن' : 'Remaining Balance'}
        </span>
        <span
          data-testid="payment-success-remaining"
          className={clsx(
            'font-extrabold m3-num text-base',
            remainingBalance > 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-800 dark:text-emerald-400',
          )}
        >
          {remainingBalance.toLocaleString(locale)} {currency}
        </span>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="w-full h-10 rounded-xl bg-primary text-primary-foreground font-bold text-sm hover:bg-primary/90 transition-colors"
      >
        {isAr ? 'تم' : 'Done'}
      </button>
    </div>
  );
}

function BalancePreviewCard({
  currentBalance,
  preview,
  locale,
  currency,
  isAr,
}: {
  currentBalance: number;
  preview: ReturnType<typeof calculatePaymentPreview>;
  locale: string;
  currency: string;
  isAr: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-secondary/30 p-3.5 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground font-semibold">
          {isAr ? 'المديونية الحالية' : 'Current Balance'}
        </span>
        <span className="font-extrabold text-red-700 dark:text-red-400 m3-num text-sm">
          {currentBalance.toLocaleString(locale)} {currency}
        </span>
      </div>

      {preview.amount > 0 && (
        <>
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground font-semibold flex items-center gap-1">
              <ArrowDownRight size={13} className="text-emerald-800" />
              {isAr ? 'الدفعة المسجلة' : 'Payment Amount'}
            </span>
            <span className="font-bold text-emerald-800 dark:text-emerald-400 m3-num">
              - {preview.amount.toLocaleString(locale)} {currency}
            </span>
          </div>
          <div className="pt-2 border-t border-border flex items-center justify-between">
            <span className="text-xs font-bold text-foreground">
              {isAr ? 'المديونية المتبقية بعد الدفعة' : 'Remaining After Payment'}
            </span>
            <span
              data-testid="payment-preview-remaining"
              className={clsx(
                'font-extrabold text-base m3-num',
                preview.isFullSettlement ? 'text-emerald-800 dark:text-emerald-400' : 'text-foreground',
              )}
            >
              {formatRemainingPreview(preview.remainingBalance, preview.isFullSettlement, locale, currency, isAr)}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function PaymentMethodSelector({
  method,
  isAr,
  onSelect,
}: {
  method: PaymentMethod;
  isAr: boolean;
  onSelect: (m: PaymentMethod) => void;
}) {
  return (
    <div className="space-y-1.5">
      <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
        <Wallet size={13} className="text-primary" />
        {isAr ? 'طريقة الدفع' : 'Payment Method'}
      </span>
      <div className="grid grid-cols-2 gap-2">
        {PAYMENT_METHODS.map((m) => {
          function handleOnSelect() {
            return onSelect(m);
          }
          return (
            <button
              key={m}
              type="button"
              aria-pressed={method === m}
              onClick={handleOnSelect}
              className={clsx(
                'min-h-[44px] px-3 rounded-xl border text-sm font-bold transition-colors text-center',
                method === m
                  ? 'bg-emerald-500/12 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                  : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-secondary/60',
              )}
            >
              {getPaymentMethodLabel(m, isAr)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PaymentFormBody({
  currentBalance,
  preview,
  inlineError,
  amountInput,
  method,
  notes,
  canSubmit,
  submitting,
  locale,
  currency,
  isAr,
  onQuickFill,
  onAmountChange,
  onMethodSelect,
  onNotesChange,
  onClose,
  onSubmit,
}: {
  currentBalance: number;
  preview: ReturnType<typeof calculatePaymentPreview>;
  inlineError: string | null;
  amountInput: string;
  method: PaymentMethod;
  notes: string;
  canSubmit: boolean;
  submitting: boolean;
  locale: string;
  currency: string;
  isAr: boolean;
  onQuickFill: (ratio: number) => void;
  onAmountChange: (val: string) => void;
  onMethodSelect: (m: PaymentMethod) => void;
  onNotesChange: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  const handleFill25 = useCallback(() => onQuickFill(0.25), [onQuickFill]);
  const handleFill50 = useCallback(() => onQuickFill(0.5), [onQuickFill]);
  const handleFillFull = useCallback(() => onQuickFill(1), [onQuickFill]);
  const handleAmountInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => onAmountChange(e.target.value),
    [onAmountChange],
  );
  const handleNotesInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => onNotesChange(e.target.value),
    [onNotesChange],
  );

  return (
    <form onSubmit={onSubmit} className="flex min-h-0 flex-col">
      <div className="min-h-0 overflow-y-auto p-5 space-y-4">
        <BalancePreviewCard
          currentBalance={currentBalance}
          preview={preview}
          locale={locale}
          currency={currency}
          isAr={isAr}
        />

        {inlineError && (
          <div
            role="alert"
            className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-700 dark:text-red-400 text-sm font-semibold flex items-center gap-2"
          >
            <AlertCircle size={15} className="shrink-0" />
            <span>{inlineError}</span>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="customer-payment-amount" className="text-sm font-bold text-foreground">
              {isAr ? 'مبلغ الدفعة' : 'Payment Amount'} ({currency})
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleFill25}
                className="min-h-[44px] min-w-[48px] px-3 rounded-xl bg-secondary hover:bg-primary/10 hover:text-primary text-sm font-bold transition-colors"
              >
                25%
              </button>
              <button
                type="button"
                onClick={handleFill50}
                className="min-h-[44px] min-w-[48px] px-3 rounded-xl bg-secondary hover:bg-primary/10 hover:text-primary text-sm font-bold transition-colors"
              >
                50%
              </button>
              <button
                type="button"
                onClick={handleFillFull}
                className="min-h-[44px] min-w-[48px] px-3 rounded-xl bg-secondary hover:bg-primary/10 hover:text-primary text-sm font-bold transition-colors"
              >
                {isAr ? 'املأ المبلغ بالكامل' : 'Fill full amount'}
              </button>
            </div>
          </div>
          <input
            id="customer-payment-amount"
            data-testid="payment-amount-input"
            type="number"
            inputMode="decimal"
            step="any"
            min="0.01"
            max={currentBalance}
            placeholder={isAr ? 'مثال: 200' : 'e.g. 200'}
            value={amountInput}
            onChange={handleAmountInput}
            data-initial-focus
            className="w-full h-11 px-3.5 bg-background border border-border rounded-xl text-base font-extrabold text-foreground outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 transition-colors m3-num"
          />
        </div>

        <PaymentMethodSelector method={method} isAr={isAr} onSelect={onMethodSelect} />

        <div className="space-y-1.5">
          <label htmlFor="customer-payment-notes" className="text-sm font-bold text-foreground">
            {isAr ? 'ملاحظات (اختياري)' : 'Notes (Optional)'}
          </label>
          <input
            id="customer-payment-notes"
            type="text"
            maxLength={300}
            placeholder={isAr ? 'مثال: دفعة نقدية / رقم التحويل' : 'e.g. Cash receipt / Transfer reference'}
            value={notes}
            onChange={handleNotesInput}
            className="w-full min-h-[44px] px-3.5 bg-background border border-border rounded-xl text-sm font-medium text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
          />
        </div>
      </div>

      <div className="shrink-0 px-5 py-3.5 bg-secondary/30 border-t border-border flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="min-h-[44px] px-4 bg-card border border-border rounded-xl font-semibold text-sm text-foreground hover:bg-secondary transition-colors"
        >
          {isAr ? 'إلغاء' : 'Cancel'}
        </button>
        <button
          type="submit"
          data-testid="payment-submit-btn"
          disabled={!canSubmit}
          className="min-h-[44px] px-5 rounded-xl font-bold text-sm bg-emerald-700 text-white hover:bg-emerald-700 transition-colors disabled:bg-secondary disabled:text-foreground disabled:cursor-not-allowed inline-flex items-center gap-2 shadow-sm"
        >
          {submitting ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <>
              <Banknote size={15} />
              <span>{isAr ? 'تأكيد تسجيل الدفعة' : 'Confirm Payment'}</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}

const stopPropagation = (e: React.MouseEvent) => e.stopPropagation();

export function RecordPaymentModal({ customer, locale, currency, onClose, onSuccess }: RecordPaymentModalProps) {
  const isAr = locale === 'ar';
  const currentBalance = Math.max(0, roundCurrency(Number(customer.balance) || 0));

  const intent = useIntent();
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    amountPaid: number;
    remainingBalance: number;
  } | null>(null);

  const numericAmount = useMemo(() => {
    const cleaned = amountInput.replace(/,/g, '').trim();
    return cleaned ? Number(cleaned) : Number.NaN;
  }, [amountInput]);

  const preview = useMemo(
    () => calculatePaymentPreview(currentBalance, Number.isFinite(numericAmount) ? numericAmount : 0),
    [currentBalance, numericAmount],
  );

  const validation = useMemo(() => {
    if (!amountInput.trim()) return null;
    return validateCustomerPayment({ currentBalance, amount: numericAmount, method, notes });
  }, [amountInput, currentBalance, numericAmount, method, notes]);

  const inlineError = useMemo(() => {
    if (serverError) return serverError;
    if (validation && !validation.valid) {
      return isAr ? validation.errorAr : validation.errorEn;
    }
    return null;
  }, [serverError, validation, isAr]);

  const canSubmit = Boolean(validation?.valid && !submitting && !successInfo);

  const handleAmountChange = useCallback((val: string) => {
    setAmountInput(val);
    setServerError(null);
  }, []);

  const handleQuickFill = useCallback(
    (ratio: number) => {
      const value = ratio === 1 ? currentBalance : roundCurrency(currentBalance * ratio);
      setAmountInput(String(value));
      setServerError(null);
    },
    [currentBalance],
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const checked = validateCustomerPayment({ currentBalance, amount: numericAmount, method, notes });
      if (!checked.valid) {
        setServerError(isAr ? checked.errorAr : checked.errorEn);
        return;
      }

      setSubmitting(true);
      setServerError(null);

      try {
        const result = await runPayment({
          previousBalance: currentBalance,
          requestId: intent.id([customer.id, currentBalance, checked]),
          customerId: customer.id,
          amount: checked.normalizedAmount,
          method: checked.method,
          notes: checked.notes || undefined,
        });

        function resolveResult() {
          if ('error' in result && result.error === 'balance_changed')
            return localizedText(isAr, 'تغير الرصيد، راجع الحساب', 'Balance changed. Refresh the account.');
          return '';
        }
        const res =
          'error' in result ? { success: false, error: resolveResult() } : { success: true, payment: result };
        if (!res.success || !res.payment) {
          setServerError(
            res.error || (isAr ? 'تعذر تسجيل الدفعة. يرجى المحاولة مرة أخرى.' : 'Failed to record payment.'),
          );
          return;
        }

        mobileCache.invalidateTags([
          MOBILE_CACHE_TAGS.CUSTOMERS,
          MOBILE_CACHE_TAGS.DEBTS,
          MOBILE_CACHE_TAGS.DASHBOARD,
          MOBILE_CACHE_TAGS.LOGS,
        ]);

        intent.done();
        setSuccessInfo({
          amountPaid: res.payment.amountPaid,
          remainingBalance: res.payment.remainingBalance,
        });
        onSuccess({
          customerId: customer.id,
          previousBalance: res.payment.previousBalance,
          amountPaid: res.payment.amountPaid,
          remainingBalance: res.payment.remainingBalance,
        });
      } catch {
        setServerError(isAr ? 'حدث خطأ غير متوقع أثناء تسجيل الدفعة.' : 'Unexpected error recording payment.');
      } finally {
        setSubmitting(false);
      }
    },
    [currentBalance, numericAmount, method, notes, isAr, customer.id, onSuccess, intent],
  );

  function handleModalDismiss() {
    return !submitting && onClose();
  }
  return (
    <Modal
      onDismiss={handleModalDismiss}
      aria-labelledby="record-payment-title"
      data-testid="record-payment-modal"
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="bg-card flex w-full max-w-md max-h-full flex-col rounded-2xl border border-border shadow-xl overflow-hidden zone-sheet-in"
        onClick={stopPropagation}
      >
        <div className="flex shrink-0 items-center justify-between px-5 py-4 border-b border-border bg-secondary/20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Banknote size={20} />
            </div>
            <div className="min-w-0">
              <h3 id="record-payment-title" className="text-base font-extrabold text-foreground leading-tight">
                {isAr ? 'تسجيل دفعة من عميل' : 'Record Customer Payment'}
              </h3>
              <p className="text-sm text-muted-foreground wrap-anywhere mt-0.5">{customer.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق نافذة تسجيل الدفعة' : 'Close record payment modal'}
            className="size-[44px] rounded-lg inline-flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {successInfo ? (
          <div className="min-h-0 overflow-y-auto">
            <PaymentSuccessView
              customerName={customer.name}
              amountPaid={successInfo.amountPaid}
              remainingBalance={successInfo.remainingBalance}
              locale={locale}
              currency={currency}
              isAr={isAr}
              onClose={onClose}
            />
          </div>
        ) : (
          <PaymentFormBody
            currentBalance={currentBalance}
            preview={preview}
            inlineError={inlineError}
            amountInput={amountInput}
            method={method}
            notes={notes}
            canSubmit={canSubmit}
            submitting={submitting}
            locale={locale}
            currency={currency}
            isAr={isAr}
            onQuickFill={handleQuickFill}
            onAmountChange={handleAmountChange}
            onMethodSelect={setMethod}
            onNotesChange={setNotes}
            onClose={onClose}
            onSubmit={handleSubmit}
          />
        )}
      </div>
    </Modal>
  );
}
