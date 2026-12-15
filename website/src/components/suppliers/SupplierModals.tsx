'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { X, Truck, Banknote, AlertCircle, CheckCircle2, Loader2, Calendar, UserPlus } from 'lucide-react';
import clsx from 'clsx';
import {
  recordSupplierSupplyAction,
  recordSupplierPaymentAction,
  createOrUpdateSupplier,
  type SupplierOverviewItem,
} from '@/app/actions/suppliers';
import {
  PAYMENT_METHODS,
  getPaymentMethodLabel,
  roundCurrency,
  type PaymentMethod,
} from '@/lib/customer-payments';
import { calculateSupplyNumbers, type SupplierSettlementMode } from '@/lib/supplier-ledger';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { readSupplierReceiptStock } from '@/lib/supplier-receipt-stock';
import { SupplierReceiptStockFields } from './SupplierReceiptStockFields';

function invalidateSupplierClientCaches() {
  mobileCache.invalidateTags([
    MOBILE_CACHE_TAGS.SUPPLIERS,
    MOBILE_CACHE_TAGS.INVENTORY,
    MOBILE_CACHE_TAGS.PRODUCTS,
    MOBILE_CACHE_TAGS.CATEGORIES,
    MOBILE_CACHE_TAGS.LOCATIONS,
    MOBILE_CACHE_TAGS.INCOMING,
    MOBILE_CACHE_TAGS.DASHBOARD,
    MOBILE_CACHE_TAGS.LOGS,
  ]);
}

function SupplierDialog({
  children,
  isAr,
  id,
  submitting,
  onClose,
  className,
}: {
  children: React.ReactNode;
  isAr: boolean;
  id: string;
  submitting: boolean;
  onClose: () => void;
  className: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);
  function handleDialogCancel(event: React.SyntheticEvent<HTMLDialogElement, Event>) {
    event.preventDefault();
    if (!submitting) onClose();
  }
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid={id}
      onCancel={handleDialogCancel}
      className={clsx(
        'fixed inset-0 m-auto max-h-[86dvh] w-[calc(100%-1.5rem)] overflow-hidden rounded-2xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/60 open:flex open:flex-col',
        className,
      )}
    >
      {children}
    </dialog>
  );
}

function useSupplierRequestId() {
  const request = useRef<{ key: string; id: string } | null>(null);
  return useCallback((input: object) => {
    const key = JSON.stringify(input);
    if (request.current?.key !== key) request.current = { key, id: window.crypto.randomUUID() };
    return request.current.id;
  }, []);
}

