'use client';

import { localizedText } from '@/lib/localized-text';
import { type FormEvent, type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { supplierCopy } from './supplier-copy';
import { BottomSheet } from '@/components/mobile/BottomSheet';
import { readSupplierReceiptStock } from '@/lib/supplier-receipt-stock';
import { SupplierReceiptStockFields } from './SupplierReceiptStockFields';
import { ReceiptSupplierPicker, SupplierAvatar } from './SupplierPicker';
import {
  createOrUpdateSupplier,
  recordSupplierPaymentAction,
  recordSupplierSupplyAction,
  type SupplierOverviewItem,
} from '@/app/actions/suppliers';
import { formatEgp, roundMoney } from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import type { SupplierSettlementMode } from '@/lib/supplier-ledger';

export type SupplierEdit =
  | { type: 'supplier'; supplier?: SupplierOverviewItem }
  | { type: 'receipt'; supplier?: SupplierOverviewItem }
  | { type: 'payment'; supplier: SupplierOverviewItem };

const inputClass =
  'min-h-[44px] w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus-visible:outline-2 focus-visible:outline-orange-600 dark:border-neutral-700 dark:bg-[#101216] dark:text-neutral-100';

const paymentChoiceClass =
  'flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 px-2 text-center text-xs font-semibold peer-checked:border-orange-700 peer-checked:bg-orange-50 peer-checked:text-orange-800 peer-focus-visible:outline-2 peer-focus-visible:outline-orange-700 dark:border-neutral-700 dark:peer-checked:bg-orange-950/40 dark:peer-checked:text-orange-200';

type FieldProps = { label: string; children: ReactNode };

function Field({ label, children }: FieldProps) {
  return (
    <label className="block space-y-1.5 text-sm font-medium">
      <span className="block">{label}</span>
      {children}
    </label>
  );
}

function readAmount(value: string) {
  const normalized = value
    .trim()
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/٬/g, '')
    .replace('٫', '.');
  return /^\d+(\.\d{0,2})?$/.test(normalized) ? Number(normalized) : 0;
}

const modes: SupplierSettlementMode[] = ['FULL', 'PARTIAL', 'UNPAID'];

function keepOpen() {}

function validateEditor(
  type: SupplierEdit['type'],
  hasSupplier: boolean,
  previousBalance: number,
  total: number,
  amountPaid: number,
  settlement: SupplierSettlementMode,
  name: string,
  copy: ReturnType<typeof supplierCopy>,
) {
  if (type === 'supplier') return name ? '' : copy.missingName;
  if (!hasSupplier) return copy.missingSupplier;
  if (type === 'payment') {
    return amountPaid > 0 && amountPaid <= previousBalance ? '' : copy.paymentOutsideBalance;
  }
  if (total <= 0) return copy.invalidAmount;
  if (settlement === 'PARTIAL' && (amountPaid <= 0 || amountPaid >= total)) return copy.invalidPartialPayment;
  return '';
}

type ReceiptDraft = Parameters<typeof recordSupplierSupplyAction>[0];
type PaymentDraft = Parameters<typeof recordSupplierPaymentAction>[0];

function persistEditor(
  edit: SupplierEdit,
  field: (name: string) => string,
  receipt: ReceiptDraft,
  payment: PaymentDraft,
  request: { current: { id: string; fingerprint: string } | null },
) {
  if (edit.type === 'supplier') {
    return createOrUpdateSupplier({
      id: edit.supplier?.id,
      name: field('name'),
      phone: field('phone'),
      address: field('address'),
    });
  }

  const fingerprint = JSON.stringify(edit.type === 'receipt' ? receipt : payment);
  if (request.current?.fingerprint !== fingerprint) {
    request.current = { id: crypto.randomUUID(), fingerprint };
  }
  const requestId = request.current.id;

  return edit.type === 'receipt'
    ? recordSupplierSupplyAction({ ...receipt, requestId })
    : recordSupplierPaymentAction({ ...payment, requestId });
}

function conflictBalance(result: Awaited<ReturnType<typeof persistEditor>>) {
  if (!result.success && result.code === 'balance_changed') return result.currentBalance;
  return null;
}

