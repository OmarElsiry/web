'use client';
import { localizedText } from '@/lib/localized-text';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FilePenLine, Loader2, Plus, Trash2, X } from 'lucide-react';
import { useLocale } from 'next-intl';
import { correctSupplierReceipt } from '@/app/actions/suppliers';
import type { SaleInvoiceSnapshot } from '@/lib/sale-invoice-correction';
import type { SupplierReceiptSnapshot } from '@/lib/supplier-receipt-correction';
import {
  cancelSaleInvoice,
  cancelSupplierReceipt,
  correctSaleInvoice,
  getOrderEditorOptions,
  listOrderDrafts,
  manageOrderDraft,
  manageSupplierReturn,
  type SupplierCancellationQuote,
  type SupplierReturnQuote,
} from '@/app/actions/order-drafts';
import { getPaymentMethodLabel, normalizePaymentMethod, roundCurrency } from '@/lib/customer-payments';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import type { OrderDraft, OrderEditorOptions, OrderKind } from '@/lib/order-draft';

const fieldClass =
  'min-h-11 w-full min-w-0 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white';
const secondaryClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-neutral-300 px-3 text-sm font-bold hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800';
const primaryClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange-700 px-4 text-sm font-bold text-white hover:bg-orange-800 disabled:opacity-50';

const messages: Record<string, [string, string]> = {
  receipt_has_supplier_returns: [
    'التوريد مرتبط بمرتجع مورد. تغيير قيمته أو سحبه ممكن يغيّر أثر المرتجع، فالتعديل ده مقفول.',
    'This receipt has a supplier return. Changing its value or withdrawing it would affect that return.',
  ],
  invalid_supplier_return: [
    'راجع الكميات المتاحة للرد والمبلغ المدخل.',
    'Review the available quantities and the return amount.',
  ],
  supplier_return_credit_limit: [
    'قيمة المرتجع لازم تكون أكبر من صفر وفي حدود قيمة التوريد المتبقية.',
    'The return amount must be positive and within the remaining receipt value.',
  ],
  supplier_return_cash_acknowledgement: [
    'أكّد متابعة الاسترداد خارج النظام.',
    'Confirm that you will handle the recovery outside the app.',
  ],
  supplier_receipt_stock_used: [
    'اتسجل بيع أو صرف لبعض الأصناف بعد التوريد. الإلغاء الكامل ممكن يخصم بضاعة تخص توريد تاني، فالتأكيد مقفول.',
    'Items were sold or moved after this receipt. Cancellation is blocked because some of the current stock may come from another receipt.',
  ],
  supplier_cancel_acknowledgement: [
    'أكّد إنك هتراجع استرداد المبلغ المدفوع للمورد خارج النظام.',
    'Confirm that you will handle recovering the supplier payment outside the app.',
  ],
  invoice_edit_in_progress: [
    'فيه مسودة تعديل للفاتورة دي. افتح المسودة عشان تكمل أو تلغي.',
    'This invoice has an open edit draft. Open the draft to finish or cancel it.',
  ],
  cancel_payment_history: [
    'تعذّر عكس رصيد الفاتورة بأمان. راجع دفعات العميل ورصيده قبل الإلغاء.',
    'This invoice balance cannot be reversed safely. Review the customer’s payments and balance before cancelling.',
  ],
  cancel_payment_acknowledgement: [
    'أكّد مسؤوليتك عن رد المبلغ المقبوض قبل الإلغاء.',
    'Confirm how you will handle the payment already received.',
  ],
  forbidden: ['ليست لديك صلاحية تعديل هذا الأوردر.', 'You do not have permission to edit this order.'],
  invalid_order: [
    'راجع الأصناف والكميات والأسعار والمبلغ المدفوع.',
    'Check the products, quantities, prices and amount paid.',
  ],
  insufficient_stock: [
    'الكمية المتاحة في المخزن لا تكفي لتنفيذ الحركة.',
    'There is insufficient stock for this change.',
  ],
  has_refunds: [
    'الفاتورة مرتبطة بمرتجع مسجّل. يلزم تسوية المرتجع قبل إلغاء الفاتورة للتعديل.',
    'This invoice has a recorded refund. The refund must be resolved before the invoice can be withdrawn for editing.',
  ],
  sale_movement_missing: [
    'تعذّر تحديد حركة المخزون الأصلية لهذه الفاتورة.',
    'The original stock movement for this invoice could not be identified.',
  ],
  receipt_movement_missing: [
    'تعذّر العثور على حركة الاستلام الأصلية.',
    'The original stock receipt could not be found.',
  ],
  supplier_already_paid: [
    'إلغاء التوريد سيجعل المدفوع للمورد أكبر من المستحق. راجع الدفعات المرتبطة به أولًا.',
    'Withdrawing this receipt would leave the supplier overpaid. Review the recorded payments first.',
  ],
  order_missing: ['الأوردر غير موجود. حدّث القائمة.', 'This order no longer exists. Refresh the list.'],
  draft_closed: ['تم إنهاء المسودة بالفعل. حدّث القائمة.', 'This draft has already been closed. Refresh the list.'],
  contact_missing: ['حساب العميل أو المورد غير موجود.', 'The customer or supplier account could not be found.'],
  contact_exists: [
    'يوجد حساب عميل بنفس الاسم ورقم الهاتف بالفعل.',
    'A customer account already uses this name and phone number.',
  ],
  walk_in_requires_full_payment: [
    'الفاتورة بدون عميل لازم تكون مدفوعة بالكامل. اختار عميل لو فيه مبلغ متبقّي.',
    'A sale without a customer must be paid in full.',
  ],
  name_required: ['أدخل اسم العميل أو المورد.', 'Enter the customer or supplier name.'],
  balance_limit: ['الرصيد يتجاوز الحد المسموح به.', 'The balance exceeds the supported limit.'],
  invoice_changed: [
    'بيانات الفاتورة اتغيّرت. حمّل أحدث بيانات قبل الحفظ.',
    'This invoice has changed. Load the latest details before saving.',
  ],
  invoice_refunds_exceed_total: [
    'إجمالي الفاتورة بعد التصحيح أقل من قيمة المرتجعات المسجّلة.',
    'The corrected invoice total would be lower than the recorded refunds.',
  ],
  receipt_changed: [
    'بيانات التوريد اتغيّرت. حمّل أحدث بيانات قبل الحفظ.',
    'This receipt has changed. Load the latest details before saving.',
  ],
  supplier_history_conflict: [
    'التعديل هيخلي رصيد إحدى دفعات المورد اللاحقة بالسالب. راجع كشف الحساب أولًا.',
    'This change would leave a later supplier entry with a negative balance. Review the supplier ledger first.',
  ],
  ledger_order_ambiguous: [
    'حركات قديمة ليها نفس وقت التسجيل. راجع ترتيبها قبل التعديل.',
    'Older supplier entries share the same posting time and need review.',
  ],
  ledger_changed: ['فيه عملية تانية على الحساب. حاول مرة تانية.', 'Another change is in progress. Try again.'],
  receipt_already_paid: [
    'القيمة الجديدة أقل من الدفعات المسجّلة. راجع حساب المورد قبل تخفيض السعر.',
    'The new amount would leave this receipt or supplier overpaid. Review the recorded payments before reducing the price.',
  ],
  save_failed: ['تعذّر تنفيذ العملية. حاول مرة أخرى.', 'The operation could not be completed. Try again.'],
};

function invalidateOrderLists() {
  mobileCache.invalidateTags([
    MOBILE_CACHE_TAGS.INVOICES,
    MOBILE_CACHE_TAGS.CUSTOMERS,
    MOBILE_CACHE_TAGS.INVENTORY,
    MOBILE_CACHE_TAGS.PRODUCTS,
    MOBILE_CACHE_TAGS.DEBTS,
    MOBILE_CACHE_TAGS.DASHBOARD,
    MOBILE_CACHE_TAGS.ANALYTICS,
    MOBILE_CACHE_TAGS.PROFITS,
    MOBILE_CACHE_TAGS.SALES,
    MOBILE_CACHE_TAGS.INCOMING,
    MOBILE_CACHE_TAGS.LOGS,
    MOBILE_CACHE_TAGS.STOCKTAKE,
    MOBILE_CACHE_TAGS.MOVEMENTS,
    MOBILE_CACHE_TAGS.STAFF,
  ]);
}

