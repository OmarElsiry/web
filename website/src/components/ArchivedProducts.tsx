'use client';

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useLocale } from 'next-intl';
import { getUnifiedProducts, setProductArchive } from '@/app/actions/inventory';

type Products = Awaited<ReturnType<typeof getUnifiedProducts>>;

export function ArchivedProducts({ onRestore }: { onRestore: () => Promise<void> | void }) {
  const isAr = useLocale() === 'ar';
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Products>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setBusy(true);
    setError('');
    try {
      setRows(await getUnifiedProducts(true));
    } catch {
      setError(isAr ? 'تعذر تحميل الأرشيف.' : 'Could not load archived products.');
    } finally {
      setBusy(false);
    }
  }

  async function restore(id: string) {
    setBusy(true);
    setError('');
    try {
      const result = await setProductArchive(id, false);
      if (!result.success) throw new Error(result.error);
      setRows((current) => current.filter((row) => row.id !== id));
      await onRestore();
    } catch {
      setError(isAr ? 'تعذر استعادة الصنف.' : 'Could not restore this product.');
    } finally {
      setBusy(false);
    }
  }

  function handleToggle() {
    return void toggle();
  }
  return (
    <section className="rounded-xl border border-neutral-300 p-2 text-sm dark:border-neutral-700">
      <button
        type="button"
        aria-expanded={open}
        disabled={busy}
        onClick={handleToggle}
        className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-3 font-semibold hover:bg-secondary"
      >
        {isAr ? 'الأصناف المؤرشفة' : 'Archived products'}
        <ChevronDown size={20} aria-hidden className={open ? 'rotate-180' : undefined} />
      </button>
      {open && (
        <div className="px-2 pb-2">
          {error && <p role="alert">{error}</p>}
          {busy && <p role="status">{isAr ? 'جاري التحميل…' : 'Loading…'}</p>}
          {!busy && !error && rows.length === 0 && (
            <p>{isAr ? 'لا توجد أصناف مؤرشفة.' : 'No archived products.'}</p>
          )}
          <ul className="divide-y">
            {rows.map((row) => {
              function handleRestore() {
                return void restore(row.id);
              }
              return (
                <li key={row.id} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    {row.name} · {row.sku} · {isAr ? 'المخزون' : 'Stock'} {row.totalStock}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRestore}
                    className="min-h-11 rounded-lg border px-3 font-semibold"
                  >
                    {isAr ? 'استعادة' : 'Restore'}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
