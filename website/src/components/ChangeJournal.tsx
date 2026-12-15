'use client';

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { journal } from '@/app/actions/journal';
import { type Change, type EditorData, cairo } from '@/lib/ledger';
import { useIntent } from '@/lib/use-intent';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';

const labels: Record<string, string> = {
  User: 'الموظفون',
  Customer: 'العملاء',
  Supplier: 'الموردون',
  Invoice: 'الفواتير',
  Inventory: 'المخزون',
  Product: 'الأصناف',
  Expense: 'المصروفات والرواتب',
  drawer: 'عدّ الخزنة',
  AuditLog: 'التسويات والدفعات',
  Refund: 'المرتجعات',
  RefundItem: 'بنود المرتجع',
  Transaction: 'حركات المخزون',
  TransactionItem: 'بنود الحركة',
  Category: 'الفئات',
  InvoiceItem: 'بنود الفاتورة',
  name: 'الاسم',
  sku: 'كود الصنف',
  unit: 'الوحدة',
  address: 'العنوان',
  phone: 'الهاتف',
  governorate: 'المحافظة',
  quantity: 'الكمية الفعلية',
  defectiveStock: 'الكمية التالفة',
  baseSalary: 'الراتب الأساسي',
  commissionRate: 'نسبة العمولة ككسر عشري',
  description: 'الوصف',
  amount: 'قيمة المصروف',
  date: 'التاريخ',
  category: 'الفئة',
  counted: 'آخر عدّ نقدي مسجل',
  costPrice: 'التكلفة',
  baseSellingPrice: 'السعر الأساسي',
  retailPrice: 'القطاعي',
  lowestRetailPrice: 'أقل قطاعي',
  wholesalePrice: 'الجملة',
  lowestWholesalePrice: 'أقل جملة',
  discountValue: 'خصم ثابت',
  amountPaid: 'المدفوع عند الإصدار',
  balance: 'الرصيد',
  currentBalance: 'الرصيد الحالي',
  previousBalance: 'الرصيد السابق',
  totalAmount: 'الإجمالي',
  UPDATE: 'تعديل',
  INSERT: 'إضافة',
  DELETE: 'حذف',
  permissions: 'الصلاحيات',
  role: 'الدور',
  action: 'الحركة',
  details: 'التفاصيل',
  reason: 'السبب',
};
const editable = ['Customer', 'Supplier', 'Invoice', 'Product', 'Inventory', 'Expense', 'User', 'drawer'];
const entities = [
  ...editable,
  'AuditLog',
  'Refund',
  'RefundItem',
  'Transaction',
  'TransactionItem',
  'Category',
  'InvoiceItem',
];
const reversible: Record<string, string[]> = {
  Expense: ['description', 'amount', 'category', 'date'],
  Product: [
    'costPrice',
    'baseSellingPrice',
    'wholesalePrice',
    'retailPrice',
    'lowestWholesalePrice',
    'lowestRetailPrice',
    'defectiveStock',
    'name',
    'sku',
    'unit',
  ],
  Customer: ['name', 'phone', 'address', 'governorate'],
  Supplier: ['name', 'phone', 'address'],
  Invoice: ['discountValue', 'amountPaid'],
  Inventory: ['quantity'],
  User: ['baseSalary', 'commissionRate'],
  drawer: ['counted'],
};
const textFields = ['name', 'sku', 'unit', 'address', 'phone', 'governorate', 'description', 'category', 'date'];
const input =
  'min-h-[44px] rounded-lg border border-neutral-400 bg-white px-2 py-2 text-sm text-neutral-900 dark:bg-neutral-900 dark:text-white w-full min-w-0';
const button =
  'min-h-[44px] rounded-lg bg-teal-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
const line =
  'min-h-[44px] rounded-lg border border-neutral-400 px-3 py-2 text-sm font-semibold disabled:opacity-50';
const str = (v: unknown) => {
  function resolveTypeof() {
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  }
  return v == null ? '—' : resolveTypeof();
};

function DisclosureLabel({ open, ar }: { open: boolean; ar: boolean }) {
  if (open) return ar ? 'إخفاء' : 'Hide';
  return ar ? 'عرض' : 'Show';
}

type UndoTarget = { row: Change; field: string };

function unchangedRecord(records: EditorData['records'], { row, field }: UndoTarget) {
  const current = records.find((item) => item.id === row.ref);
  if (!current || !(field in current.fields)) return;
  return current.fields[field] === row.after_row?.[field] ? current : undefined;
}

function fieldType(field: string) {
  if (field === 'date') return 'date';
  return textFields.includes(field) ? 'text' : 'number';
}