function refreshCorrectionCaches(kind: OrderKind) {
  const categories = [MOBILE_CACHE_TAGS.DASHBOARD, MOBILE_CACHE_TAGS.DEBTS, MOBILE_CACHE_TAGS.LOGS];
  const affected =
    kind === 'sale'
      ? [
          MOBILE_CACHE_TAGS.INVOICES,
          MOBILE_CACHE_TAGS.CUSTOMERS,
          MOBILE_CACHE_TAGS.ANALYTICS,
          MOBILE_CACHE_TAGS.PROFITS,
        ]
      : [MOBILE_CACHE_TAGS.INCOMING];
  mobileCache.invalidateTags([...categories, ...affected]);
}

function correctionMessage(kind: OrderKind, isAr: boolean) {
  if (kind === 'sale') return isAr ? 'تم حفظ تصحيح الفاتورة.' : 'Invoice corrections saved.';
  return isAr ? 'تم حفظ تصحيح التوريد.' : 'Receipt corrections saved.';
}

export function EditReceiptButton({ onClick }: { onClick: () => void }) {
  const isAr = useLocale() === 'ar';
  return (
    <button type="button" className={secondaryClass} onClick={onClick}>
      <FilePenLine aria-hidden size={16} /> {isAr ? 'تعديل التوريد' : 'Edit receipt'}
    </button>
  );
}

type OrderChange = 'begin' | 'save' | 'discard' | 'correct' | 'cancel' | 'return';
type OrderEditMode = 'choose' | 'correct' | 'withdraw' | 'cancel' | 'return';

type Selection = { id: string; resume?: boolean };
type DraftList = Awaited<ReturnType<typeof listOrderDrafts>>;