function SettlementOptions({
  settlement,
  onChange,
}: {
  settlement: SupplierSettlementMode;
  onChange: (mode: SupplierSettlementMode) => void;
}) {
  const copy = supplierCopy(useLocale());
  const labels = { FULL: copy.paidInFull, PARTIAL: copy.partPaid, UNPAID: copy.unpaid };
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {modes.map((mode) => {
        function handleOnChange() {
          return onChange(mode);
        }
        return (
          <label key={mode} className="relative cursor-pointer">
            <input
              name="settlement"
              type="radio"
              className="peer sr-only"
              checked={settlement === mode}
              onChange={handleOnChange}
            />
            <span className={paymentChoiceClass}>{labels[mode]}</span>
          </label>
        );
      })}
    </div>
  );
}

function PaymentAmountFields({
  amount,
  onAmountChange,
  payFullBalance,
  onModeChange,
  balance,
}: {
  amount: string;
  onAmountChange: (amount: string) => void;
  payFullBalance: boolean;
  onModeChange: (payFullBalance: boolean) => void;
  balance: number;
}) {
  const locale = useLocale();
  const copy = supplierCopy(locale);

  function handleOnModeChange() {
    return onModeChange(false);
  }
  function handleOnModeChange2() {
    return onModeChange(true);
  }
  function handleOnAmountChange(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onAmountChange(event.target.value);
  }
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">{copy.paymentType}</legend>
      <div className="grid grid-cols-2 gap-2">
        <label className="relative cursor-pointer">
          <input
            name="paymentMode"
            type="radio"
            className="peer sr-only"
            checked={!payFullBalance}
            onChange={handleOnModeChange}
          />
          <span className={paymentChoiceClass}>{copy.enterPaymentAmount}</span>
        </label>
        <label className="relative cursor-pointer">
          <input
            name="paymentMode"
            type="radio"
            className="peer sr-only"
            checked={payFullBalance}
            onChange={handleOnModeChange2}
          />
          <span className={paymentChoiceClass}>{copy.payTheFullBalance}</span>
        </label>
      </div>
      <p className="text-sm text-neutral-700 dark:text-neutral-200">
        {copy.outstandingBalance} <strong className="tabular-nums">{formatEgp(balance, locale)}</strong>
      </p>
      {!payFullBalance && (
        <Field label={copy.paymentAmountEgp + (locale === 'ar' ? ' (مطلوب)' : ' (required)')}>
          <input
            name="amount"
            inputMode="decimal"
            className={inputClass}
            autoComplete="off"
            required
            value={amount}
            onChange={handleOnAmountChange}
          />
        </Field>
      )}
    </fieldset>
  );
}

function SupplierFields({ supplier }: { supplier?: SupplierOverviewItem }) {
  const copy = supplierCopy(useLocale());
  return (
    <>
      <Field label={copy.supplierName}>
        <input name="name" required maxLength={150} className={inputClass} defaultValue={supplier?.name} />
      </Field>
      <Field label={copy.phoneOptional}>
        <input
          name="phone"
          type="tel"
          dir="auto"
          maxLength={60}
          className={inputClass}
          defaultValue={supplier?.phone ?? ''}
        />
      </Field>
      <Field label={copy.addressOptional}>
        <input name="address" maxLength={250} className={inputClass} defaultValue={supplier?.address ?? ''} />
      </Field>
    </>
  );
}

function BalancePreview({
  previousBalance,
  amountPaid,
  unpaid,
  updatedBalance,
}: {
  previousBalance: number;
  amountPaid: number;
  unpaid: number | null;
  updatedBalance: number;
}) {
  const locale = useLocale();
  const copy = supplierCopy(locale);
  return (
    <dl
      className="space-y-2 rounded-xl bg-orange-50 p-3 text-sm text-orange-950 dark:bg-orange-950/30 dark:text-orange-100"
      aria-live="polite"
    >
      {[
        [copy.previousBalance, previousBalance],
        [copy.paid, amountPaid],
        ...(unpaid === null ? [] : [[copy.unpaidOnReceipt, unpaid] as const]),
        [copy.balanceAfterSaving, updatedBalance],
      ].map(([label, value]) => (
        <div key={label} className="flex justify-between gap-2">
          <dt>{label}</dt>
          <dd className="shrink-0 font-bold tabular-nums">{formatEgp(Number(value), locale)}</dd>
        </div>
      ))}
    </dl>
  );
}