export function ChangeJournal() {
  const locale = useLocale(),
    ar = locale === 'ar';
  const label = (k: string) => (ar ? labels[k] || k : k.replace(/([a-z])([A-Z])/g, '$1 $2'));
  const [open, setOpen] = useState(false),
    [edit, setEdit] = useState(false);
  const [rows, setRows] = useState<Change[]>([]),
    [busy, setBusy] = useState(false);
  const [entity, setEntity] = useState(''),
    [search, setSearch] = useState(''),
    [origin, setOrigin] = useState('');
  const [start, setStart] = useState(''),
    [end, setEnd] = useState(''),
    [message, setMessage] = useState('');
  const [min, setMin] = useState(''),
    [max, setMax] = useState(''),
    [direction, setDirection] = useState('');
  const [records, setRecords] = useState<EditorData['records']>([]),
    [recordId, setRecordId] = useState('');
  const [field, setField] = useState(''),
    [value, setValue] = useState(''),
    [note, setNote] = useState('');
  const [undo, setUndo] = useState<number>();
  const intent = useIntent();
  const record = records.find((x) => x.id === recordId);
  const confirmDiscard = useUnsavedChanges(!!(record && (value || note)), locale);
  const failure = ar
    ? 'تعذر إتمام الطلب. راجع الصلاحية والقيمة والحركات اللاحقة ثم حدّث السجل.'
    : 'Check permissions, value and later activity, then refresh.';
  function clear() {
    setRecords([]);
    setRecordId('');
    setValue('');
    setField('');
    setNote('');
    setUndo(undefined);
  }
  async function load(before?: number) {
    if (busy || !confirmDiscard()) return;
    clear();
    setBusy(true);
    setMessage('');
    try {
      const res = await journal('journal', '', {
        search,
        entity,
        originFilter: origin,
        start,
        end,
        before,
        min,
        max,
        direction,
      });
      if ('changes' in res) setRows((old) => (before ? [...old, ...res.changes] : res.changes));
      else setMessage(failure);
    } catch {
      setMessage(failure);
    } finally {
      setBusy(false);
    }
  }
  function prepareUndo(matches: EditorData['records'], reverse: UndoTarget) {
    const current = unchangedRecord(matches, reverse);
    if (!current) {
      setMessage(
        ar ? 'القيمة تغيّرت لاحقًا أو تحتاج مسار تصحيح خاص.' : 'Changed since, or requires a dedicated correction.',
      );
      return;
    }
    setRecordId(current.id);
    setField(reverse.field);
    setUndo(reverse.row.seq);
    setValue(String(reverse.row.before_row?.[reverse.field]));
    setNote((ar ? 'عكس تعديل رقم ' : 'Reverse change #') + reverse.row.seq);
  }

  async function lookup(type = entity, q = search, reverse?: UndoTarget) {
    if (busy || !confirmDiscard()) return;
    setBusy(true);
    clear();
    setMessage('');
    try {
      const res = await journal('editor', '', { entity: type, search: q });
      if (!('records' in res)) {
        setMessage(failure);
        return;
      }
      setEdit(true);
      setEntity(type);
      setRecords(res.records);
      if (reverse) prepareUndo(res.records, reverse);
      else if (!res.records.length) setMessage(ar ? 'لا توجد نتائج' : 'No matches');
    } catch {
      setMessage(failure);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!record || busy || !field || !value.trim() || !note.trim()) return;
    if (!confirm(label(field) + ' • ' + str(record.fields[field]) + ' → ' + value + ' ?')) return;
    setBusy(true);
    const data = { entity, field, value, note, version: record.version, undo };
    try {
      const res = await journal('editor', record.id, { ...data, requestId: intent.id([record.id, data]) });
      if ('saved' in res) {
        clear();
        intent.done();
        setRows([]);
        setEdit(false);
        setSearch('');
        setMessage(ar ? 'تم حفظ التعديل. اضغط عرض السجل لمراجعته.' : 'Saved. Select Show history to review.');
      } else setMessage(failure);
    } catch {
      setMessage(failure);
    } finally {
      setBusy(false);
    }
  }

  const copy = ar
    ? { history: 'رجوع للسجل', edit: 'تعديل قيمة', search: 'بحث', show: 'عرض السجل' }
    : { history: 'Back to history', edit: 'Edit a value', search: 'Search', show: 'Show history' };

  function toggleJournal() {
    if (!open) {
      setOpen(true);
      void load();
      return;
    }
    if (!confirmDiscard()) return;
    clear();
    setOpen(false);
  }

  function switchMode() {
    if (!confirmDiscard()) {
      return;
    }
    clear();
    setMessage('');
    setSearch('');
    setEntity(edit ? '' : 'Customer');
    setEdit(!edit);
    setRows([]);
  }

  function renderFilters() {
    function handleSelectChange(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
      if (confirmDiscard()) {
        clear();
        setEntity(e.target.value);
        setRows([]);
      }
    }
    function handleSetSearch(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
      return setSearch(e.target.value);
    }
    function handleSetOrigin(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
      return setOrigin(e.target.value);
    }
    function handleSetStart(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
      return setStart(e.target.value);
    }
    function handleSetEnd(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
      return setEnd(e.target.value);
    }
    function handleSetDirection(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
      return setDirection(e.target.value);
    }
    function handleSetMin(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
      return setMin(e.target.value);
    }
    function handleSetMax(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
      return setMax(e.target.value);
    }
    return (
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <select
          className={input}
          aria-label={ar ? 'القسم' : 'Entity'}
          value={entity}
          onChange={handleSelectChange}
        >
          {!edit && <option value="">{ar ? 'كل الأقسام' : 'All entities'}</option>}
          {(edit ? editable : entities).map((k) => (
            <option key={k} value={k}>
              {label(k)}
            </option>
          ))}
        </select>
        <input
          className={input}
          value={search}
          aria-label={ar ? 'بحث' : 'Search'}
          placeholder={ar ? 'الاسم أو الرقم أو المنفّذ' : 'Name, ID or operator'}
          onChange={handleSetSearch}
        />
        {!edit && (
          <>
            <select
              aria-label={ar ? 'المصدر' : 'Source'}
              className={input}
              value={origin}
              onChange={handleSetOrigin}
            >
              <option value="">{ar ? 'كل المصادر' : 'All sources'}</option>
              <option value="web">Web</option>
              <option value="mobile">Mobile</option>
            </select>
            <label>
              {ar ? 'من • القاهرة' : 'From • Cairo'}
              <input className={input} type="datetime-local" value={start} onChange={handleSetStart} />
            </label>
            <label>
              {ar ? 'حتى • القاهرة' : 'Until • Cairo'}
              <input className={input} type="datetime-local" value={end} onChange={handleSetEnd} />
            </label>
            <select
              aria-label={ar ? 'نوع التعديل' : 'Direction'}
              className={input}
              value={direction}
              onChange={handleSetDirection}
            >
              <option value="">{ar ? 'كل الحركات' : 'All changes'}</option>
              {['increase', 'decrease', 'zero', 'undo'].map((k, i) => (
                <option key={k} value={k}>
                  {ar ? ['زيادة', 'تخفيض', 'تصفير', 'عكس'][i] : k}
                </option>
              ))}
            </select>
            <input
              className={input}
              aria-label={ar ? 'أقل فرق' : 'Min change'}
              placeholder={ar ? 'أقل فرق' : 'Min change'}
              type="number"
              min="0"
              value={min}
              onChange={handleSetMin}
            />
            <input
              className={input}
              aria-label={ar ? 'أكبر فرق' : 'Max change'}
              placeholder={ar ? 'أكبر فرق' : 'Max change'}
              type="number"
              min="0"
              value={max}
              onChange={handleSetMax}
            />
          </>
        )}
      </div>
    );
  }

  function renderEditor() {
    function handleSelectChange4(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
      if (confirmDiscard()) {
        setRecordId(e.target.value);
        setValue('');
        setNote('');
        setField('');
      }
    }
    function handleSelectChange5(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
      setField(e.target.value);
      setValue('');
    }
    function handleSetValue(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
      return setValue(e.target.value);
    }
    function handleSetNote(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
      return setNote(e.target.value);
    }
    function handleSave() {
      return void save();
    }
    return (
      <>
        {' '}
        {edit && records.length > 0 && (
          <div className="space-y-2">
            <p>
              {ar
                ? 'أول ٤٠ نتيجة. لتسوية رصيد عميل أو مورد افتح ملفه.'
                : 'First 40 matches. Adjust balances directly in the customer or supplier profile.'}
            </p>
            <select
              className={input}
              disabled={!!undo}
              aria-label={ar ? 'السجل' : 'Record'}
              value={recordId}
              onChange={handleSelectChange4}
            >
              <option value="">{ar ? 'اختر سجلًا' : 'Select record'}</option>
              {records.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · {r.id.slice(-8)}
                </option>
              ))}
            </select>
            {record && (
              <>
                <select
                  className={input}
                  disabled={!!undo}
                  aria-label={ar ? 'الحقل' : 'Field'}
                  value={field}
                  onChange={handleSelectChange5}
                >
                  <option value="">{ar ? 'اختر قيمة للتعديل' : 'Select field'}</option>
                  {Object.keys(record.fields).map((k) => (
                    <option key={k} value={k}>
                      {label(k)} · {str(record.fields[k])}
                    </option>
                  ))}
                </select>
                {field && (
                  <>
                    {field === 'counted' && (
                      <p>
                        {ar
                          ? 'رصيد العدّ اليدوي فقط. لا يتتبع حركة المدفوعات تلقائيًا.'
                          : 'Manual cash count only. It does not track receipts and payments automatically.'}
                      </p>
                    )}
                    {field === 'commissionRate' && <p>0.02 = 2%</p>}
                    {entity === 'Invoice' && (
                      <p>
                        {ar
                          ? 'تُرفض الفاتورة ذات المرتجعات أو الدفعات اللاحقة المتعارضة. الخصم بالقيمة على إجمالي البنود.'
                          : 'Conflicting payments and returns block changes. Discounts are fixed amounts.'}
                      </p>
                    )}
                    <label className="block">
                      {ar ? 'القيمة الجديدة' : 'New value'}
                      <input
                        className={input}
                        readOnly={!!undo}
                        value={value}
                        onChange={handleSetValue}
                        type={fieldType(field)}
                        step="any"
                      />
                    </label>
                    {value && (
                      <p className="break-all">
                        <bdi>
                          {str(record.fields[field])} → {value}
                        </bdi>{' '}
                        {typeof record.fields[field] === 'number' && (
                          <bdi> ({Number((Number(value) - Number(record.fields[field])).toFixed(6))})</bdi>
                        )}
                      </p>
                    )}
                    <label className="block">
                      {ar ? 'سبب التعديل' : 'Reason'}
                      <input className={input} maxLength={500} value={note} onChange={handleSetNote} />
                    </label>
                    <button
                      className={button}
                      type="button"
                      disabled={!note.trim() || !value.trim()}
                      onClick={handleSave}
                    >
                      {ar ? 'حفظ التعديل' : 'Save change'}
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </>
    );
  }

  function renderHistory() {
    function handleLoad() {
      return void load(rows.at(-1)?.seq);
    }
    return (
      <>
        {' '}
        {rows.map((r) => (
          <details
            className="min-w-0 break-all rounded-xl border border-neutral-300 p-3 dark:border-neutral-700"
            key={r.seq}
          >
            <summary className="cursor-pointer font-bold">
              #{r.seq} · {label(r.entity)} · {label(r.kind)} · {r.username || '—'} · {cairo(r.recorded, ar)}
            </summary>
            <p dir="auto">
              {r.ref} · {r.origin} {r.note} {r.undo_of ? '↩ #' + r.undo_of : ''}
            </p>
            {Object.keys({ ...r.before_row, ...r.after_row })
              .filter((k) => str(r.before_row?.[k]) !== str(r.after_row?.[k]))
              .map((k) => {
                function scrollToSection(e: React.MouseEvent<HTMLButtonElement, MouseEvent>) {
                  e.currentTarget.closest('section')?.scrollIntoView();
                  void lookup(r.entity, r.ref, { row: r, field: k });
                }
                return (
                  <div className="border-t py-2" key={k}>
                    {label(k)}　
                    <bdi>
                      {str(r.before_row?.[k])} → {str(r.after_row?.[k])}
                    </bdi>
                    {r.kind === 'UPDATE' &&
                      !r.undo_of &&
                      reversible[r.entity]?.includes(k) &&
                      r.before_row?.[k] != null && (
                        <button type="button" className={line} onClick={scrollToSection}>
                          {ar ? 'مراجعة العكس' : 'Review undo'}
                        </button>
                      )}
                  </div>
                );
              })}
          </details>
        ))}
        {rows.length >= 50 && (
          <button type="button" className={line} onClick={handleLoad}>
            {ar ? 'المزيد' : 'More'}
          </button>
        )}
      </>
    );
  }
  function refreshJournal() {
    return edit ? void lookup() : void load();
  }
  function resolveEdit() {
    if (edit) return copy.search;
    return copy.show;
  }
  return (
    <section
      data-testid="changes"
      className={open ? 'space-y-3 rounded-2xl border border-neutral-300 p-3 dark:border-neutral-700' : ''}
    >
      <button
        type="button"
        className="inline-flex min-h-[44px] items-center gap-3 rounded-xl border border-border bg-card px-4 py-2 text-start text-sm font-semibold hover:bg-secondary"
        aria-expanded={open}
        onClick={toggleJournal}
        disabled={busy}
      >
        {ar ? 'سجل التعديلات والتسويات' : 'Changes & adjustments'}{' '}
        <span aria-hidden className="inline-flex min-h-11 items-center rounded-lg bg-secondary px-4 text-base font-bold text-foreground">
          <DisclosureLabel open={open} ar={ar} />
        </span>
      </button>
      {open && (
        <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm">
          <button className={line} type="button" onClick={switchMode}>
            {edit ? copy.history : copy.edit}
          </button>
          {renderFilters()}
          <button className={button} type="button" onClick={refreshJournal}>
            {busy ? '…' : resolveEdit()}
          </button>
          {message && <p role="status">{message}</p>}
          {edit ? renderEditor() : renderHistory()}
        </fieldset>
      )}
    </section>
  );
}