export function OrderEditing({
  kind,
  supplierId,
  orderId,
  onClose,
  onChanged,
}: {
  kind: OrderKind;
  supplierId?: string;
  orderId: string | null;
  onClose: () => void;
  onChanged: () => void | Promise<void>;
}) {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const [drafts, setDrafts] = useState<DraftList>([]);
  const [draftError, setDraftError] = useState(false);
  const [resuming, setResuming] = useState<Selection | null>(null);
  const [status, setStatus] = useState('');
  const selection = resuming ?? (orderId ? { id: orderId } : null);

  useEffect(() => {
    let active = true;
    void listOrderDrafts(kind, supplierId)
      .then((rows) => {
        if (active) setDrafts(rows);
      })
      .catch(() => {
        if (active) setDraftError(true);
      });
    return () => {
      active = false;
    };
  }, [kind, supplierId]);

  const label = (arabic: string, english: string) => (isAr ? arabic : english);
  async function changed(stage: OrderChange, id?: string) {
    if (stage === 'correct') {
      refreshCorrectionCaches(kind);
      setStatus(correctionMessage(kind, isAr));
      await onChanged();
      return;
    }
    invalidateOrderLists();
    if (stage === 'save') setStatus(label('تم حفظ الأوردر الجديد.', 'The new order was saved.'));
    if (stage === 'return') setStatus(label('تم تسجيل مرتجع المورد.', 'Supplier return recorded.'));
    if (stage === 'cancel')
      setStatus(
        kind === 'sale'
          ? label('تم إلغاء فاتورة البيع.', 'Sale invoice cancelled.')
          : label('تم إلغاء توريد المورد.', 'Supplier receipt cancelled.'),
      );
    if (stage === 'discard') setStatus(label('تم إلغاء الأوردر نهائيًا.', 'The order was cancelled.'));
    const [updated] = await Promise.allSettled([
      listOrderDrafts(kind, supplierId),
      Promise.resolve().then(onChanged),
    ]);
    if (updated.status === 'fulfilled') {
      setDrafts(updated.value);
      setDraftError(false);
    } else {
      if (id && stage !== 'begin') setDrafts((rows) => rows.filter((row) => row.id !== id));
      setDraftError(true);
    }
  }

  function handleOrderDialogClose() {
    setResuming(null);
    onClose();
  }
  return (
    <>
      <div aria-live="polite">
        {status && <p className="mb-2 text-sm font-semibold text-green-700 dark:text-green-400">{status}</p>}
      </div>
      {draftError && (
        <p role="status" className="mb-2 text-sm">
          {isAr
            ? 'تعذّر تحميل المسودات. حدّث الصفحة للمحاولة مرة أخرى.'
            : 'Could not load drafts. Refresh the page to try again.'}
        </p>
      )}
      {drafts.length > 0 && (
        <section
          aria-label={isAr ? 'مسودات التعديل' : 'Edit drafts'}
          className="mb-3 space-y-2 rounded-2xl border border-orange-400/50 p-3"
        >
          <h2 className="text-sm font-bold">{isAr ? 'مسودات التعديل' : 'Edit drafts'}</h2>
          <ul className="space-y-1">
            {drafts.map((draft) => {
              function handleSetResuming() {
                return setResuming({ id: draft.id, resume: true });
              }
              return (
                <li key={draft.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    {draft.name || (isAr ? 'عميل نقدي' : 'Walk-in customer')}
                    {' · '}
                    {formatOrderDate(draft.date, locale)}
                    {' · '}
                    {money(draft.totalAmount, locale)}
                  </span>
                  <button type="button" className={secondaryClass} onClick={handleSetResuming}>
                    <FilePenLine aria-hidden size={16} /> {isAr ? 'استكمال التعديل' : 'Resume editing'}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {selection && (
        <OrderDialog
          key={selection.id}
          kind={kind}
          selection={selection}
          onChanged={changed}
          onClose={handleOrderDialogClose}
        />
      )}
    </>
  );
}

function formatOrderDate(value: string, locale: string) {
  const date = new Date(/Z$|[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z');
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Cairo',
  }).format(date);
}

function money(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP', maximumFractionDigits: 2 }).format(
    value,
  );
}

function dialogTitle(mode: OrderEditMode, sale: boolean, label: (ar: string, en: string) => string) {
  if (mode === 'return') return label('مرتجع مورد', 'Supplier return');
  if (mode === 'cancel')
    return sale
      ? label('إلغاء فاتورة البيع', 'Cancel sale invoice')
      : label('إلغاء التوريد', 'Cancel supplier receipt');
  return sale
    ? label('تعديل فاتورة البيع', 'Edit sale invoice')
    : label('تعديل توريد المورد', 'Edit supplier receipt');
}

function OrderDialog({
  kind,
  selection,
  onClose,
  onChanged,
}: {
  kind: OrderKind;
  selection: Selection;
  onClose: () => void;
  onChanged: (stage: OrderChange, id?: string) => Promise<void>;
}) {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const isSale = kind === 'sale';
  const dialogRef = useRef<HTMLDialogElement>(null);
  const originalFocus = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const [original, setOriginal] = useState<OrderDraft | null>(null);
  const [options, setOptions] = useState<OrderEditorOptions | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [discarding, setDiscarding] = useState(false);
  const [editMode, setEditMode] = useState<OrderEditMode>(selection.resume ? 'withdraw' : 'choose');
  const errorText = error && (messages[error] ?? messages.save_failed)[isAr ? 0 : 1];

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    originalFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element.showModal();
    return () => {
      element.close();
      if (originalFocus.current?.isConnected) originalFocus.current.focus({ preventScroll: true });
    };
  }, []);

  const draftId = selection.id;
  const resume = selection.resume;
  useEffect(() => {
    if (!resume) return;
    let active = true;
    void Promise.all([manageOrderDraft(kind, draftId, 'read'), getOrderEditorOptions(kind)])
      .then(([result, catalog]) => {
        if (!active) return;
        if ('original' in result) {
          setOriginal(result.original);
          setOptions(catalog);
        } else {
          setError('error' in result ? result.error : 'save_failed');
        }
      })
      .catch(() => {
        if (active) setError('save_failed');
      });
    return () => {
      active = false;
    };
  }, [kind, draftId, resume]);

  async function begin() {
    if (working) return;
    setWorking(true);
    setError('');
    try {
      // Load choices before withdrawing the order so a load error leaves it intact.
      const catalog = await getOrderEditorOptions(kind);
      const result = await manageOrderDraft(kind, selection.id, 'begin');
      if (!('original' in result)) {
        setError('error' in result ? result.error : 'save_failed');
        return;
      }
      setOriginal(result.original);
      setOptions(catalog);
      await onChanged('begin', selection.id);
    } catch {
      setError('save_failed');
    } finally {
      setWorking(false);
    }
  }

  async function finish(operation: 'save' | 'discard', input?: object) {
    if (working) return;
    setWorking(true);
    setError('');
    try {
      const result = await manageOrderDraft(kind, selection.id, operation, input);
      if ('error' in result) {
        setError(result.error);
        return;
      }
      await onChanged(operation, selection.id);
      onClose();
    } catch {
      setError('save_failed');
    } finally {
      setWorking(false);
    }
  }

  const label = (arabic: string, english: string) => (isAr ? arabic : english);
  const confirmTitle = dialogTitle(editMode, isSale, label);

  function requestClose() {
    if (!working) onClose();
  }

  function handleBegin() {
    return void begin();
  }
  function returnToChoices() {
    setEditMode('choose');
  }
  const withdrawalPrompt = (
    <StartOrderEdit
      isAr={isAr}
      resume={resume}
      working={working}
      errorText={errorText}
      onBegin={handleBegin}
      onClose={resume ? requestClose : returnToChoices}
    />
  );

  function handleDialogCancel(event: React.SyntheticEvent<HTMLDialogElement, Event>) {
    event.preventDefault();
    requestClose();
  }
  function handleSetEditMode() {
    return setEditMode('choose');
  }
  async function handleOrderCorrectionSaved() {
    await onChanged('correct');
    onClose();
  }
  async function handleOrderCancellationCancelled() {
    await onChanged('cancel', selection.id);
    onClose();
  }
  async function handleSupplierReturnFormSaved() {
    await onChanged('return', selection.id);
    onClose();
  }
  function handleFinish(input: object) {
    return void finish('save', input);
  }
  function handleFinish2() {
    return void finish('discard');
  }
  return (
    <dialog
      ref={dialogRef}
      dir={label('rtl', 'ltr')}
      aria-labelledby={titleId}
      onCancel={handleDialogCancel}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-3xl overflow-hidden rounded-2xl border border-neutral-300 bg-white p-0 text-neutral-950 shadow-xl backdrop:bg-black/65 open:flex open:flex-col dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
    >
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
        <div>
          <h2 id={titleId} className="text-lg font-bold">
            {confirmTitle}
          </h2>
          {original && (
            <p className="text-sm text-neutral-600 dark:text-neutral-300">
              {formatOrderDate(original.supplyDate ?? original.date, locale)}
            </p>
          )}
        </div>
        <button
          type="button"
          className={secondaryClass}
          disabled={working}
          onClick={requestClose}
          aria-label={label('إغلاق', 'Close')}
        >
          <X aria-hidden size={18} />
        </button>
      </header>
      {editMode === 'choose' && <OrderEditChoice kind={kind} isAr={isAr} onChoose={setEditMode} />}
      {editMode === 'correct' && (
        <OrderCorrection
          kind={kind}
          orderId={selection.id}
          locale={locale}
          working={working}
          onWorking={setWorking}
          onBack={handleSetEditMode}
          onSaved={handleOrderCorrectionSaved}
        />
      )}
      {editMode === 'cancel' && (
        <OrderCancellation
          kind={kind}
          orderId={selection.id}
          locale={locale}
          working={working}
          onWorking={setWorking}
          onBack={handleSetEditMode}
          onCancelled={handleOrderCancellationCancelled}
        />
      )}
      {editMode === 'return' && (
        <SupplierReturnForm
          receiptId={selection.id}
          locale={locale}
          working={working}
          onWorking={setWorking}
          onBack={handleSetEditMode}
          onSaved={handleSupplierReturnFormSaved}
        />
      )}
      {editMode === 'withdraw' && !original && withdrawalPrompt}
      {editMode === 'withdraw' && original && options && (
        <OrderForm
          kind={kind}
          original={original}
          options={options}
          locale={locale}
          working={working}
          errorText={errorText}
          discarding={discarding}
          onDiscarding={setDiscarding}
          onSave={handleFinish}
          onDiscard={handleFinish2}
        />
      )}
    </dialog>
  );
}

function StartOrderEdit({
  isAr,
  resume,
  working,
  errorText,
  onBegin,
  onClose,
}: {
  isAr: boolean;
  resume?: boolean;
  working: boolean;
  errorText: string;
  onBegin: () => void;
  onClose: () => void;
}) {
  return (
    <div className="min-h-0 space-y-4 overflow-y-auto p-4">
      {!resume && (
        <>
          <p className="text-sm">
            {isAr
              ? 'بدء التعديل هيلغي الأوردر الحالي ويرجّع أثره على المخزون والحساب. هتفتح مسودة بنفس البيانات والتاريخ. الحفظ هيعمل أوردر جديد، والتجاهل هيلغي الأوردر نهائيًا.'
              : 'Starting the edit withdraws the current order and reverses its stock and balance changes. The draft opens with the original details and date. Save creates a new order. Discard cancels it permanently.'}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={secondaryClass} disabled={working} onClick={onClose}>
              {isAr ? 'رجوع' : 'Go back'}
            </button>
            <button type="button" className={primaryClass} disabled={working} onClick={onBegin}>
              {working && <Loader2 aria-hidden size={16} className="animate-spin" />}
              {isAr ? 'تأكيد وبدء التعديل' : 'Confirm and start editing'}
            </button>
          </div>
        </>
      )}
      {resume && !errorText && <p role="status">{isAr ? 'جاري فتح المسودة…' : 'Opening draft…'}</p>}
      {errorText && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {errorText}
        </p>
      )}
    </div>
  );
}

type EditLine = { key: number; productId: string; quantity: string; unitPrice: string };

function OrderForm({
  kind,
  original,
  options,
  locale,
  working,
  errorText,
  discarding,
  onDiscarding,
  onSave,
  onDiscard,
}: {
  kind: OrderKind;
  original: OrderDraft;
  options: OrderEditorOptions;
  locale: string;
  working: boolean;
  errorText: string;
  discarding: boolean;
  onDiscarding: (value: boolean) => void;
  onSave: (input: object) => void;
  onDiscard: () => void;
}) {
  const isAr = locale === 'ar';
  const isSale = kind === 'sale';
  const formId = useId();
  const nextKey = useRef(original.items.length);
  const [lines, setLines] = useState<EditLine[]>(() =>
    original.items.map((item, key) => ({
      key,
      productId: item.productId,
      quantity: String(item.quantity),
      unitPrice: item.unitPrice == null ? '' : String(item.unitPrice),
    })),
  );
  const [paid, setPaid] = useState(String(original.amountPaid));
  const [manualTotal, setManualTotal] = useState(String(original.totalAmount));
  useUnsavedChanges(
    paid !== String(original.amountPaid) ||
      manualTotal !== String(original.totalAmount) ||
      lines.length !== original.items.length ||
      lines.some((line, i) => {
        const item = original.items[i];
        return (
          !item ||
          line.productId !== item.productId ||
          line.quantity !== String(item.quantity) ||
          line.unitPrice !== String(item.unitPrice ?? '')
        );
      }),
    locale,
  );
  const allPriced = lines.length > 0 && lines.every((line) => line.unitPrice.trim() !== '');
  const calculatedTotal = roundCurrency(
    lines.reduce((sum, line) => sum + roundCurrency(Number(line.quantity) * Number(line.unitPrice)), 0),
  );
  const total = isSale || allPriced ? calculatedTotal : Number(manualTotal);

  function updateLine(key: number, change: Partial<EditLine>) {
    setLines((rows) => rows.map((line) => (line.key === key ? { ...line, ...change } : line)));
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working || discarding) return;
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? '');
    onSave({
      name: text('name'),
      phone: text('phone'),
      address: text('address'),
      method: text('method'),
      amountPaid: Number(paid),
      totalAmount: total,
      locationId: text('locationId') || null,
      itemsSummary: text('itemsSummary'),
      notes: text('notes'),
      items: lines.map((line) => ({
        productId: line.productId,
        quantity: Number(line.quantity),
        unitPrice: line.unitPrice === '' ? null : Number(line.unitPrice),
      })),
    });
  }

  function handleOrderItemFieldsaddLine() {
    const key = nextKey.current++;
    setLines((rows) => [...rows, { key, productId: '', quantity: '1', unitPrice: '' }]);
  }
  function handleSetLines(key: number) {
    return setLines((rows) => rows.filter((row) => row.key !== key));
  }
  function handleSetManualTotal(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setManualTotal(event.target.value);
  }
  function handleSetPaid(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setPaid(event.target.value);
  }
  return (
    <>
      <form id={formId} className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4" onSubmit={save}>
        <p className="rounded-xl bg-orange-50 px-3 py-2 text-sm text-orange-950 dark:bg-orange-950/60 dark:text-orange-100">
          {isAr
            ? 'الأوردر الأصلي اتلغى. احفظ لإنشاء أوردر جديد، أو أغلق للرجوع للمسودة لاحقًا. إغلاق الصفحة لا يحفظ تغييرات الحقول.'
            : 'The original order was withdrawn. Save to create a new order, or close to resume the original draft later. Closing does not save field changes.'}
        </p>
        <OrderContactFields
          kind={kind}
          original={original}
          options={options}
          hasItems={lines.length > 0}
          disabled={working || discarding}
          isAr={isAr}
        />
        <OrderItemFields
          isSale={isSale}
          isAr={isAr}
          disabled={working || discarding}
          lines={lines}
          products={options.products}
          updateLine={updateLine}
          addLine={handleOrderItemFieldsaddLine}
          removeLine={handleSetLines}
        />
        <fieldset disabled={working || discarding} className="grid min-w-0 gap-3 sm:grid-cols-2">
          {!isSale && (
            <>
              <label className="grid gap-1 text-sm font-semibold">
                {isAr ? 'وصف البضاعة' : 'Goods description'}
                <input
                  name="itemsSummary"
                  maxLength={1000}
                  defaultValue={original.itemsSummary ?? ''}
                  className={fieldClass}
                />
              </label>
              <label className="grid gap-1 text-sm font-semibold">
                {isAr ? 'ملاحظات' : 'Notes'}
                <input name="notes" maxLength={1000} defaultValue={original.notes ?? ''} className={fieldClass} />
              </label>
              {!allPriced && (
                <label className="grid gap-1 text-sm font-semibold">
                  {isAr ? 'قيمة التوريد' : 'Receipt total'}
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    required
                    value={manualTotal}
                    onChange={handleSetManualTotal}
                    className={fieldClass}
                  />
                </label>
              )}
            </>
          )}
          <label className="grid gap-1 text-sm font-semibold">
            {isAr ? 'المبلغ المدفوع' : 'Amount paid'}
            <input
              type="number"
              inputMode="decimal"
              required
              min="0"
              max={isSale ? undefined : total}
              step="0.01"
              value={paid}
              onChange={handleSetPaid}
              className={fieldClass}
            />
          </label>
        </fieldset>
      </form>
      <OrderFormFooter
        locale={locale}
        formId={formId}
        total={total}
        due={roundCurrency(total - Number(paid))}
        emptySale={isSale && lines.length === 0}
        working={working}
        errorText={errorText}
        discarding={discarding}
        onDiscarding={onDiscarding}
        onDiscard={onDiscard}
      />
    </>
  );
}

function OrderContactFields({
  kind,
  original,
  options,
  hasItems,
  disabled,
  isAr,
}: {
  kind: OrderKind;
  original: OrderDraft;
  options: OrderEditorOptions;
  hasItems: boolean;
  disabled: boolean;
  isAr: boolean;
}) {
  const isSale = kind === 'sale';
  const warehouse =
    options.locations.find((location) => location.id === original.locationId) ??
    options.locations.find((location) => location.type === 'WAREHOUSE');
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm font-semibold">
        {isSale
          ? localizedText(isAr, 'اسم العميل', 'Customer name')
          : localizedText(isAr, 'اسم المورد', 'Supplier name')}
        <input
          name="name"
          required={!isSale}
          maxLength={200}
          defaultValue={original.name ?? ''}
          className={fieldClass}
        />
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        {isAr ? 'رقم الموبايل' : 'Phone number'}
        <input
          name="phone"
          type="tel"
          dir="ltr"
          maxLength={60}
          defaultValue={original.phone ?? ''}
          className={fieldClass}
        />
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        {isAr ? 'العنوان' : 'Address'}
        <input name="address" maxLength={300} defaultValue={original.address ?? ''} className={fieldClass} />
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        {isAr ? 'طريقة الدفع' : 'Payment method'}
        <select name="method" defaultValue={original.method} className={fieldClass}>
          {(isSale ? ['CASH', 'INSTAPAY', 'CREDIT'] : ['CASH', 'INSTAPAY', 'TRANSFER', 'OTHER']).map((method) => (
            <option key={method} value={method}>
              {method === 'CREDIT'
                ? localizedText(isAr, 'آجل', 'Credit')
                : getPaymentMethodLabel(normalizePaymentMethod(method), isAr)}
            </option>
          ))}
        </select>
      </label>
      {!isSale && hasItems && (
        <div className="grid gap-1 text-sm font-semibold">
          <span>{isAr ? 'المخزن' : 'Stock location'}</span>
          <span className={fieldClass}>{warehouse?.name ?? (isAr ? 'المخزن الرئيسي' : 'Main warehouse')}</span>
          <input type="hidden" name="locationId" value={original.locationId ?? ''} />
        </div>
      )}
    </fieldset>
  );
}