function SettlementModePicker({
  mode,
  isAr,
  onSelect,
}: {
  mode: SupplierSettlementMode;
  isAr: boolean;
  onSelect: (m: SupplierSettlementMode) => void;
}) {
  const options: Array<{ id: SupplierSettlementMode; labelAr: string; labelEn: string }> = [
    { id: 'FULL', labelAr: 'مدفوع بالكامل', labelEn: 'Paid in full' },
    { id: 'PARTIAL', labelAr: 'دفعة جزئية', labelEn: 'Partial payment' },
    { id: 'UNPAID', labelAr: 'آجل', labelEn: 'Unpaid' },
  ];

  return (
    <fieldset className="grid grid-cols-3 gap-1.5">
      <legend className="mb-2 text-sm font-semibold">{isAr ? 'حالة الدفع' : 'Payment status'}</legend>
      {options.map((option) => {
        function handleOnSelect() {
          return onSelect(option.id);
        }
        return (
          <label key={option.id} className="cursor-pointer">
            <input
              type="radio"
              name="supply-payment-status"
              value={option.id}
              checked={mode === option.id}
              onChange={handleOnSelect}
              data-testid={`supply-mode-${option.id.toLowerCase()}`}
              className="peer sr-only"
            />
            <span className="flex min-h-11 items-center justify-center rounded-xl border border-border bg-secondary/30 px-2 py-2 text-center text-sm font-semibold leading-tight peer-checked:border-primary peer-checked:bg-primary/10 peer-checked:text-foreground peer-checked:ring-1 peer-checked:ring-primary peer-focus-visible:outline-2 peer-focus-visible:outline-primary">
              {isAr ? option.labelAr : option.labelEn}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

function SupplyLivePreview({
  preview,
  locale,
  currency,
  isAr,
}: {
  preview: ReturnType<typeof calculateSupplyNumbers>;
  locale: string;
  currency: string;
  isAr: boolean;
}) {
  return (
    <div
      aria-live="polite"
      data-testid="supply-balance-preview"
      className="rounded-xl border border-border bg-secondary/25 p-3 grid grid-cols-3 gap-2 text-center"
    >
      <div>
        <div className="text-sm font-medium text-foreground">{isAr ? 'المدفوع الآن' : 'Paid Now'}</div>
        <div className="wrap-anywhere text-base font-bold text-emerald-800 dark:text-emerald-400 tabular-nums mt-0.5">
          {preview.amountPaid.toLocaleString(locale)} {currency}
        </div>
      </div>
      <div className="border-x border-border/70 px-1">
        <div className="text-sm font-medium text-foreground">{isAr ? 'المتبقي من التوريدة' : 'Unpaid amount'}</div>
        <div className="wrap-anywhere text-base font-bold text-amber-800 dark:text-amber-400 tabular-nums mt-0.5">
          {preview.unpaidAmount.toLocaleString(locale)} {currency}
        </div>
      </div>
      <div>
        <div className="text-sm font-medium text-foreground">
          {isAr ? 'إجمالي اللي عليّ للمورد' : 'New balance'}
        </div>
        <div
          data-testid="supply-preview-new-balance"
          className={clsx(
            'wrap-anywhere text-base font-bold tabular-nums mt-0.5',
            preview.newBalance > 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-800 dark:text-emerald-400',
          )}
        >
          {preview.newBalance.toLocaleString(locale)} {currency}
        </div>
      </div>
    </div>
  );
}

function SupplierSelectorField({
  isAr,
  locale,
  currency,
  suppliers,
  isNewSupplier,
  selectedSupplierId,
  newSupplierName,
  newSupplierPhone,
  onToggleNewSupplier,
  onSelectSupplierId,
  onChangeName,
  onChangePhone,
}: {
  isAr: boolean;
  locale: string;
  currency: string;
  suppliers: SupplierOverviewItem[];
  isNewSupplier: boolean;
  selectedSupplierId: string;
  newSupplierName: string;
  newSupplierPhone: string;
  onToggleNewSupplier: () => void;
  onSelectSupplierId: (id: string) => void;
  onChangeName: (v: string) => void;
  onChangePhone: (v: string) => void;
}) {
  const selectExistingLabel = isAr ? 'اختيار مورد مسجل' : 'Select existing supplier';
  const quickNewLabel = isAr ? '+ مورد جديد' : '+ New supplier';
  const toggleLabel = isNewSupplier ? selectExistingLabel : quickNewLabel;

  function handleOnChangeName(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onChangeName(e.target.value);
  }
  function handleOnChangePhone(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onChangePhone(e.target.value);
  }
  function handleOnSelectSupplierId(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return onSelectSupplierId(e.target.value);
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1">
        {isNewSupplier ? (
          <span className="text-sm font-bold">{isAr ? 'مورد جديد' : 'New supplier'}</span>
        ) : (
          <label htmlFor="receipt-supplier" className="text-sm font-bold">
            {isAr ? 'المورد (مطلوب)' : 'Supplier (required)'}
          </label>
        )}
        {suppliers.length > 0 && (
          <button
            type="button"
            data-testid="toggle-new-supplier-btn"
            onClick={onToggleNewSupplier}
            className="min-h-[44px] rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground hover:bg-secondary"
          >
            {toggleLabel}
          </button>
        )}
      </div>

      {isNewSupplier ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1 text-sm font-semibold">
            <span>{isAr ? 'اسم المورد (مطلوب)' : 'Supplier name (required)'}</span>
            <input
              type="text"
              required
              id="new-supplier-name"
              data-testid="supply-new-supplier-name"
              value={newSupplierName}
              onChange={handleOnChangeName}
              className="block min-h-[44px] w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base focus:border-primary"
            />
          </label>
          <label className="space-y-1 text-sm font-semibold">
            <span>{isAr ? 'الهاتف (اختياري)' : 'Phone (optional)'}</span>
            <input
              type="tel"
              dir="ltr"
              data-testid="supply-new-supplier-phone"
              value={newSupplierPhone}
              onChange={handleOnChangePhone}
              className="block min-h-[44px] w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base focus:border-primary"
            />
          </label>
        </div>
      ) : (
        <select
          required
          id="receipt-supplier"
          data-testid="supply-supplier-select"
          value={selectedSupplierId}
          onChange={handleOnSelectSupplierId}
          className="w-full h-10 px-3 rounded-xl border border-border bg-background text-sm font-bold outline-none focus:border-primary"
        >
          <option value="">{isAr ? 'اختر المورد...' : 'Choose supplier...'}</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({isAr ? 'عليا له:' : 'Owed:'} {s.balance.toLocaleString(locale)} {currency})
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function SupplyPaymentFields({
  isAr,
  mode,
  total,
  currency,
  partialPaidInput,
  method,
  onChangeAmount,
  onChangeMethod,
}: {
  isAr: boolean;
  currency: string;
  mode: 'PARTIAL' | 'FULL';
  total: number;
  partialPaidInput: string;
  method: PaymentMethod;
  onChangeAmount: (value: string) => void;
  onChangeMethod: (method: PaymentMethod) => void;
}) {
  function handleOnChangeAmount(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onChangeAmount(e.target.value);
  }
  function handleOnChangeMethod(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return onChangeMethod(e.target.value as PaymentMethod);
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {mode === 'PARTIAL' && (
        <div className="space-y-1">
          <label htmlFor="supply-partial-paid-input" className="text-sm font-bold text-foreground">
            {isAr ? `المبلغ الذي دفعته الآن (${currency}) *` : `Amount Paid Now (${currency}) *`}
          </label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            max={Math.max(0.01, roundCurrency(total - 0.01))}
            required
            id="supply-partial-paid-input"
            data-testid="supply-partial-paid-input"
            value={partialPaidInput}
            onChange={handleOnChangeAmount}
            placeholder="500"
            className="w-full h-10 px-3 rounded-xl border border-border bg-background text-sm font-black tabular-nums outline-none focus:border-primary"
          />
        </div>
      )}

      <div className="space-y-1">
        <label className="text-sm font-bold text-muted-foreground">
          {isAr ? 'طريقة الدفع' : 'Payment Method'}
        </label>
        <select
          value={method}
          onChange={handleOnChangeMethod}
          className="w-full h-10 px-3 rounded-xl border border-border bg-background text-sm font-bold outline-none focus:border-primary"
        >
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {getPaymentMethodLabel(m, isAr)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function ModalActionFooter({
  isAr,
  submitting,
  disabled,
  submitTestId,
  submitLabel,
  submitColorClass,
  onCancel,
}: {
  isAr: boolean;
  submitting: boolean;
  disabled?: boolean;
  submitTestId: string;
  submitLabel: string;
  submitColorClass: string;
  onCancel: () => void;
}) {
  return (
    <div className="pt-1 flex gap-2.5">
      <button
        type="button"
        onClick={onCancel}
        disabled={submitting}
        className="min-h-[44px] flex-1 rounded-xl border border-border text-[14px] font-bold transition-colors hover:bg-secondary"
      >
        {isAr ? 'إلغاء' : 'Cancel'}
      </button>
      <button
        type="submit"
        data-testid={submitTestId}
        disabled={submitting || Boolean(disabled)}
        className={clsx(
          'flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl text-[14px] font-bold transition-colors disabled:opacity-50',
          submitColorClass,
        )}
      >
        {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
        <span>{submitLabel}</span>
      </button>
    </div>
  );
}

export function RecordSupplyModal({
  isOpen,
  isAr,
  locale,
  currency,
  suppliers,
  initialSupplierId,
  onClose,
  onSuccess,
}: {
  isOpen: boolean;
  isAr: boolean;
  locale: string;
  currency: string;
  suppliers: SupplierOverviewItem[];
  initialSupplierId?: string | null;
  onClose: () => void;
  onSuccess: (supplierId: string) => void;
}) {
  const [selectedSupplierId, setSelectedSupplierId] = useState(initialSupplierId || '');
  const [isNewSupplier, setIsNewSupplier] = useState(suppliers.length === 0 && !initialSupplierId);
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newSupplierPhone, setNewSupplierPhone] = useState('');
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [settlementMode, setSettlementMode] = useState<SupplierSettlementMode>('UNPAID');
  const [partialPaidInput, setPartialPaidInput] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [supplyDate, setSupplyDate] = useState('');
  const [itemsSummary, setItemsSummary] = useState('');
  const [notes, setNotes] = useState('');
  const [stockReady, setStockReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const getRequestId = useSupplierRequestId();

  const activeSupplier = useMemo(
    () => suppliers.find((s) => s.id === (initialSupplierId || selectedSupplierId)),
    [suppliers, initialSupplierId, selectedSupplierId],
  );

  const preview = useMemo(
    () =>
      calculateSupplyNumbers({
        currentBalance: isNewSupplier ? 0 : (activeSupplier?.balance ?? 0),
        totalAmount: Number(totalAmountInput) || 0,
        settlementMode,
        partialPaid: Number(partialPaidInput) || 0,
      }),
    [isNewSupplier, activeSupplier, totalAmountInput, settlementMode, partialPaidInput],
  );

  const handleToggleNewSupplier = useCallback(() => setIsNewSupplier((v) => !v), []);

  const handleSubmit = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (submitting || !stockReady) return;
      const stock = readSupplierReceiptStock(new FormData(e.currentTarget));
      setSubmitting(true);
      setError(null);

      try {
        const input = {
          supplierId: isNewSupplier ? undefined : initialSupplierId || selectedSupplierId,
          newSupplierName: isNewSupplier ? newSupplierName : undefined,
          newSupplierPhone: isNewSupplier ? newSupplierPhone : undefined,
          totalAmount: Number(totalAmountInput),
          settlementMode,
          partialPaid: settlementMode === 'PARTIAL' ? Number(partialPaidInput) || 0 : undefined,
          method,
          supplyDate: supplyDate || null,
          itemsSummary,
          notes,
          stock,
        };
        const res = await recordSupplierSupplyAction({ ...input, requestId: getRequestId(input) });

        if (!res.success) {
          setError(isAr ? res.error : res.errorEn);
          return;
        }

        invalidateSupplierClientCaches();
        onSuccess(res.supplierId);
      } catch {
        setError(isAr ? 'تعذر تسجيل استلام البضاعة.' : 'Failed to record goods receipt.');
      } finally {
        setSubmitting(false);
      }
    },
    [
      submitting,
      isNewSupplier,
      initialSupplierId,
      selectedSupplierId,
      newSupplierName,
      newSupplierPhone,
      totalAmountInput,
      settlementMode,
      partialPaidInput,
      method,
      supplyDate,
      itemsSummary,
      notes,
      stockReady,
      isAr,
      onSuccess,
      getRequestId,
    ],
  );

  if (!isOpen) return null;

  function handleSetTotalAmountInput(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setTotalAmountInput(e.target.value);
  }
  function handleSetSupplyDate(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setSupplyDate(e.target.value);
  }
  function handleSetItemsSummary(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setItemsSummary(e.target.value);
  }
  function handleSetNotes(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setNotes(e.target.value);
  }
  return (
    <SupplierDialog
      id="record-supply-modal"
      isAr={isAr}
      submitting={submitting}
      onClose={onClose}
      className="max-h-[94dvh]! max-w-2xl"
    >
      <div className="px-4 py-3.5 border-b border-border flex items-center justify-between bg-secondary/20 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
            <Truck size={18} />
          </div>
          <div className="min-w-0">
            <h3 id="record-supply-modal-title" className="text-base sm:text-lg font-bold wrap-anywhere">
              {isAr ? 'استلام بضاعة من مورد' : 'Receive Goods from Supplier'}
            </h3>
            <p className="text-sm text-muted-foreground wrap-anywhere">
              {isAr
                ? 'يضيف الحفظ الكميات للمخزن والمبلغ غير المدفوع إلى رصيد المورد.'
                : 'Saving adds the goods to stock and any unpaid amount to the supplier balance.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={isAr ? 'إغلاق' : 'Close'}
          disabled={submitting}
          className="grid size-[44px] shrink-0 place-items-center rounded-xl border border-border bg-secondary text-foreground hover:bg-muted"
        >
          <X size={22} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
        {error && (
          <div
            role="alert"
            data-testid="supply-modal-error"
            className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-sm font-bold flex items-center gap-2"
          >
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-y-contain p-4 touch-scroll">
          {!initialSupplierId && (
            <SupplierSelectorField
              isAr={isAr}
              locale={locale}
              currency={currency}
              suppliers={suppliers}
              isNewSupplier={isNewSupplier}
              selectedSupplierId={selectedSupplierId}
              newSupplierName={newSupplierName}
              newSupplierPhone={newSupplierPhone}
              onToggleNewSupplier={handleToggleNewSupplier}
              onSelectSupplierId={setSelectedSupplierId}
              onChangeName={setNewSupplierName}
              onChangePhone={setNewSupplierPhone}
            />
          )}

          <SupplierReceiptStockFields
            isAr={isAr}
            inputClass="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-primary"
            onReady={setStockReady}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="supply-total-amount-input" className="text-sm font-bold text-foreground">
                {isAr ? `إجمالي قيمة البضاعة (${currency}) (مطلوب)` : `Total goods value (${currency}) (required)`}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                id="supply-total-amount-input"
                data-testid="supply-total-amount-input"
                value={totalAmountInput}
                onChange={handleSetTotalAmountInput}
                placeholder={isAr ? 'أدخل قيمة البضاعة' : 'Enter goods value'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-border bg-background text-sm font-black tabular-nums outline-none focus:border-primary"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="supply-date-input"
                className="text-sm font-bold text-muted-foreground flex items-center gap-1"
              >
                <Calendar size={12} />
                <span>{isAr ? 'تاريخ الاستلام (اختياري)' : 'Receipt Date (Optional)'}</span>
              </label>
              <input
                type="date"
                data-testid="supply-date-input"
                id="supply-date-input"
                value={supplyDate}
                onChange={handleSetSupplyDate}
                className="w-full min-h-[44px] px-3 rounded-xl border border-border bg-background text-sm font-semibold outline-none focus:border-primary"
              />
            </div>
          </div>

          <SettlementModePicker mode={settlementMode} isAr={isAr} onSelect={setSettlementMode} />

          {settlementMode !== 'UNPAID' && (
            <SupplyPaymentFields
              isAr={isAr}
              mode={settlementMode}
              total={Number(totalAmountInput)}
              currency={currency}
              partialPaidInput={partialPaidInput}
              method={method}
              onChangeAmount={setPartialPaidInput}
              onChangeMethod={setMethod}
            />
          )}

          <SupplyLivePreview preview={preview} locale={locale} currency={currency} isAr={isAr} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor="supply-items-summary-input" className="text-sm font-bold text-muted-foreground">
                {isAr ? 'بيان البضاعة المستلمة (اختياري)' : 'Goods Description (Optional)'}
              </label>
              <input
                type="text"
                data-testid="supply-items-summary-input"
                id="supply-items-summary-input"
                value={itemsSummary}
                onChange={handleSetItemsSummary}
                placeholder={isAr ? 'مثال: 20 كرتونة بن برازيلي' : 'e.g. 20 cartons coffee'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-border bg-background text-sm font-medium outline-none focus:border-primary"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="supply-notes-input" className="text-sm font-bold text-muted-foreground">
                {isAr ? 'ملاحظات إضافية (اختياري)' : 'Extra Notes (Optional)'}
              </label>
              <input
                type="text"
                data-testid="supply-notes-input"
                id="supply-notes-input"
                value={notes}
                onChange={handleSetNotes}
                placeholder={isAr ? 'أي تفاصيل أخرى...' : 'Any extra notes...'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-border bg-background text-sm font-medium outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>
        <div className="shrink-0 border-t border-border px-4 pb-3 pt-2">
          <ModalActionFooter
            isAr={isAr}
            submitting={submitting}
            disabled={!stockReady}
            submitTestId="supply-submit-btn"
            submitLabel={isAr ? 'حفظ التوريد' : 'Save receipt'}
            submitColorClass="bg-primary text-primary-foreground hover:bg-primary/90"
            onCancel={onClose}
          />
        </div>
      </form>
    </SupplierDialog>
  );
}

function paymentPlaceholder(isAr: boolean) {
  return isAr ? 'أدخل المبلغ' : 'Enter amount';
}

export function PaySupplierModal({
  supplier,
  isAr,
  locale,
  currency,
  onClose,
  onSuccess,
}: {
  supplier: SupplierOverviewItem | null;
  isAr: boolean;
  locale: string;
  currency: string;
  onClose: () => void;
  onSuccess: (supplierId: string) => void;
}) {
  const [payFullBalance, setPayFullBalance] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [updatedBalance, setUpdatedBalance] = useState<number>();
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [paymentDate, setPaymentDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const getRequestId = useSupplierRequestId();

  const currentBalance = updatedBalance ?? supplier?.balance ?? 0;
  const effectiveAmount = payFullBalance ? currentBalance : roundCurrency(Number(amountInput) || 0);
  const remainingPreview = Math.max(0, roundCurrency(currentBalance - effectiveAmount));

  const handleTogglePayFull = useCallback(
    (checked: boolean) => {
      setPayFullBalance(checked);
      if (checked) {
        setAmountInput(String(currentBalance));
      }
      setError(null);
    },
    [currentBalance],
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (!supplier || submitting) return;
      setSubmitting(true);
      setError(null);

      try {
        const input = {
          supplierId: supplier.id,
          amount: Number(amountInput) || 0,
          payFullBalance,
          method,
          paymentDate: paymentDate || null,
          notes,
        };
        const res = await recordSupplierPaymentAction({ ...input, requestId: getRequestId(input) });

        if (!res.success) {
          if (res.code === 'balance_changed') {
            setUpdatedBalance(res.currentBalance);
            setPayFullBalance(false);
            setAmountInput('');
          }
          setError(isAr ? res.error : res.errorEn);
          return;
        }

        invalidateSupplierClientCaches();
        onSuccess(supplier.id);
      } catch {
        setError(isAr ? 'تعذر تسجيل الدفعة للمورد.' : 'Failed to record supplier payment.');
      } finally {
        setSubmitting(false);
      }
    },
    [supplier, submitting, amountInput, payFullBalance, method, paymentDate, notes, isAr, onSuccess, getRequestId],
  );

  if (!supplier) return null;

  function triggerTogglePayFull(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return handleTogglePayFull(e.target.checked);
  }
  function handleSetAmountInput(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setAmountInput(e.target.value);
  }
  function handleSetMethod(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return setMethod(e.target.value as PaymentMethod);
  }
  function handleSetPaymentDate(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setPaymentDate(e.target.value);
  }
  function handleSetNotes2(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setNotes(e.target.value);
  }
  return (
    <SupplierDialog
      id="pay-supplier-modal"
      isAr={isAr}
      submitting={submitting}
      onClose={onClose}
      className="max-w-md"
    >
      <div className="px-4 py-3.5 border-b border-border flex items-center justify-between bg-secondary/20 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/15 text-emerald-800 flex items-center justify-center shrink-0">
            <Banknote size={18} />
          </div>
          <div className="min-w-0">
            <h3 id="pay-supplier-modal-title" className="break-words text-base font-bold">
              {isAr ? `تسجيل دفعة للمورد ${supplier.name}` : `Record payment for ${supplier.name}`}
            </h3>
            <p className="break-words text-sm text-muted-foreground">
              {isAr
                ? `المبلغ المستحق حالياً: ${currentBalance.toLocaleString(locale)} ${currency}`
                : `Current balance owed: ${currentBalance.toLocaleString(locale)} ${currency}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={isAr ? 'إغلاق' : 'Close'}
          disabled={submitting}
          className="grid size-[44px] shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary"
        >
          <X size={18} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-4 space-y-3.5 overflow-y-auto overscroll-y-contain touch-scroll">
        {error && (
          <div
            role="alert"
            data-testid="pay-supplier-error"
            className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-sm font-bold flex items-center gap-2"
          >
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-secondary/25 p-3">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              data-testid="pay-supplier-full-checkbox"
              checked={payFullBalance}
              disabled={currentBalance <= 0}
              onChange={triggerTogglePayFull}
              className="h-4 w-4 rounded border-border text-primary"
            />
            <span className="text-[14px] font-bold">{isAr ? 'دفع كامل المبلغ المستحق' : 'Pay full balance'}</span>
          </div>
          <span className="text-xs font-black text-primary tabular-nums">
            {currentBalance.toLocaleString(locale)} {currency}
          </span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="pay-supplier-amount-input" className="text-sm font-black text-foreground">
              {isAr ? `المبلغ المدفوع (${currency}) *` : `Payment Amount (${currency}) *`}
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              max={currentBalance}
              required
              disabled={payFullBalance || currentBalance <= 0}
              id="pay-supplier-amount-input"
              data-testid="pay-supplier-amount-input"
              value={payFullBalance ? String(currentBalance) : amountInput}
              onChange={handleSetAmountInput}
              placeholder={paymentPlaceholder(isAr)}
              className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-[16px] font-bold tabular-nums outline-none focus:border-primary disabled:opacity-60"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="pay-supplier-method-input" className="text-sm font-bold text-muted-foreground">
              {isAr ? 'طريقة الدفع' : 'Payment method'}
            </label>
            <select
              id="pay-supplier-method-input"
              value={method}
              onChange={handleSetMethod}
              className="w-full h-10 px-3 rounded-xl border border-border bg-background text-xs sm:text-sm font-bold outline-none focus:border-primary"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {getPaymentMethodLabel(m, isAr)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label
              htmlFor="pay-supplier-date-input"
              className="text-sm font-bold text-muted-foreground flex items-center gap-1"
            >
              <Calendar size={12} />
              <span>{isAr ? 'تاريخ الدفعة (اختياري)' : 'Payment Date (Optional)'}</span>
            </label>
            <input
              type="date"
              data-testid="pay-supplier-date-input"
              id="pay-supplier-date-input"
              value={paymentDate}
              onChange={handleSetPaymentDate}
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs font-semibold outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="pay-supplier-notes-input" className="text-sm font-bold text-muted-foreground">
              {isAr ? 'ملاحظة (اختياري)' : 'Note (Optional)'}
            </label>
            <input
              type="text"
              data-testid="pay-supplier-notes-input"
              id="pay-supplier-notes-input"
              value={notes}
              onChange={handleSetNotes2}
              placeholder={isAr ? 'مثال: دفعة نقدية...' : 'e.g. Cash installment...'}
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs font-medium outline-none focus:border-primary"
            />
          </div>
        </div>

        <div
          aria-live="polite"
          data-testid="pay-supplier-preview"
          className="rounded-xl border border-border bg-secondary/25 p-3 flex items-center justify-between text-xs"
        >
          <span className="font-bold text-muted-foreground">
            {isAr ? 'المبلغ المتبقي بعد الدفعة' : 'Remaining after payment'}
          </span>
          <span
            data-testid="pay-supplier-remaining-value"
            className={clsx(
              'text-sm font-black tabular-nums',
              remainingPreview > 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-800 dark:text-emerald-400',
            )}
          >
            {remainingPreview.toLocaleString(locale)} {currency}
          </span>
        </div>

        <ModalActionFooter
          isAr={isAr}
          submitting={submitting}
          disabled={effectiveAmount <= 0 || effectiveAmount > currentBalance}
          submitTestId="pay-supplier-submit-btn"
          submitLabel={isAr ? 'تأكيد الدفع' : 'Confirm payment'}
          submitColorClass="bg-emerald-700 text-white hover:bg-emerald-800"
          onCancel={onClose}
        />
      </form>
    </SupplierDialog>
  );
}

export function NewSupplierModal({
  isOpen,
  isAr,
  onClose,
  onSuccess,
}: {
  isOpen: boolean;
  isAr: boolean;
  onClose: () => void;
  onSuccess: (supplierId: string) => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (submitting || !name.trim()) return;
      setSubmitting(true);
      setError(null);
      try {
        const res = await createOrUpdateSupplier({ name, phone, address });
        if (!res.success) {
          setError(isAr ? res.error : res.errorEn);
          return;
        }
        invalidateSupplierClientCaches();
        onSuccess(res.supplierId);
      } catch {
        setError(isAr ? 'تعذر إضافة المورد.' : 'Failed to create supplier.');
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, name, phone, address, isAr, onSuccess],
  );

  if (!isOpen) return null;

  function handleSetName(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setName(e.target.value);
  }
  function handleSetPhone(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setPhone(e.target.value);
  }
  function handleSetAddress(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setAddress(e.target.value);
  }
  return (
    <SupplierDialog
      id="new-supplier-modal"
      isAr={isAr}
      submitting={submitting}
      onClose={onClose}
      className="max-w-md"
    >
      <div className="px-4 py-3.5 border-b border-border flex items-center justify-between bg-secondary/20">
        <div className="flex items-center gap-2">
          <UserPlus size={18} className="text-primary" />
          <h3 id="new-supplier-modal-title" className="text-sm sm:text-base font-black">
            {isAr ? 'إضافة مورد جديد' : 'Add New Supplier'}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={isAr ? 'إغلاق' : 'Close'}
          disabled={submitting}
          className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary"
        >
          <X size={18} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-4 space-y-3">
        {error && (
          <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 text-xs font-bold">
            {error}
          </div>
        )}

        <div className="space-y-1">
          <label htmlFor="new-supplier-name-input" className="text-[11px] font-black text-foreground">
            {isAr ? 'اسم المورد *' : 'Supplier Name *'}
          </label>
          <input
            type="text"
            required
            data-testid="new-supplier-name-input"
            id="new-supplier-name-input"
            value={name}
            onChange={handleSetName}
            placeholder={isAr ? 'مثال: شركة البن البرازيلي' : 'e.g. Brazilian Coffee Co.'}
            className="w-full h-10 px-3 rounded-xl border border-border bg-background text-sm font-bold outline-none focus:border-primary"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="new-supplier-phone-input" className="text-[11px] font-bold text-muted-foreground">
              {isAr ? 'رقم الهاتف (اختياري)' : 'Phone (Optional)'}
            </label>
            <input
              type="tel"
              data-testid="new-supplier-phone-input"
              id="new-supplier-phone-input"
              value={phone}
              onChange={handleSetPhone}
              placeholder="01xxxxxxxxx"
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs font-semibold outline-none focus:border-primary"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="new-supplier-address-input" className="text-[11px] font-bold text-muted-foreground">
              {isAr ? 'العنوان (اختياري)' : 'Address (Optional)'}
            </label>
            <input
              type="text"
              data-testid="new-supplier-address-input"
              id="new-supplier-address-input"
              value={address}
              onChange={handleSetAddress}
              placeholder={isAr ? 'القاهرة...' : 'Cairo...'}
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs font-semibold outline-none focus:border-primary"
            />
          </div>
        </div>

        <div className="pt-2 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-10 rounded-xl border border-border text-xs font-bold hover:bg-secondary"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="submit"
            data-testid="new-supplier-submit-btn"
            disabled={submitting || !name.trim()}
            className="flex-1 h-10 rounded-xl bg-primary text-primary-foreground text-xs font-black hover:bg-primary/90 disabled:opacity-50"
          >
            {isAr ? 'إضافة المورد' : 'Create Supplier'}
          </button>
        </div>
      </form>
    </SupplierDialog>
  );
}