function EditorNotice({ error, latestBalance }: { error: string; latestBalance: number | null }) {
  const locale = useLocale();
  const copy = supplierCopy(locale);
  if (!error && latestBalance === null) return null;

  return (
    <div
      role="alert"
      className="space-y-1 rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-950 dark:bg-amber-950/40 dark:text-amber-100"
    >
      {error && <p>{error}</p>}
      {latestBalance !== null && (
        <p>
          {copy.currentBalance} <strong>{formatEgp(latestBalance, locale)}</strong>
        </p>
      )}
      {latestBalance === 0 && <p>{copy.noPaymentRequired}</p>}
    </div>
  );
}

function ReceiptSupplierHeader({
  supplier,
  newSupplier,
  busy,
  onChange,
}: {
  supplier?: SupplierOverviewItem;
  newSupplier: boolean;
  busy: boolean;
  onChange: () => void;
}) {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const copy = supplierCopy(locale);

  return (
    <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900/70">
      <div className="flex items-center justify-between gap-3">
        {supplier ? (
          <div className="flex min-w-0 items-center gap-2.5">
            <SupplierAvatar supplier={supplier} />
            <div className="min-w-0">
              <p dir="auto" className="break-words text-sm font-bold">
                {supplier.name}
              </p>
              {supplier.phone && (
                <p dir="auto" className="text-xs text-neutral-600 dark:text-neutral-400">
                  {supplier.phone}
                </p>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm font-bold">{isAr ? 'المورد الجديد' : 'New supplier'}</p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={onChange}
          className="min-h-11 shrink-0 rounded-lg px-2 text-sm font-semibold text-orange-800 hover:bg-orange-100 dark:text-orange-300 dark:hover:bg-orange-950"
        >
          {isAr ? 'تغيير' : 'Change'}
        </button>
      </div>
      {newSupplier && (
        <>
          <Field label={copy.supplierName}>
            <input name="newSupplierName" required maxLength={140} className={inputClass} />
          </Field>
          <Field label={copy.phoneOptional}>
            <input name="newSupplierPhone" type="tel" maxLength={60} dir="auto" className={inputClass} />
          </Field>
        </>
      )}
    </div>
  );
}

const emptySuppliers: SupplierOverviewItem[] = [];

export function SupplierEditor({
  edit,
  suppliers = emptySuppliers,
  onClose,
  onSaved,
}: {
  edit: SupplierEdit;
  suppliers?: SupplierOverviewItem[];
  onClose: () => void;
  onSaved: (supplierId: string) => void;
}) {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const copy = supplierCopy(locale);
  const formId = useId();
  const savingRef = useRef(false);
  const requestRef = useRef<{ id: string; fingerprint: string }>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [latestBalance, setLatestBalance] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [partial, setPartial] = useState('');
  const [settlement, setSettlement] = useState<SupplierSettlementMode>('UNPAID');
  const [payFullBalance, setPayFullBalance] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [newSupplier, setNewSupplier] = useState(false);
  const [pickingSupplier, setPickingSupplier] = useState(edit.type === 'receipt' && !edit.supplier);
  const [stockReady, setStockReady] = useState(edit.type !== 'receipt');

  const isReceipt = edit.type === 'receipt';
  const supplier = edit.supplier ?? (newSupplier ? undefined : suppliers.find((row) => row.id === selectedId));
  const hasReceiptForm = !isReceipt || Boolean(edit.supplier || selectedId || newSupplier);
  const stepRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const step = stepRef.current;
    if (!isReceipt || edit.supplier || !hasReceiptForm || !step) return;
    step.scrollIntoView({ block: 'start', inline: 'nearest' });
    step.focus({ preventScroll: true });
  }, [edit.supplier, hasReceiptForm, isReceipt, pickingSupplier]);

  function calculateBalances() {
    const previousBalance = latestBalance ?? supplier?.balance ?? 0;
    const enteredAmount = readAmount(amount);
    const paymentAmount = payFullBalance ? previousBalance : enteredAmount;
    const amountPaid = isReceipt
      ? { FULL: enteredAmount, PARTIAL: readAmount(partial), UNPAID: 0 }[settlement]
      : paymentAmount;
    const unpaid = isReceipt ? roundMoney(Math.max(0, enteredAmount - amountPaid)) : 0;
    const updatedBalance = Math.max(
      0,
      roundMoney(isReceipt ? previousBalance + unpaid : previousBalance - amountPaid),
    );

    return { previousBalance, enteredAmount, amountPaid, unpaid, updatedBalance };
  }
  const { previousBalance, enteredAmount, amountPaid, unpaid, updatedBalance } = calculateBalances();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current || pickingSupplier) return;

    setError('');
    const fields = new FormData(event.currentTarget);
    const field = (name: string) => String(fields.get(name) ?? '').trim();
    const stock = isReceipt ? readSupplierReceiptStock(fields) : undefined;
    const newSupplierName = isReceipt && newSupplier ? field('newSupplierName') : undefined;
    const validationError = validateEditor(
      edit.type,
      Boolean(supplier || newSupplierName),
      previousBalance,
      enteredAmount,
      amountPaid,
      settlement,
      field('name'),
      copy,
    );
    if (validationError || !stockReady) {
      setError(validationError || copy.loadingProductsAndWarehouses);
      return;
    }

    savingRef.current = true;
    setBusy(true);
    try {
      const receipt = {
        supplierId: supplier?.id,
        newSupplierName,
        newSupplierPhone: newSupplierName ? field('newSupplierPhone') : undefined,
        totalAmount: enteredAmount,
        settlementMode: settlement,
        partialPaid: settlement === 'PARTIAL' ? amountPaid : undefined,
        method: field('method'),
        supplyDate: field('date') || null,
        itemsSummary: field('itemsSummary'),
        notes: field('notes'),
        stock,
      };
      const payment = {
        supplierId: supplier?.id ?? '',
        amount: amountPaid,
        payFullBalance,
        method: field('method'),
        paymentDate: field('date') || null,
        notes: field('notes'),
      };
      const result = await persistEditor(edit, field, receipt, payment, requestRef);
      if (!result.success) {
        setLatestBalance((current) => conflictBalance(result) ?? current);
        setError(isAr ? result.error : result.errorEn);
        return;
      }
      if (stock) {
        mobileCache.invalidateTags([
          MOBILE_CACHE_TAGS.DASHBOARD,
          MOBILE_CACHE_TAGS.INVENTORY,
          MOBILE_CACHE_TAGS.PRODUCTS,
          MOBILE_CACHE_TAGS.CATEGORIES,
          MOBILE_CACHE_TAGS.LOCATIONS,
          MOBILE_CACHE_TAGS.INCOMING,
          MOBILE_CACHE_TAGS.MOVEMENTS,
        ]);
      }
      onSaved(result.supplierId);
    } catch {
      setError(copy.saveError);
    } finally {
      savingRef.current = false;
      setBusy(false);
    }
  }

  function chooseSupplier(row: SupplierOverviewItem) {
    setSelectedId(row.id);
    setNewSupplier(false);
    setPickingSupplier(false);
    setError('');
  }

  function startNewSupplier() {
    setNewSupplier(true);
    setPickingSupplier(false);
    setError('');
  }

  const title = {
    receipt: copy.recordReceipt,
    payment: copy.recordPayment,
    supplier: edit.supplier ? copy.editSupplier : copy.addSupplier,
  }[edit.type];
  const confirmUpdatedBalance = payFullBalance && latestBalance !== null;
  const actionLabels = {
    receipt: copy.recordReceipt,
    payment: copy.confirmPayment,
    supplier: isAr ? 'حفظ بيانات المورد' : 'Save supplier',
  };
  const submitLabel = confirmUpdatedBalance ? copy.confirmUpdatedPayment : actionLabels[edit.type];
  const paymentReady = edit.type !== 'payment' || payFullBalance || enteredAmount > 0;
  const canSubmit = !busy && stockReady && latestBalance !== 0 && paymentReady;

  function handleSetPickingSupplier() {
    return setPickingSupplier(true);
  }
  function handleSetAmount(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setAmount(event.target.value);
  }
  function handleSetPartial(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setPartial(event.target.value);
  }
  return (
    <BottomSheet
      open
      onClose={busy ? keepOpen : onClose}
      title={pickingSupplier ? localizedText(isAr, 'اختر المورد', 'Choose a supplier') : title}
      subtitle={edit.supplier?.name}
      footer={
        !pickingSupplier && (
          <button
            className="min-h-[44px] w-full rounded-xl bg-orange-700 px-4 text-sm font-bold text-white hover:bg-orange-800 disabled:opacity-50"
            type="submit"
            form={formId}
            disabled={!canSubmit}
          >
            {busy ? copy.saving : submitLabel}
          </button>
        )
      }
    >
      <div ref={stepRef} tabIndex={-1}>
        {pickingSupplier && (
          <ReceiptSupplierPicker suppliers={suppliers} onSelect={chooseSupplier} onAdd={startNewSupplier} />
        )}
        {hasReceiptForm && (
          <form id={formId} onSubmit={submit} className="space-y-4" aria-busy={busy} hidden={pickingSupplier}>
            <EditorNotice error={error} latestBalance={latestBalance} />
            {edit.type === 'supplier' && <SupplierFields supplier={edit.supplier} />}
            {edit.type !== 'supplier' && (
              <>
                {isReceipt && !edit.supplier && (
                  <ReceiptSupplierHeader
                    supplier={supplier}
                    newSupplier={newSupplier}
                    busy={busy}
                    onChange={handleSetPickingSupplier}
                  />
                )}
                {isReceipt && (
                  <SupplierReceiptStockFields isAr={isAr} inputClass={inputClass} onReady={setStockReady} />
                )}
                {isReceipt ? (
                  <>
                    <Field label={copy.receiptTotalEgp}>
                      <input
                        name="amount"
                        inputMode="decimal"
                        className={inputClass}
                        autoComplete="off"
                        required
                        value={amount}
                        onChange={handleSetAmount}
                      />
                    </Field>
                    <fieldset className="space-y-2">
                      <legend className="text-sm font-semibold">{copy.paymentStatus}</legend>
                      <SettlementOptions settlement={settlement} onChange={setSettlement} />
                      {settlement === 'PARTIAL' && (
                        <Field label={copy.amountPaid}>
                          <input
                            name="partial"
                            inputMode="decimal"
                            className={inputClass}
                            autoComplete="off"
                            required
                            value={partial}
                            onChange={handleSetPartial}
                          />
                        </Field>
                      )}
                    </fieldset>
                  </>
                ) : (
                  <PaymentAmountFields
                    amount={amount}
                    onAmountChange={setAmount}
                    payFullBalance={payFullBalance}
                    onModeChange={setPayFullBalance}
                    balance={previousBalance}
                  />
                )}
                {(!isReceipt || settlement !== 'UNPAID') && (
                  <Field label={copy.paymentMethod}>
                    <select name="method" className={inputClass}>
                      <option value="CASH">{copy.cash}</option>
                      <option value="INSTAPAY">{copy.instapay}</option>
                      <option value="TRANSFER">{copy.bankTransfer}</option>
                      <option value="OTHER">{copy.other}</option>
                    </select>
                  </Field>
                )}
                <Field label={isReceipt ? copy.receiptDateOptional : copy.paymentDateOptional}>
                  <input name="date" type="date" className={inputClass} />
                </Field>
                {isReceipt && (
                  <Field label={copy.goodsReceivedOptional}>
                    <input name="itemsSummary" className={inputClass} maxLength={250} />
                  </Field>
                )}
                <Field label={copy.notesOptional}>
                  <textarea name="notes" className={inputClass} rows={2} maxLength={500} />
                </Field>
                <BalancePreview
                  previousBalance={previousBalance}
                  amountPaid={amountPaid}
                  unpaid={isReceipt ? unpaid : null}
                  updatedBalance={updatedBalance}
                />
              </>
            )}
          </form>
        )}
      </div>
    </BottomSheet>
  );
}