function OrderItemFields({
  isSale,
  isAr,
  disabled,
  lines,
  products,
  updateLine,
  addLine,
  removeLine,
}: {
  isSale: boolean;
  isAr: boolean;
  disabled: boolean;
  lines: EditLine[];
  products: OrderEditorOptions['products'];
  updateLine: (key: number, change: Partial<EditLine>) => void;
  addLine: () => void;
  removeLine: (key: number) => void;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="mb-2 text-sm font-bold">{isAr ? 'الأصناف' : 'Items'}</legend>
      {lines.map((line, index) => {
        function handleSelectChange(event: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
          const product = products.find((entry) => entry.id === event.target.value);
          updateLine(line.key, {
            productId: event.target.value,
            unitPrice: isSale && product ? String(product.baseSellingPrice) : '',
          });
        }
        function handleUpdateLine(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
          return updateLine(line.key, { quantity: event.target.value });
        }
        function handleUpdateLine2(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
          return updateLine(line.key, { unitPrice: event.target.value });
        }
        function handleRemoveLine() {
          return removeLine(line.key);
        }
        return (
          <fieldset
            key={line.key}
            aria-label={isAr ? `الصنف ${index + 1}` : `Item ${index + 1}`}
            className="grid min-w-0 grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-xl border border-neutral-200 p-2 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto] dark:border-neutral-800"
          >
            <label className="col-span-3 grid min-w-0 gap-1 text-xs font-semibold sm:col-span-1">
              {isAr ? 'المنتج' : 'Product'}
              <select required value={line.productId} onChange={handleSelectChange} className={fieldClass}>
                <option value="">{isAr ? 'اختر منتجًا' : 'Choose a product'}</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name} ({product.sku})
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-xs font-semibold">
              {isAr ? 'الكمية' : 'Quantity'}
              <input
                type="number"
                inputMode="numeric"
                required
                min="1"
                step="1"
                value={line.quantity}
                onChange={handleUpdateLine}
                className={fieldClass}
              />
            </label>
            <label className="grid min-w-0 gap-1 text-xs font-semibold">
              {isAr ? 'سعر الوحدة' : 'Unit price'}
              <input
                type="number"
                inputMode="decimal"
                required={isSale}
                min="0"
                step="any"
                value={line.unitPrice}
                onChange={handleUpdateLine2}
                className={fieldClass}
              />
            </label>
            <button
              type="button"
              className={secondaryClass}
              aria-label={isAr ? `حذف الصنف ${index + 1}` : `Remove item ${index + 1}`}
              onClick={handleRemoveLine}
            >
              <Trash2 aria-hidden size={16} />
            </button>
          </fieldset>
        );
      })}
      <button
        type="button"
        disabled={lines.length >= (isSale ? 500 : 50)}
        className={secondaryClass}
        onClick={addLine}
      >
        <Plus aria-hidden size={16} /> {isAr ? 'إضافة صنف' : 'Add item'}
      </button>
    </fieldset>
  );
}

