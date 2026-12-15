'use client';

import { useState } from 'react';
import { bulkAdjustProductPrices, previewProductPrices } from '@/app/actions/inventory';
import { validPriceChange, type PricePreview, type PriceTier } from '@/lib/bulk-pricing';

const labels = {
  ar: {
    stale: 'تغيّرت الأسعار أو الأصناف. أعد المعاينة.',
    error: 'تعذر إكمال العملية. تحقق من الاتصال والصلاحيات.',
    scope: 'يشمل التعديل كل الأصناف النشطة حتى لو كانت نتائج البحث محدودة. تظل التكلفة كما هي.',
    percent: 'نسبة التعديل (%)',
    range: 'أدخل نسبة موجبة للزيادة أو سالبة للتخفيض من ‎-100% إلى ‎+500%.',
    ALL: 'كل شرائح البيع',
    BASE: 'السعر الأساسي فقط',
    preview: 'معاينة الأسعار',
    count: 'عدد الأصناف المتأثرة',
    unchanged: 'لن تتغير أي أسعار.',
    product: 'الصنف / الشريحة',
    previous: 'السابق',
    next: 'الجديد',
    edit: 'تعديل',
    cancel: 'إلغاء',
    confirm: 'تأكيد تعديل الأسعار',
    review: 'معاينة التعديل',
  },
  en: {
    stale: 'Prices or products changed. Preview again.',
    error: 'Could not complete the request. Check your connection and permissions.',
    scope: 'Includes all active products, even outside search results. Costs stay unchanged.',
    percent: 'Price adjustment (%)',
    range: 'Enter a positive increase or negative discount from −100% to +500%.',
    ALL: 'All selling tiers',
    BASE: 'Base selling only',
    preview: 'Price preview',
    count: 'Products affected',
    unchanged: 'No prices would change.',
    product: 'Product / Tier',
    previous: 'Previous',
    next: 'New',
    edit: 'Edit',
    cancel: 'Cancel',
    confirm: 'Confirm price changes',
    review: 'Preview changes',
  },
};

export function BulkPriceForm({
  isAr,
  onApplied,
  onCancel,
}: {
  isAr: boolean;
  onApplied: (count: number, percent: number) => void;
  onCancel: () => void;
}) {
  const copy = isAr ? labels.ar : labels.en;
  const [value, setValue] = useState('5');
  const [tier, setTier] = useState<PriceTier>('ALL');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<PricePreview | null>(null);
  const [error, setError] = useState('');
  const percent = Number(value);
  const valid = validPriceChange(percent, tier);
  const submitText = preview ? copy.confirm : copy.review;
  const tierLabels = isAr
    ? ['الأساسي', 'القطاعي', 'أقل قطاعي', 'الجملة', 'أقل جملة']
    : ['Base', 'Retail', 'Min. retail', 'Wholesale', 'Min. wholesale'];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setError('');
    try {
      if (!preview) {
        const data = await previewProductPrices(percent, tier);
        if (!data) throw new Error();
        setPreview(data);
        return;
      }
      const result = await bulkAdjustProductPrices(percent, tier, preview.token);
      if (result.error === 'stale_prices') {
        setError(copy.stale);
        setPreview(null);
        return;
      }
      if (!result.count) throw new Error();
      onApplied(result.count, percent);
    } catch {
      setError(copy.error);
    } finally {
      setBusy(false);
    }
  }

  function cancel() {
    setError('');
    if (preview) setPreview(null);
    else onCancel();
  }

  function handleSetValue2(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setValue(event.target.value);
  }
  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      <p className="rounded-xl border-s-4 border-primary bg-secondary p-3 text-sm font-semibold leading-relaxed">{copy.scope}</p>
      {!preview ? (
        <fieldset disabled={busy} className="space-y-3">
          <div className="flex gap-2 flex-wrap">
            {[5, 10, 15, -5, -10].map((preset) => {
              function handleSetValue() {
                return setValue(String(preset));
              }
              return (
                <button
                  key={preset}
                  type="button"
                  dir="ltr"
                  aria-pressed={percent === preset}
                  onClick={handleSetValue}
                  className="rounded-xl border border-border px-3 min-h-10 font-bold aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                >
                  {preset > 0 ? '+' : ''}
                  {preset}%
                </button>
              );
            })}
          </div>
          <label className="block font-bold">
            {copy.percent}
            <input
              id="bulk-pct"
              type="number"
              required
              min="-100"
              max="500"
              step="any"
              dir="ltr"
              className="mt-1 block w-full min-h-11 rounded-xl border border-border bg-background px-3"
              value={value}
              onChange={handleSetValue2}
            />
          </label>
          <p className="text-sm text-muted-foreground">{copy.range}</p>
          <p className="text-sm leading-relaxed">{isAr ? 'الأساسي هو سعر البيع الافتراضي. كل المستويات تشمل التجزئة والجملة أيضًا.' : 'Base is the default selling price. All tiers also includes retail and wholesale.'}</p>
          <div className="grid grid-cols-2 gap-2">
            {(['ALL', 'BASE'] as const).map((option) => {
              function handleSetTier() {
                return setTier(option);
              }
              return (
                <button
                  type="button"
                  key={option}
                  aria-pressed={tier === option}
                  onClick={handleSetTier}
                  className="rounded-xl border border-border min-h-11 font-bold text-sm aria-pressed:bg-foreground aria-pressed:text-background"
                >
                  {copy[option]}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <section className="space-y-2" aria-live="polite">
          <h3 className="font-bold">
            {copy.preview} ·{' '}
            <bdi dir="ltr">
              {percent > 0 ? '+' : ''}
              {percent}%
            </bdi>
            {' · '}
            {copy.count} {preview.changes.length}
          </h3>
          <p className="text-sm leading-relaxed">{copy[tier]}</p>
          {!preview.changes.length ? (
            <p>{copy.unchanged}</p>
          ) : (
            <div className="max-h-[40dvh] overflow-auto rounded-xl border border-border">
              <table className="w-full text-xs text-start tabular-nums">
                <thead className="sticky top-0 bg-card">
                  <tr>
                    <th className="p-2 text-start">{copy.product}</th>
                    <th className="p-2 text-end">{copy.previous}</th>
                    <th className="p-2 text-end">{copy.next}</th>
                  </tr>
                </thead>
                {preview.changes.map((item) => (
                  <tbody key={item.id} className="border-t border-border">
                    <tr>
                      <th className="p-2 text-start break-all" colSpan={3}>
                        {item.name} · <bdi>{item.sku}</bdi>
                      </th>
                    </tr>
                    {item.next.map(
                      (after, index) =>
                        after !== item.previous[index] && (
                          <tr key={index}>
                            <td className="px-2 pb-2 text-muted-foreground">{tierLabels[index]}</td>
                            <td className="px-2 pb-2 text-end">{item.previous[index].toFixed(2)}</td>
                            <td className="px-2 pb-2 text-end font-bold">{after.toFixed(2)}</td>
                          </tr>
                        ),
                    )}
                  </tbody>
                ))}
              </table>
            </div>
          )}
        </section>
      )}
      {error && (
        <p role="alert" className="text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={cancel}
          className="min-h-11 rounded-xl border border-border px-4 font-bold"
        >
          {preview ? copy.edit : copy.cancel}
        </button>
        <button
          type="submit"
          disabled={busy || !valid || preview?.changes.length === 0}
          className="flex-1 min-h-11 rounded-xl bg-primary text-primary-foreground font-bold disabled:opacity-50"
        >
          {busy ? '…' : submitText}
        </button>
      </div>
    </form>
  );
}
