'use client';

import { type ReactNode, useEffect, useId, useState } from 'react';
import { getSupplierReceiptStockOptions } from '@/app/actions/suppliers';
import { MAX_RECEIPT_STOCK_LINES } from '@/lib/supplier-receipt-stock';

type StockOptions = Awaited<ReturnType<typeof getSupplierReceiptStockOptions>>;

const buttonClass = 'min-h-11 text-start text-sm font-semibold text-orange-700 hover:underline dark:text-orange-300';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm font-medium">
      <span className="block">{label}</span>
      {children}
    </label>
  );
}

function ProductFields({ prefix, isAr, options, inputClass }: {
  prefix: string;
  isAr: boolean;
  options: StockOptions;
  inputClass: string;
}) {
  const [newCategory, setNewCategory] = useState(options.categories.length === 0);

  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={isAr ? 'اسم المنتج الجديد' : 'New product name'}>
          <input name={`${prefix}.name`} required maxLength={200} className={inputClass} />
        </Field>
        <Field label={isAr ? 'كود المنتج (SKU)' : 'Product SKU'}>
          <input name={`${prefix}.sku`} required maxLength={80} dir="auto" className={inputClass} />
        </Field>
      </div>

      <div>
        {newCategory ? (
          <Field label={isAr ? 'اسم التصنيف الجديد' : 'New category name'}>
            <input name={`${prefix}.newCategoryName`} required maxLength={120} className={inputClass} />
          </Field>
        ) : (
          <Field label={isAr ? 'التصنيف' : 'Category'}>
            <select name={`${prefix}.categoryId`} required className={inputClass}>
              <option value="">{isAr ? 'اختر تصنيفًا' : 'Choose a category'}</option>
              {options.categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </Field>
        )}
        {options.categories.length > 0 && (
          <button type="button" className={buttonClass} onClick={() => setNewCategory((value) => !value)}>
            {newCategory
              ? (isAr ? 'اختيار تصنيف موجود' : 'Choose existing category')
              : (isAr ? '+ تصنيف جديد' : '+ New category')}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Field label={isAr ? 'تكلفة شراء الوحدة' : 'Unit purchase cost'}>
          <input name={`${prefix}.costPrice`} type="number" min="0" step="0.01" required className={inputClass} />
        </Field>
        <Field label={isAr ? 'سعر بيع الوحدة' : 'Unit selling price'}>
          <input name={`${prefix}.baseSellingPrice`} type="number" min="0" step="0.01" required className={inputClass} />
        </Field>
      </div>
    </>
  );
}

function StockLine({ rowId, number, options, isAr, inputClass, onRemove }: {
  rowId: number;
  number: number;
  options: StockOptions;
  isAr: boolean;
  inputClass: string;
  onRemove?: () => void;
}) {
  const [newProduct, setNewProduct] = useState(options.canCreateProducts && options.products.length === 0);
  const prefix = `stock.${rowId}`;

  return (
    <fieldset className="space-y-2 rounded-xl border border-neutral-300 p-3 dark:border-neutral-700">
      <legend className="px-1 text-sm font-semibold">{isAr ? `الصنف ${number}` : `Item ${number}`}</legend>
      <input type="hidden" name="stock.row" value={rowId} />

      {newProduct ? (
        <ProductFields prefix={prefix} isAr={isAr} options={options} inputClass={inputClass} />
      ) : (
        <Field label={isAr ? 'المنتج' : 'Product'}>
          <select name={`${prefix}.productId`} required className={inputClass}>
            <option value="">{isAr ? 'اختر منتجًا' : 'Choose a product'}</option>
            {options.products.map(({ id, name, sku }) => <option key={id} value={id}>{name} ({sku})</option>)}
          </select>
        </Field>
      )}
      {options.canCreateProducts && options.products.length > 0 && (
        <button type="button" className={buttonClass} onClick={() => setNewProduct((value) => !value)}>
          {newProduct
            ? (isAr ? 'اختيار منتج موجود' : 'Choose existing product')
            : (isAr ? '+ منتج جديد' : '+ New product')}
        </button>
      )}
      <Field label={isAr ? 'الكمية المستلمة' : 'Received quantity'}>
        <input name={`${prefix}.quantity`} type="number" min="1" max="2147483647" step="1" required defaultValue={1} className={inputClass} />
      </Field>
      {onRemove && (
        <button type="button" className={buttonClass} onClick={onRemove}>
          {isAr ? 'إزالة الصنف' : 'Remove item'}
        </button>
      )}
    </fieldset>
  );
}

export function SupplierReceiptStockFields({ isAr, inputClass, onReady }: {
  isAr: boolean;
  inputClass: string;
  onReady: (ready: boolean) => void;
}) {
  const checkboxId = useId();
  const [enabled, setEnabled] = useState(false);
  const [options, setOptions] = useState<StockOptions | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [rows, setRows] = useState([1]);
  const [nextRow, setNextRow] = useState(2);
  const available = options && (options.canCreateProducts || options.products.length > 0);

  useEffect(() => {
    onReady(!enabled || Boolean(available));
  }, [enabled, available, onReady]);

  async function loadOptions() {
    setStatus('loading');
    try {
      setOptions(await getSupplierReceiptStockOptions());
      setStatus('idle');
    } catch {
      setStatus('error');
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-neutral-300 p-3 dark:border-neutral-700">
      <label htmlFor={checkboxId} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
        <input
          id={checkboxId}
          name="linkStock"
          type="checkbox"
          className="size-4 accent-orange-700"
          checked={enabled}
          onChange={(event) => {
            setEnabled(event.target.checked);
            if (event.target.checked && !options && status !== 'loading') void loadOptions();
          }}
        />
        {isAr ? 'إضافة الأصناف المستلمة للمخزون' : 'Add received items to stock'}
      </label>

      {enabled && status === 'loading' && <p role="status">{isAr ? 'جاري تحميل خيارات المخزون…' : 'Loading stock options…'}</p>}
      {enabled && status === 'error' && (
        <button type="button" className={buttonClass} onClick={loadOptions}>
          {isAr ? 'تعذر تحميل خيارات المخزون. حاول مرة أخرى' : 'Could not load stock options. Retry'}
        </button>
      )}
      {enabled && options && !available && (
        <p role="status" className="text-sm">
          {isAr ? 'لا توجد منتجات مسجلة. إضافة منتج جديد تحتاج صلاحية المنتجات والأسعار.' : 'There are no products yet. Adding one requires Products & Pricing permission.'}
        </p>
      )}
      {options && available && (
        <fieldset hidden={!enabled} disabled={!enabled} className="space-y-3">
          {options.locations.length > 0 ? (
            <Field label={isAr ? 'مكان الاستلام' : 'Receiving location'}>
              <select name="stock.locationId" required defaultValue={options.locations.length === 1 ? options.locations[0].id : ''} className={inputClass}>
                <option value="">{isAr ? 'اختر مكان الاستلام' : 'Choose receiving location'}</option>
                {options.locations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </Field>
          ) : (
            <p className="text-sm">{isAr ? 'سيُنشأ المخزن الرئيسي عند حفظ أول توريد.' : 'The main warehouse will be created when you save the first receipt.'}</p>
          )}
          {rows.map((rowId, index) => (
            <StockLine
              key={rowId}
              rowId={rowId}
              number={index + 1}
              options={options}
              isAr={isAr}
              inputClass={inputClass}
              onRemove={rows.length > 1 ? () => setRows((current) => current.filter((id) => id !== rowId)) : undefined}
            />
          ))}
          <button
            type="button"
            className={buttonClass}
            disabled={rows.length >= MAX_RECEIPT_STOCK_LINES}
            onClick={() => {
              setRows((current) => [...current, nextRow]);
              setNextRow((current) => current + 1);
            }}
          >
            {isAr ? '+ أضف صنفًا آخر' : '+ Add another item'}
          </button>
        </fieldset>
      )}
    </div>
  );
}