function OrderFormFooter({
  locale,
  formId,
  total,
  due,
  emptySale,
  working,
  errorText,
  discarding,
  onDiscarding,
  onDiscard,
}: {
  locale: string;
  formId: string;
  total: number;
  due: number;
  emptySale: boolean;
  working: boolean;
  errorText: string;
  discarding: boolean;
  onDiscarding: (value: boolean) => void;
  onDiscard: () => void;
}) {
  const isAr = locale === 'ar';
  function handleOnDiscarding() {
    return onDiscarding(true);
  }
  function handleOnDiscarding2() {
    return onDiscarding(false);
  }
  return (
    <footer className="shrink-0 space-y-2 border-t border-neutral-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-neutral-800">
      {errorText && (
        <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">
          {errorText}
        </p>
      )}
      {!discarding && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm" aria-live="polite">
            <span>
              {isAr ? 'الإجمالي' : 'Total'} <strong>{money(total, locale)}</strong>
            </span>
            <span>
              {isAr ? 'المتبقي على الأوردر' : 'Order balance'} <strong>{money(due, locale)}</strong>
            </span>
          </div>
          <div className="grid gap-2 sm:flex sm:justify-end">
            <button
              type="button"
              disabled={working}
              className={secondaryClass + ' text-red-700 dark:text-red-300'}
              onClick={handleOnDiscarding}
            >
              {isAr ? 'تجاهل وإلغاء الأوردر' : 'Discard and cancel order'}
            </button>
            <button type="submit" form={formId} disabled={working || emptySale} className={primaryClass}>
              {working && <Loader2 aria-hidden size={16} className="animate-spin" />}
              {isAr ? 'تأكيد وحفظ أوردر جديد' : 'Confirm and save new order'}
            </button>
          </div>
        </>
      )}
      {discarding && (
        <div className="space-y-2">
          <p role="status" className="text-sm">
            {isAr
              ? 'سيُلغى الأوردر نهائيًا وتُغلق المسودة.'
              : 'This will permanently cancel the order and close the draft.'}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" disabled={working} className={secondaryClass} onClick={handleOnDiscarding2}>
              {isAr ? 'متابعة التعديل' : 'Keep editing'}
            </button>
            <button
              type="button"
              disabled={working}
              className={primaryClass + ' bg-red-700 hover:bg-red-800'}
              onClick={onDiscard}
            >
              {working && <Loader2 aria-hidden size={16} className="animate-spin" />}
              {isAr ? 'تأكيد إلغاء الأوردر' : 'Confirm cancellation'}
            </button>
          </div>
        </div>
      )}
    </footer>
  );
}

function OrderEditChoice({
  kind,
  isAr,
  onChoose,
}: {
  kind: OrderKind;
  isAr: boolean;
  onChoose: (mode: OrderEditMode) => void;
}) {
  const label = (arabic: string, english: string) => (isAr ? arabic : english);
  const sale = kind === 'sale';
  const copy = sale
    ? {
        correct: label('تعديل السعر وبيانات العميل', 'Correct prices and customer details'),
        correctHint: label(
          'التصحيح على نفس الفاتورة، والكميات وحركة المخزون ثابتة.',
          'Corrects the same invoice and keeps quantities and stock movement intact.',
        ),
        withdrawHint: label(
          'يفتح مسودة بعد عكس الفاتورة والمخزون.',
          'Withdraws the invoice and reverses its stock movement before opening a draft.',
        ),
      }
    : {
        correct: label('تعديل السعر وبيانات المورد', 'Correct prices and supplier details'),
        correctHint: label(
          'الأصناف والكميات وحركة المخزون ثابتة، حتى لو اتباع جزء من التوريد.',
          'Keeps products, quantities and stock movement intact, even after part of the receipt has sold.',
        ),
        withdrawHint: label(
          'يفتح مسودة بعد عكس التوريد، إذا كان المخزون يسمح.',
          'Withdraws the receipt and opens a draft when stock allows.',
        ),
      };
  function handleCorrectChange() {
    return onChoose('correct');
  }
  function handleWithdrawChange() {
    return onChoose('withdraw');
  }
  function handleReturnChange() {
    return onChoose('return');
  }
  function handleCancelChange() {
    return onChoose('cancel');
  }
  return (
    <div className="min-h-0 grid gap-3 overflow-y-auto p-4 sm:grid-cols-2">
      <button
        type="button"
        onClick={handleCorrectChange}
        className="rounded-xl border border-orange-400 bg-orange-50 p-4 text-start hover:bg-orange-100 dark:border-orange-700 dark:bg-orange-950/60 dark:hover:bg-orange-950"
      >
        <strong className="block">{copy.correct}</strong>
        <span className="mt-1 block text-sm text-neutral-700 dark:text-neutral-300">{copy.correctHint}</span>
      </button>
      <button
        type="button"
        onClick={handleWithdrawChange}
        className="rounded-xl border border-neutral-300 p-4 text-start hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
      >
        <strong className="block">{label('تعديل الأصناف أو الكميات', 'Change products or quantities')}</strong>
        <span className="mt-1 block text-sm text-neutral-700 dark:text-neutral-300">{copy.withdrawHint}</span>
      </button>
      {!sale && (
        <button
          type="button"
          onClick={handleReturnChange}
          className="rounded-xl border border-neutral-300 p-4 text-start hover:bg-neutral-100 sm:col-span-2 dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          <strong className="block">{label('مرتجع مورد', 'Supplier return')}</strong>
          <span className="mt-1 block text-sm">
            {label(
              'رد الأصناف المتاحة ومراجعة خصمها من حساب المورد.',
              'Return available items and preview the supplier credit.',
            )}
          </span>
        </button>
      )}
      <button
        type="button"
        onClick={handleCancelChange}
        className="rounded-xl border border-red-300 p-4 text-start text-red-800 hover:bg-red-50 sm:col-span-2 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/60"
      >
        <strong className="block">
          {sale ? label('إلغاء الفاتورة', 'Cancel invoice') : label('إلغاء التوريد', 'Cancel receipt')}
        </strong>
        <span className="mt-1 block text-sm">
          {sale
            ? label(
                'إلغاء نهائي يرجّع الأصناف للمخزن ويعكس رصيد الفاتورة.',
                'Permanently cancel the invoice, return the items to stock, and reverse its balance.',
              )
            : label(
                'راجع أثر الإلغاء على المخزون وحساب المورد قبل التأكيد.',
                'Review the effect on stock and the supplier balance before confirming.',
              )}
        </span>
      </button>
    </div>
  );
}

