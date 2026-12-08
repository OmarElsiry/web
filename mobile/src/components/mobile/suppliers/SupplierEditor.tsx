'use client';

import { type FormEvent, type ReactNode, useId, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { supplierCopy } from './supplier-copy';
import { BottomSheet } from '@/components/mobile/BottomSheet';
import { getLocations } from '@/app/actions/incoming';
import { getProducts } from '@/app/actions/sales';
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
  supplier: SupplierOverviewItem | undefined,
  previousBalance: number,
  total: number,
  amountPaid: number,
  settlement: SupplierSettlementMode,
  name: string,
  copy: ReturnType<typeof supplierCopy>,
) {
  if (type === 'supplier') return name ? '' : copy.missingName;
  if (!supplier) return copy.missingSupplier;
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
      {modes.map((mode) => (
        <label key={mode} className="relative cursor-pointer">
          <input name="settlement" type="radio" className="peer sr-only" checked={settlement === mode} onChange={() => onChange(mode)} />
          <span className={paymentChoiceClass}>{labels[mode]}</span>
        </label>
      ))}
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

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">{copy.paymentType}</legend>
      <div className="grid grid-cols-2 gap-2">
        <label className="relative cursor-pointer">
          <input name="paymentMode" type="radio" className="peer sr-only" checked={!payFullBalance} onChange={() => onModeChange(false)} />
          <span className={paymentChoiceClass}>{copy.enterPaymentAmount}</span>
        </label>
        <label className="relative cursor-pointer">
          <input name="paymentMode" type="radio" className="peer sr-only" checked={payFullBalance} onChange={() => onModeChange(true)} />
          <span className={paymentChoiceClass}>{copy.payTheFullBalance}</span>
        </label>
      </div>
      <p className="text-sm text-neutral-700 dark:text-neutral-200">{copy.outstandingBalance}{' '}<strong className="tabular-nums">{formatEgp(balance, locale)}</strong></p>
      {!payFullBalance && (
        <Field label={copy.paymentAmountEgp}>
          <input name="amount" inputMode="decimal" className={inputClass} autoComplete="off" required value={amount} onChange={(event) => onAmountChange(event.target.value)} />
        </Field>
      )}
    </fieldset>
  );
}

