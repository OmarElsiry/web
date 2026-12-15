'use client';

import { localizedText } from '@/lib/localized-text';
import { type ReactNode, useEffect, useState } from 'react';
import { getSupplierReceiptStockOptions } from '@/app/actions/suppliers';
import { MAX_RECEIPT_STOCK_LINES } from '@/lib/supplier-receipt-stock';

type StockOptions = Awaited<ReturnType<typeof getSupplierReceiptStockOptions>>;

const buttonClass =
  'min-h-[44px] rounded-xl border border-border bg-card px-3 text-start text-sm font-semibold text-primary hover:bg-secondary dark:text-orange-300';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm font-medium">
      <span className="block">{label}</span>
      {children}
    </label>
  );
}

function CategoryField({
  prefix,
  isAr,
  options,
  inputClass,
}: {
  prefix: string;
  isAr: boolean;
  options: StockOptions;
  inputClass: string;
}) {
  const [newCategory, setNewCategory] = useState(options.categories.length === 0);

  function handleSetNewCategory() {
    return setNewCategory((value) => !value);
  }
  return (
    <div>
      {newCategory ? (
        <Field label={isAr ? 'اسم التصنيف الجديد' : 'New category name'}>
          <input name={`${prefix}.newCategoryName`} required maxLength={120} className={inputClass} />
        </Field>
      ) : (
        <Field label={isAr ? 'التصنيف' : 'Category'}>
          <select name={`${prefix}.categoryId`} required className={inputClass}>
            <option value="">{isAr ? 'اختر تصنيفًا' : 'Choose a category'}</option>
            {options.categories.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {options.categories.length > 0 && (
        <button type="button" className={buttonClass} onClick={handleSetNewCategory}>
          {newCategory
            ? localizedText(isAr, 'اختيار تصنيف موجود', 'Choose existing category')
            : localizedText(isAr, '+ تصنيف جديد', '+ New category')}
        </button>
      )}
    </div>
  );
}

function ProductFields({
  prefix,
  isAr,
  options,
  inputClass,
}: {
  prefix: string;
  isAr: boolean;
  options: StockOptions;
  inputClass: string;
}) {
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

      <CategoryField prefix={prefix} isAr={isAr} options={options} inputClass={inputClass} />

      <div className="grid grid-cols-2 gap-2">
        <Field label={isAr ? 'تكلفة شراء الوحدة' : 'Unit purchase cost'}>
          <input name={`${prefix}.costPrice`} type="number" min="0" step="0.01" required className={inputClass} />
        </Field>
        <Field label={isAr ? 'سعر بيع الوحدة' : 'Unit selling price'}>
          <input
            name={`${prefix}.baseSellingPrice`}
            type="number"
            min="0"
            step="0.01"
            required
            className={inputClass}
          />
        </Field>
      </div>
    </>
  );
}

function StockLine({
  rowId,
  number,
  options,
  isAr,
  inputClass,
  onRemove,
}: {
  rowId: number;
  number: number;
  options: StockOptions;
  isAr: boolean;
  inputClass: string;
  onRemove?: () => void;
}) {
  const [newProduct, setNewProduct] = useState(options.canCreateProducts && options.products.length === 0);
  const prefix = `stock.${rowId}`;

  function handleSetNewProduct() {
    return setNewProduct((value) => !value);
  }
  return (
    <fieldset className="space-y-2 rounded-xl border border-neutral-300 p-3 dark:border-neutral-700">
      <legend className="px-1 text-sm font-semibold">{isAr ? `الصنف ${number}` : `Item ${number}`}</legend>
      <input type="hidden" name="stock.row" value={rowId} />

      <div className={newProduct ? 'space-y-3' : 'grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]'}>
        {newProduct ? (
          <ProductFields prefix={prefix} isAr={isAr} options={options} inputClass={inputClass} />
        ) : (
          <Field label={isAr ? 'المنتج (مطلوب)' : 'Product (required)'}>
            <select name={`${prefix}.productId`} required className={inputClass}>
              <option value="">{isAr ? 'اختر منتجًا' : 'Choose a product'}</option>
              {options.products.map(({ id, name, sku }) => (
                <option key={id} value={id}>
                  {name} ({sku})
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={isAr ? 'عدد الوحدات المستلمة' : 'Quantity (units)'}>
          <input
            name={`${prefix}.quantity`}
            type="number"
            min="1"
            max="2147483647"
            step="1"
            required
            defaultValue={1}
            className={inputClass}
          />
        </Field>
      </div>
      {options.canCreateProducts && options.products.length > 0 && (
        <button type="button" className={buttonClass} onClick={handleSetNewProduct}>
          {newProduct
            ? localizedText(isAr, 'اختيار منتج موجود', 'Choose existing product')
            : localizedText(isAr, '+ منتج جديد', '+ New product')}
        </button>
      )}
      {onRemove && (
        <button type="button" className={buttonClass} onClick={onRemove}>
          {isAr ? 'إزالة الصنف' : 'Remove item'}
        </button>
      )}
    </fieldset>
  );
}

function ReceivingWarehouse({ warehouse, isAr }: { warehouse: StockOptions['warehouse']; isAr: boolean }) {
  if (!warehouse) {
    return (
      <p className="text-sm text-neutral-700 dark:text-neutral-200">
        {isAr ? 'سيُنشأ المخزن الرئيسي عند حفظ التوريد.' : 'Saving creates the main warehouse.'}
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 rounded-lg bg-neutral-100 px-3 py-2 dark:bg-neutral-800/70">
      <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
        {isAr ? 'المخزن' : 'Warehouse'}
      </span>
      <strong className="min-w-0 break-words text-sm" dir="auto">
        {warehouse.name}
      </strong>
    </div>
  );
}

export function SupplierReceiptStockFields({
  isAr,
  inputClass,
  onReady,
}: {
  isAr: boolean;
  inputClass: string;
  onReady: (ready: boolean) => void;
}) {
  const [options, setOptions] = useState<StockOptions | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [rows, setRows] = useState([1]);
  const [nextRow, setNextRow] = useState(2);
  const available = status === 'ready' && options && (options.canCreateProducts || options.products.length > 0);

  useEffect(() => {
    onReady(Boolean(available));
  }, [available, onReady]);

  useEffect(() => {
    let active = true;
    void getSupplierReceiptStockOptions()
      .then((loaded) => {
        if (!active) return;
        setOptions(loaded);
        setStatus('ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [retry]);

  function retryLoading() {
    setStatus('loading');
    setRetry((value) => value + 1);
  }
  function appendLine() {
    setRows((current) => [...current, nextRow]);
    setNextRow((current) => current + 1);
  }
  return (
    <section
      className="space-y-3 rounded-xl border border-neutral-300 p-3 dark:border-neutral-700"
      aria-label={isAr ? 'الأصناف المستلمة' : 'Received items'}
    >
      <div>
        <h3 className="text-sm font-bold">{isAr ? 'الأصناف المستلمة' : 'Received items'}</h3>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
          {isAr ? 'الكميات دي هتتضاف للمخزن عند الحفظ.' : 'Saving adds these quantities to the warehouse.'}
        </p>
      </div>

      {status === 'loading' && (
        <p role="status">{isAr ? 'جاري تحميل الأصناف والمخازن…' : 'Loading products and warehouses…'}</p>
      )}
      {status === 'error' && (
        <button type="button" className={buttonClass} onClick={retryLoading}>
          {isAr ? 'تعذر تحميل خيارات المخزون. حاول مرة أخرى' : 'Could not load stock options. Retry'}
        </button>
      )}
      {status === 'ready' && !available && (
        <p role="status" className="text-sm">
          {isAr
            ? 'لا توجد منتجات مسجلة. إضافة منتج جديد تحتاج صلاحية المنتجات والأسعار.'
            : 'There are no products yet. Adding one requires Products & Pricing permission.'}
        </p>
      )}
      {options && available && (
        <fieldset className="space-y-3">
          <ReceivingWarehouse warehouse={options.warehouse} isAr={isAr} />
          {rows.map((rowId, index) => {
            function removeLine() {
              setRows((current) => current.filter((id) => id !== rowId));
            }
            return (
              <StockLine
                key={rowId}
                rowId={rowId}
                number={index + 1}
                options={options}
                isAr={isAr}
                inputClass={inputClass}
                onRemove={rows.length > 1 ? removeLine : undefined}
              />
            );
          })}
          <button
            type="button"
            className={buttonClass}
            disabled={rows.length >= MAX_RECEIPT_STOCK_LINES}
            onClick={appendLine}
          >
            {isAr ? '+ أضف صنفًا آخر' : '+ Add another item'}
          </button>
        </fieldset>
      )}
    </section>
  );
}