function OrderCancellation({
  kind,
  orderId,
  locale,
  working,
  onWorking,
  onBack,
  onCancelled,
}: {
  kind: OrderKind;
  orderId: string;
  locale: string;
  working: boolean;
  onWorking: (working: boolean) => void;
  onBack: () => void;
  onCancelled: () => Promise<void>;
}) {
  const isAr = locale === 'ar';
  const sale = kind === 'sale';
  const cancelOrder = sale ? cancelSaleInvoice : cancelSupplierReceipt;
  const [quote, setQuote] = useState<
    SupplierCancellationQuote | { version: string; totalAmount: number; amountPaid: number } | null
  >(null);
  const receipt = quote && 'stock' in quote ? quote : null;
  const [error, setError] = useState('');
  const [paymentAcknowledged, setPaymentAcknowledged] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    void cancelOrder(orderId)
      .then((result) => {
        if (!active) return;
        if ('version' in result) setQuote(result);
        else setError('error' in result ? result.error : 'save_failed');
      })
      .catch(() => {
        if (active) setError('save_failed');
      });
    return () => {
      active = false;
    };
  }, [cancelOrder, orderId]);

  async function confirm() {
    if (!quote || receipt?.blocker || saving.current) return;
    saving.current = true;
    onWorking(true);
    setError('');
    try {
      const result = await cancelOrder(orderId, { version: quote.version, paymentAcknowledged });
      if ('error' in result) setError(result.error);
      else if ('id' in result) await onCancelled();
      else setError('save_failed');
    } catch {
      setError('save_failed');
    } finally {
      saving.current = false;
      onWorking(false);
    }
  }

  const language = isAr ? 0 : 1;
  const label = (arabic: string, english: string) => (isAr ? arabic : english);
  function handleSetPaymentAcknowledged(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setPaymentAcknowledged(event.target.checked);
  }
  function handleConfirm() {
    return void confirm();
  }
  return (
    <div className="min-h-0 space-y-4 overflow-y-auto p-4">
      <p className="text-sm">
        {sale
          ? label(
              'بعد التأكيد، الأصناف ترجع لمكان البيع، ومستحق الفاتورة يتشال من رصيد العميل. الإلغاء نهائي.',
              'Confirmation returns the items to their original stock location and removes this invoice’s debt from the customer balance. This is permanent.',
            )
          : label(
              'الإلغاء نهائي. الأرقام دي بتوضح الأثر المتوقع لو الإلغاء اتنفّذ.',
              'Cancellation is permanent. These figures show its expected effect if it can proceed.',
            )}
      </p>
      {sale && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
          {label(
            'يُعكس أثر البيع فقط. أي تعديل يدوي للرصيد السابق يبقى في حساب العميل كتسوية مستقلة.',
            'Only the sale is reversed. Any manual change to the opening balance remains on the customer account as a separate adjustment.',
          )}
        </p>
      )}
      {!quote && !error && (
        <p role="status" className="text-sm">
          {label('جاري مراجعة الفاتورة…', 'Checking the invoice…')}
        </p>
      )}
      {quote && (
        <dl className="flex flex-wrap gap-4 rounded-xl border border-neutral-200 p-3 text-sm dark:border-neutral-800">
          <div>
            <dt>{sale ? label('إجمالي الفاتورة', 'Invoice total') : label('إجمالي التوريد', 'Receipt total')}</dt>
            <dd className="font-bold">{money(quote.totalAmount, locale)}</dd>
          </div>
          <div>
            <dt>
              {sale
                ? label('المبلغ المقبوض', 'Payment received')
                : label('المدفوع للمورد', 'Paid to the supplier')}
            </dt>
            <dd className="font-bold">{money(quote.amountPaid, locale)}</dd>
          </div>
        </dl>
      )}
      {sale && quote && (
        <p className="text-sm font-semibold">
          {label('قيمة المديونية التي ستُعكس', 'Invoice debt to reverse')} ·{' '}
          {money(quote.totalAmount - quote.amountPaid, locale)}
        </p>
      )}
      {receipt && <SupplierCancellationImpact receipt={receipt} locale={locale} />}
      {quote && !receipt?.blocker && quote.amountPaid > 0 && (
        <label className="flex min-h-11 items-center gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/60 dark:text-amber-100">
          <input
            type="checkbox"
            checked={paymentAcknowledged}
            disabled={working}
            onChange={handleSetPaymentAcknowledged}
          />
          <span>
            {sale
              ? label(
                  'أؤكد إلغاء القيد وسأتولى رد المبلغ المقبوض للعميل خارج النظام.',
                  'I confirm that I’ll handle returning the payment to the customer outside the app.',
                )
              : label(
                  'أؤكد إلغاء القيد وسأراجع استرداد المبلغ المدفوع من المورد خارج النظام.',
                  'I confirm that I’ll handle recovering the supplier payment outside the app.',
                )}
          </span>
        </label>
      )}
      {(error || receipt?.blocker) && (
        <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">
          {(messages[error || receipt?.blocker || ''] ?? messages.save_failed)[language]}
        </p>
      )}
      <div className="grid gap-2 sm:flex sm:justify-end">
        <button type="button" className={secondaryClass} disabled={working} onClick={onBack}>
          {label('رجوع', 'Go back')}
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={
            working ||
            !quote ||
            Boolean(receipt?.blocker) ||
            error === 'receipt_changed' ||
            error === 'invoice_changed' ||
            (quote.amountPaid > 0 && !paymentAcknowledged)
          }
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-red-700 px-4 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-50"
        >
          {working && <Loader2 size={16} className="animate-spin" aria-hidden />}
          {sale
            ? label('تأكيد إلغاء الفاتورة', 'Confirm cancellation')
            : label('تأكيد إلغاء التوريد', 'Confirm receipt cancellation')}
        </button>
      </div>
    </div>
  );
}