function InventoryFields({ onReady }: { onReady: (ready: boolean) => void }) {
  const copy = supplierCopy(useLocale());
  const [stockEnabled, setStockEnabled] = useState(false);
  const [stockOptions, setStockOptions] = useState<{
    products: { id: string; name: string; sku: string }[];
    locations: { id: string; name: string }[];
  } | null>(null);
  const [stockStatus, setStockStatus] = useState<'idle' | 'loading' | 'error'>('idle');

  async function loadStockOptions() {
    setStockStatus('loading');
    try {
      const [products, locations] = await Promise.all([getProducts(), getLocations()]);
      setStockOptions({ products, locations });
      onReady(true);
      setStockStatus('idle');
    } catch {
      setStockStatus('error');
    }
  }

  return (
    <div className="space-y-3">
      <label className="flex min-h-[44px] items-center gap-2 text-sm font-medium">
        <input
          type="checkbox" name="linkStock"
          className="size-4 accent-orange-700"
          checked={stockEnabled}
          onChange={(event) => {
            setStockEnabled(event.target.checked);
            onReady(!event.target.checked || Boolean(stockOptions));
            if (event.target.checked && !stockOptions && stockStatus !== 'loading') void loadStockOptions();
          }}
        />
        {copy.addAProductToInventory}
      </label>
      {stockEnabled && stockOptions && (
        <>
          <Field label={copy.product}>
            <select name="productId" required className={inputClass}>
              <option value="">{copy.chooseAProduct}</option>
              {stockOptions.products.map((product) => <option key={product.id} value={product.id}>{product.name} ({product.sku})</option>)}
            </select>
          </Field>
          <Field label={copy.warehouse}>
            <select name="locationId" required className={inputClass}>
              <option value="">{copy.chooseAWarehouse}</option>
              {stockOptions.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </Field>
          <Field label={copy.quantity}>
            <input name="quantity" type="number" min={1} step={1} required className={inputClass} />
          </Field>
        </>
      )}
      {stockEnabled && stockStatus === 'loading' && <p role="status" className="text-sm">{copy.loadingProductsAndWarehouses}</p>}
      {stockEnabled && stockStatus === 'error' && <button type="button" className="min-h-[44px] font-semibold text-orange-800 dark:text-orange-300" onClick={() => void loadStockOptions()}>{copy.retryLoadingProductsAndWarehouses}</button>}
    </div>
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
        <input name="phone" type="tel" dir="auto" maxLength={60} className={inputClass} defaultValue={supplier?.phone ?? ''} />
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
    <dl className="space-y-2 rounded-xl bg-orange-50 p-3 text-sm text-orange-950 dark:bg-orange-950/30 dark:text-orange-100" aria-live="polite">
      {[
        [copy.previousBalance, previousBalance],
        [copy.paid, amountPaid],
        ...(unpaid === null ? [] : [[copy.unpaidOnReceipt, unpaid] as const]),
        [copy.balanceAfterSaving, updatedBalance],
      ].map(([label, value]) => (
        <div key={label} className="flex justify-between gap-2">
          <dt>{label}</dt><dd className="shrink-0 font-bold tabular-nums">{formatEgp(Number(value), locale)}</dd>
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
    <div role="alert" className="space-y-1 rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
      {error && <p>{error}</p>}
      {latestBalance !== null && (
        <p>{copy.currentBalance} <strong>{formatEgp(latestBalance, locale)}</strong></p>
      )}
      {latestBalance === 0 && <p>{copy.noPaymentRequired}</p>}
    </div>
  );
}

export function SupplierEditor({
  edit,
  suppliers,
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
  const [stockReady, setStockReady] = useState(true);

  const isReceipt = edit.type === 'receipt';
  const supplier = edit.supplier ?? suppliers?.find((row) => row.id === selectedId);
  const previousBalance = latestBalance ?? supplier?.balance ?? 0;
  const enteredAmount = readAmount(amount);
  const paymentAmount = payFullBalance ? previousBalance : enteredAmount;
  const amountPaid = isReceipt
    ? { FULL: enteredAmount, PARTIAL: readAmount(partial), UNPAID: 0 }[settlement]
    : paymentAmount;
  const unpaid = isReceipt ? roundMoney(Math.max(0, enteredAmount - amountPaid)) : 0;
  const updatedBalance = Math.max(0, roundMoney(
    isReceipt ? previousBalance + unpaid : previousBalance - amountPaid,
  ));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;

    setError('');
    const fields = new FormData(event.currentTarget);
    const field = (name: string) => String(fields.get(name) ?? '').trim();
    const stockEnabled = isReceipt && fields.has('linkStock');
    const validationError = validateEditor(edit.type, supplier, previousBalance, enteredAmount, amountPaid, settlement, field('name'), copy);
    if (validationError || (stockEnabled && !stockReady)) {
      setError(validationError || copy.loadingProductsAndWarehouses);
      return;
    }

    savingRef.current = true;
    setBusy(true);
    try {
      const receipt = {
        supplierId: supplier?.id,
        totalAmount: enteredAmount,
        settlementMode: settlement,
        partialPaid: settlement === 'PARTIAL' ? amountPaid : undefined,
        method: field('method'),
        supplyDate: field('date') || null,
        itemsSummary: field('itemsSummary'),
        notes: field('notes'),
        productId: stockEnabled ? field('productId') : undefined,
        locationId: stockEnabled ? field('locationId') : undefined,
        quantity: stockEnabled ? Number(field('quantity')) : undefined,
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
      if (isReceipt && stockEnabled) {
        mobileCache.invalidateTags([
          MOBILE_CACHE_TAGS.DASHBOARD,
          MOBILE_CACHE_TAGS.INVENTORY,
          MOBILE_CACHE_TAGS.PRODUCTS,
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

  const title = {
    receipt: copy.recordReceipt,
    payment: copy.recordPayment,
    supplier: edit.supplier ? copy.editSupplier : copy.addSupplier,
  }[edit.type];
  const confirmUpdatedBalance = payFullBalance && latestBalance !== null;
  const actionLabels = {
    receipt: copy.recordReceipt,
    payment: copy.confirmPayment,
    supplier: title,
  };
  const submitLabel = confirmUpdatedBalance ? copy.confirmUpdatedPayment : actionLabels[edit.type];
  const canSubmit = !busy && stockReady && latestBalance !== 0;

  return (
    <BottomSheet
      open
      onClose={busy ? keepOpen : onClose}
      title={title}
      subtitle={edit.supplier?.name}
      footer={(
        <button
          className="min-h-[44px] w-full rounded-xl bg-orange-700 px-4 text-sm font-bold text-white hover:bg-orange-800 disabled:opacity-50"
          type="submit"
          form={formId}
          disabled={!canSubmit}
        >
          {busy ? copy.saving : submitLabel}
        </button>
      )}
    >
      <form id={formId} onSubmit={submit} className="space-y-4" aria-busy={busy}>
        <EditorNotice error={error} latestBalance={latestBalance} />
        {edit.type === 'supplier' && <SupplierFields supplier={edit.supplier} />}
        {edit.type !== 'supplier' && (
          <>
            {isReceipt && !edit.supplier && (
              <Field label={copy.supplier}>
                <select required name="supplierId" className={inputClass} value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
                  <option value="">{copy.supplierPlaceholder}</option>
                  {suppliers?.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                </select>
              </Field>
            )}
            {isReceipt ? (
              <>
                <Field label={copy.receiptTotalEgp}>
                  <input name="amount" inputMode="decimal" className={inputClass} autoComplete="off" required value={amount} onChange={(event) => setAmount(event.target.value)} />
                </Field>
                <fieldset className="space-y-2">
                  <legend className="text-sm font-semibold">{copy.paymentStatus}</legend>
                  <SettlementOptions settlement={settlement} onChange={setSettlement} />
                  {settlement === 'PARTIAL' && (
                    <Field label={copy.amountPaid}>
                      <input name="partial" inputMode="decimal" className={inputClass} autoComplete="off" required value={partial} onChange={(event) => setPartial(event.target.value)} />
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
            <Field label={isReceipt ? (copy.receiptDateOptional) : (copy.paymentDateOptional)}>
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
            {isReceipt && <InventoryFields onReady={setStockReady} />}
            <BalancePreview
              previousBalance={previousBalance}
              amountPaid={amountPaid}
              unpaid={isReceipt ? unpaid : null}
              updatedBalance={updatedBalance}
            />
          </>
        )}
      </form>
    </BottomSheet>
  );
}