function SupplierCancellationImpact({ receipt, locale }: { receipt: SupplierCancellationQuote; locale: string }) {
  const isAr = locale === 'ar';
  const number = new Intl.NumberFormat(locale);
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-neutral-200 p-3 text-sm dark:border-neutral-800">
        <div>
          <dt>{isAr ? 'رصيد المورد الحالي' : 'Current supplier balance'}</dt>
          <dd className="font-bold">{money(receipt.balanceBefore, locale)}</dd>
        </div>
        <div>
          <dt>{isAr ? 'الرصيد لو تم الإلغاء' : 'Balance if cancelled'}</dt>
          <dd className="font-bold">{money(receipt.balanceAfter, locale)}</dd>
        </div>
      </dl>
      {receipt.stock.length ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
          <table className="w-full text-start text-sm">
            <caption className="px-3 py-2 text-start font-bold">
              {isAr ? 'المخزن' : 'Warehouse'} · {receipt.warehouse}
            </caption>
            <thead className="border-y border-neutral-200 text-xs dark:border-neutral-800">
              <tr>
                {(isAr
                  ? ['الصنف', 'المتاح', 'هيتخصم', 'المتبقي']
                  : ['Product', 'In stock', 'Deduct', 'Remaining']
                ).map((label) => (
                  <th key={label} scope="col" className="px-3 py-2 text-start">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {receipt.stock.map((line) => (
                <tr key={line.id} className="border-b border-neutral-200 last:border-0 dark:border-neutral-800">
                  <th scope="row" className="px-3 py-2 text-start">
                    {line.name}
                    <span className="block text-xs font-normal">{line.sku}</span>
                  </th>
                  {[line.before, line.quantity, line.after].map((value, index) => (
                    <td key={index} className="px-3 py-2 tabular-nums">
                      {number.format(value)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm">
          {isAr
            ? 'التوريد ده اتسجّل في الحساب فقط، فالمخزون هيفضل زي ما هو.'
            : 'This receipt was recorded in the supplier account only. Stock stays unchanged.'}
        </p>
      )}
    </div>
  );
}

function SupplierReturnForm({
  receiptId,
  locale,
  working,
  onWorking,
  onBack,
  onSaved,
}: {
  receiptId: string;
  locale: string;
  working: boolean;
  onWorking: (value: boolean) => void;
  onBack: () => void;
  onSaved: () => Promise<void>;
}) {
  const ar = locale === 'ar';
  const [quote, setQuote] = useState<SupplierReturnQuote | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState('');
  const [recoverOutside, setRecoverOutside] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<{ key: string; id: string } | null>(null);
  const saving = useRef(false);
  const credit = roundCurrency(Number(amount));
  const recovery = Math.max(0, roundCurrency(credit - (quote?.balance ?? 0)));
  const items = Object.entries(quantities)
    .filter(([, quantity]) => Number(quantity) > 0)
    .map(([productId, quantity]) => ({ productId, quantity: Number(quantity) }));

  const invalidQuantity = quote?.lines.some((line) => {
    const quantity = Number(quantities[line.id] || 0);
    return !Number.isInteger(quantity) || quantity < 0 || quantity > line.available;
  });
  const invalidAmount = Boolean(quote && amount && (credit <= 0 || credit > quote.creditLimit));

  useEffect(() => {
    let active = true;
    void manageSupplierReturn(receiptId)
      .then((result) => {
        if (!active) return;
        if ('version' in result) setQuote(result);
        else setError('error' in result ? result.error : 'save_failed');
      })
      .catch(() => {
        if (active) setError('save_failed');
      });
    return () => {
      active = false;
    };
  }, [receiptId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quote || !items.length || invalidQuantity || invalidAmount || saving.current) return;
    saving.current = true;
    onWorking(true);
    setError('');
    try {
      const payload = { version: quote.version, amount: credit, items, recoverOutside };
      const key = JSON.stringify(payload);
      if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
      const result = await manageSupplierReturn(receiptId, { ...payload, requestId: request.current.id });
      if ('error' in result) setError(result.error);
      else if ('id' in result) await onSaved();
      else setError('save_failed');
    } catch {
      setError('save_failed');
    } finally {
      saving.current = false;
      onWorking(false);
    }
  }

  function handleSetAmount(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    setAmount(event.target.value);
    setRecoverOutside(false);
  }
  function handleSetRecoverOutside(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setRecoverOutside(event.target.checked);
  }
  return (
    <form onSubmit={submit} className="min-h-0 space-y-4 overflow-y-auto p-4">
      {!quote && !error && <p role="status">{ar ? 'جاري مراجعة التوريد…' : 'Checking the receipt…'}</p>}
      {quote && (
        <>
          <p className="text-sm">
            {ar ? 'المخزن' : 'Warehouse'} · <strong>{quote.warehouse}</strong>
          </p>
          <p className="text-sm">
            {ar
              ? 'المتاح للرد محسوب بعد خصم حركات الصرف اللاحقة للصنف من كمية التوريد.'
              : 'Available to return accounts for later outgoing stock of the same product.'}
          </p>
          {quote.lines.map((line) => {
            function handleSetQuantities(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
              return setQuantities({ ...quantities, [line.id]: event.target.value });
            }
            return (
              <div
                key={line.id}
                className="grid gap-2 rounded-xl border border-neutral-200 p-3 sm:grid-cols-[1fr_9rem] dark:border-neutral-800"
              >
                <div>
                  <strong>
                    {line.name} · {line.sku}
                  </strong>
                  <p className="text-sm">
                    {ar ? 'متاح للرد' : 'Available to return'} {line.available}
                  </p>
                  <p className="text-sm">
                    {ar ? 'المخزون بعد الرد' : 'Stock after return'} {line.stock} →{' '}
                    {invalidQuantity ? '—' : line.stock - Number(quantities[line.id] || 0)}
                  </p>
                </div>
                <label className="grid gap-1 text-sm">
                  {ar ? 'كمية الرد' : 'Return quantity'}
                  <input
                    aria-label={ar ? `كمية رد ${line.name}` : `Return quantity for ${line.name}`}
                    type="number"
                    min="0"
                    max={line.available}
                    step="1"
                    value={quantities[line.id] ?? ''}
                    placeholder="0"
                    disabled={!line.available || working}
                    onChange={handleSetQuantities}
                    className={fieldClass}
                  />
                </label>
              </div>
            );
          })}
          <label className="grid gap-1 text-sm font-medium">
            {ar ? 'قيمة المرتجع المتفق عليها' : 'Agreed return value'}
            <input
              type="number"
              min="0.01"
              max={quote.creditLimit}
              step="0.01"
              value={amount}
              required
              disabled={working || !quote.creditLimit}
              onChange={handleSetAmount}
              className={fieldClass}
            />
          </label>
          <p className="text-sm">
            {ar ? 'الحد المتبقي من قيمة التوريد' : 'Remaining receipt value'} {money(quote.creditLimit, locale)}
          </p>
          <p className="text-sm font-bold">
            {ar ? 'رصيد المورد قبل وبعد' : 'Supplier balance before and after'}{' '}
            <bdi>
              {money(quote.balance, locale)} → {money(Math.max(0, roundCurrency(quote.balance - credit)), locale)}
            </bdi>
          </p>
          {recovery > 0 && (
            <label className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/60 dark:text-amber-100">
              <input
                type="checkbox"
                checked={recoverOutside}
                onChange={handleSetRecoverOutside}
                disabled={working}
              />
              {ar ? 'هتابع استرداد الفرق خارج النظام' : 'I’ll handle recovering the difference outside the app'} ·{' '}
              {money(recovery, locale)}
            </label>
          )}
        </>
      )}
      {invalidQuantity && (
        <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">
          {ar
            ? 'أدخل عددًا صحيحًا لا يتجاوز الكمية المتاحة للرد.'
            : 'Enter a whole quantity within the available return limit.'}
        </p>
      )}
      {invalidAmount && (
        <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">
          {ar
            ? 'أدخل قيمة موجبة في حدود القيمة المتبقية للتوريد.'
            : 'Enter a positive value within the remaining receipt value.'}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">
          {(messages[error] ?? messages.save_failed)[ar ? 0 : 1]}
        </p>
      )}
      <div className="grid gap-2 sm:flex sm:justify-end">
        <button type="button" onClick={onBack} disabled={working} className={secondaryClass}>
          {ar ? 'رجوع' : 'Go back'}
        </button>
        <button
          type="submit"
          disabled={
            working ||
            error === 'receipt_changed' ||
            !quote ||
            items.length === 0 ||
            invalidQuantity ||
            invalidAmount ||
            credit <= 0 ||
            (recovery > 0 && !recoverOutside)
          }
          className={primaryClass}
        >
          {ar ? 'تأكيد مرتجع المورد' : 'Confirm supplier return'}
        </button>
      </div>
    </form>
  );
}

type CorrectionItem = {
  key: string;
  name: string;
  sku: string;
  quantity: number;
  unitPrice: number | null;
  subtotal?: number;
};
type CorrectionSnapshot = Omit<SupplierReceiptSnapshot, 'items' | 'name'> & {
  name: string | null;
  items: CorrectionItem[];
  linkedCustomer?: boolean;
};

function invoiceCorrectionSnapshot(invoice: SaleInvoiceSnapshot): CorrectionSnapshot {
  return { ...invoice, items: invoice.items.map((item) => ({ ...item, key: item.id })) };
}

function OrderCorrection({
  kind,
  orderId,
  locale,
  working,
  onWorking,
  onBack,
  onSaved,
}: {
  kind: OrderKind;
  orderId: string;
  locale: string;
  working: boolean;
  onWorking: (value: boolean) => void;
  onBack: () => void;
  onSaved: () => Promise<void>;
}) {
  const isAr = locale === 'ar';
  const [record, setRecord] = useState<CorrectionSnapshot | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    const request = kind === 'sale' ? correctSaleInvoice(orderId) : correctSupplierReceipt(orderId);
    void request
      .then((result) => {
        if (!active) return;
        if ('invoice' in result) setRecord(invoiceCorrectionSnapshot(result.invoice));
        else if ('receipt' in result) {
          setRecord({
            ...result.receipt,
            items: result.receipt.items.map((item) => ({ ...item, key: item.productId })),
          });
        } else setError('error' in result ? result.error : 'save_failed');
      })
      .catch(() => {
        if (active) setError('save_failed');
      });
    return () => {
      active = false;
    };
  }, [kind, orderId, revision]);

  function reload() {
    setRecord(null);
    setError('');
    setRevision((value) => value + 1);
  }

  async function save(input: object) {
    onWorking(true);
    setError('');
    try {
      const action = kind === 'sale' ? correctSaleInvoice : correctSupplierReceipt;
      const result = await action(orderId, input);
      if ('id' in result) await onSaved();
      else setError('error' in result ? result.error : 'save_failed');
    } catch {
      setError('save_failed');
    } finally {
      onWorking(false);
    }
  }

  const errorText = error && (messages[error] ?? messages.save_failed)[isAr ? 0 : 1];
  if (record) {
    return (
      <OrderCorrectionForm
        kind={kind}
        record={record}
        locale={locale}
        working={working}
        errorText={errorText}
        stale={error === 'receipt_changed' || error === 'invoice_changed'}
        onReload={reload}
        onBack={onBack}
        onSave={save}
      />
    );
  }
  return (
    <div className="space-y-3 p-4">
      {errorText ? (
        <p role="alert">{errorText}</p>
      ) : (
        <p role="status">{isAr ? 'جاري تحميل البيانات…' : 'Loading order details…'}</p>
      )}
      {errorText && (
        <button type="button" onClick={reload} className={secondaryClass}>
          {isAr ? 'إعادة المحاولة' : 'Retry'}
        </button>
      )}
    </div>
  );
}

function orderCorrectionCopy(sale: boolean, isAr: boolean) {
  return sale
    ? {
        explainer: localizedText(
          isAr,
          'التصحيح على نفس الفاتورة. فرق الإجمالي بيتحسب في الرصيد، والكميات والمدفوعات والمرتجعات المسجّلة ثابتة.',
          'The invoice stays in place. The price difference adjusts the balance. Quantities, recorded payments and refunds stay fixed.',
        ),
        name: localizedText(isAr, 'اسم العميل', 'Customer name'),
        total: localizedText(isAr, 'إجمالي الفاتورة', 'Invoice total'),
      }
    : {
        explainer: localizedText(
          isAr,
          'التصحيح بيتسجل على نفس التوريد. فرق الإجمالي بيتحسب على رصيد المورد، والكميات والمدفوعات ثابتة.',
          'Corrections are saved on this receipt. The total difference adjusts the supplier balance. Quantities and recorded payments stay fixed.',
        ),
        name: localizedText(isAr, 'اسم المورد', 'Supplier name'),
        total: localizedText(isAr, 'إجمالي التوريد', 'Receipt total'),
      };
}

function serializeCorrection(
  record: CorrectionSnapshot,
  prices: Record<string, string>,
  total: number,
  sale: boolean,
  data: FormData,
) {
  const changes = record.items.flatMap((item) => {
    const value = prices[item.key];
    const unitPrice = value === '' ? null : Number(value);
    return unitPrice === item.unitPrice ? [] : [{ key: item.key, unitPrice }];
  });
  const contact = { version: record.version, name: data.get('name'), phone: data.get('phone') };
  if (sale) return { ...contact, prices: changes.map(({ key, unitPrice }) => ({ itemId: key, unitPrice })) };
  return {
    ...contact,
    totalAmount: total,
    prices: changes.map(({ key, unitPrice }) => ({ productId: key, unitPrice })),
  };
}

function OrderCorrectionForm({
  kind,
  record,
  locale,
  working,
  errorText,
  stale,
  onReload,
  onBack,
  onSave,
}: {
  kind: OrderKind;
  record: CorrectionSnapshot;
  locale: string;
  working: boolean;
  errorText: string;
  stale: boolean;
  onReload: () => void;
  onBack: () => void;
  onSave: (input: object) => Promise<void>;
}) {
  const isAr = locale === 'ar';
  const formId = useId();
  const sale = kind === 'sale';
  const copy = orderCorrectionCopy(sale, isAr);
  const [prices, setPrices] = useState(() =>
    Object.fromEntries(record.items.map((item) => [item.key, item.unitPrice?.toString() ?? ''])),
  );
  const [total, setTotal] = useState(String(record.totalAmount));

  function changePrice(key: string, value: string) {
    const next = { ...prices, [key]: value };
    setPrices(next);
    const correctedTotal = sale ? getCorrectedInvoiceTotal(record, next) : getCorrectedReceiptTotal(record, next);
    if (correctedTotal !== null) setTotal(correctedTotal.toFixed(2));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working || stale) return;
    const data = new FormData(event.currentTarget);
    void onSave(serializeCorrection(record, prices, Number(total), sale, data));
  }

  function handleSetTotal(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setTotal(event.target.value);
  }
  return (
    <>
      <form id={formId} onSubmit={submit} className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4">
        <p className="rounded-xl bg-orange-50 px-3 py-2 text-sm text-orange-950 dark:bg-orange-950/60 dark:text-orange-100">
          {copy.explainer}
        </p>
        <fieldset disabled={working || stale} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">
            {copy.name}
            <input
              className={fieldClass}
              name="name"
              defaultValue={record.name ?? ''}
              required={!sale || record.linkedCustomer}
              maxLength={sale ? 200 : 140}
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            {isAr ? 'رقم الموبايل' : 'Phone number'}
            <input
              className={fieldClass}
              name="phone"
              defaultValue={record.phone ?? ''}
              type="tel"
              dir="ltr"
              maxLength={60}
            />
          </label>
        </fieldset>
        {record.items.length > 0 && (
          <OrderCorrectionItems
            sale={sale}
            items={record.items}
            prices={prices}
            onPriceChange={changePrice}
            disabled={working || stale}
            isAr={isAr}
          />
        )}
        <div className="grid items-end gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">
            {copy.total}
            <input
              className={fieldClass}
              type="number"
              inputMode="decimal"
              min={sale ? 0 : 0.01}
              step="0.01"
              required
              readOnly={sale}
              value={total}
              disabled={working || stale}
              onChange={handleSetTotal}
            />
          </label>
          <dl className="flex flex-wrap justify-between gap-2 rounded-xl border border-neutral-200 p-2 text-sm dark:border-neutral-800">
            <div>
              <dt>{isAr ? 'المدفوع المسجّل' : 'Recorded payment'}</dt>
              <dd className="font-bold">{money(record.amountPaid, locale)}</dd>
            </div>
            <div>
              <dt>{isAr ? 'فرق الإجمالي' : 'Change in total'}</dt>
              <dd className="font-bold">{money(roundCurrency(Number(total) - record.totalAmount), locale)}</dd>
            </div>
          </dl>
        </div>
      </form>
      <footer className="shrink-0 space-y-2 border-t border-neutral-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-neutral-800">
        {errorText && (
          <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">
            {errorText}
          </p>
        )}
        <div className="grid gap-2 sm:flex sm:justify-end">
          <button type="button" className={secondaryClass} disabled={working} onClick={onBack}>
            {isAr ? 'رجوع' : 'Go back'}
          </button>
          {stale ? (
            <button type="button" className={primaryClass} onClick={onReload}>
              {isAr ? 'تحميل أحدث البيانات' : 'Load latest details'}
            </button>
          ) : (
            <button type="submit" className={primaryClass} form={formId} disabled={working}>
              {working && <Loader2 size={16} className="animate-spin" aria-hidden />}
              {isAr ? 'تأكيد وحفظ التصحيح' : 'Confirm and save correction'}
            </button>
          )}
        </div>
      </footer>
    </>
  );
}

function getCorrectedReceiptTotal(record: CorrectionSnapshot, prices: Record<string, string>) {
  if (record.items.every((item) => item.unitPrice !== null && prices[item.key] !== '')) {
    return roundCurrency(
      record.totalAmount +
        record.items.reduce((difference, item) => {
          const currentLine = roundCurrency(Number(prices[item.key]) * item.quantity);
          const oldLine = roundCurrency(Number(item.unitPrice) * item.quantity);
          return difference + currentLine - oldLine;
        }, 0),
    );
  }
  if (record.items.every((item) => prices[item.key] !== '')) {
    return roundCurrency(
      record.items.reduce((total, item) => total + roundCurrency(Number(prices[item.key]) * item.quantity), 0),
    );
  }
  return null;
}

function getCorrectedInvoiceTotal(record: CorrectionSnapshot, prices: Record<string, string>) {
  const delta = record.items.reduce((difference, item) => {
    const subtotal = item.subtotal ?? 0;
    const oldPrice = item.unitPrice ?? 0;
    const nextPrice = Number(prices[item.key]);
    if (prices[item.key] === '' || nextPrice === oldPrice) return difference;
    return difference + roundCurrency(subtotal + item.quantity * (nextPrice - oldPrice)) - subtotal;
  }, 0);
  return roundCurrency(record.totalAmount + delta);
}

function OrderCorrectionItems({
  sale,
  items,
  prices,
  onPriceChange,
  disabled,
  isAr,
}: {
  sale: boolean;
  items: CorrectionItem[];
  prices: Record<string, string>;
  onPriceChange: (id: string, value: string) => void;
  disabled: boolean;
  isAr: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="mb-2 text-sm font-bold">{isAr ? 'أسعار الأصناف' : 'Item prices'}</legend>
      {items.map((item) => {
        function handleOnPriceChange(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
          return onPriceChange(item.key, event.target.value);
        }
        return (
          <div
            key={item.key}
            className="grid min-w-0 items-center gap-2 rounded-xl border border-neutral-200 p-2 sm:grid-cols-2 dark:border-neutral-800"
          >
            <div className="min-w-0">
              <p className="break-words text-sm font-bold">
                {item.name} <span className="text-xs font-normal">({item.sku})</span>
              </p>
              <p className="text-sm">
                {isAr ? 'الكمية' : 'Quantity'} <strong>{item.quantity}</strong>
              </p>
            </div>
            <label className="grid min-w-0 gap-1 text-sm font-semibold">
              {isAr ? 'سعر الوحدة' : 'Unit price'}
              <input
                className={fieldClass}
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                required={sale}
                value={prices[item.key]}
                onChange={handleOnPriceChange}
                placeholder={isAr ? 'غير مسجّل' : 'Not recorded'}
                aria-label={isAr ? `سعر الوحدة لـ ${item.name}` : `Unit price for ${item.name}`}
              />
            </label>
          </div>
        );
      })}
    </fieldset>
  );
}
