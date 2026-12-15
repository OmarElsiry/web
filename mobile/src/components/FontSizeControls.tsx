'use client';

import { Minus, Plus, Type } from 'lucide-react';
import { fontSizeKey, minFontSize, maxFontSize } from '@/lib/font-size';
import { useRef, useSyncExternalStore } from 'react';

function subscribe(listener: () => void) {
  window.addEventListener('zone-font-change', listener);
  return () => window.removeEventListener('zone-font-change', listener);
}

function currentSize() {
  const scale = document.documentElement.style.getPropertyValue('--screen-font-scale');
  return scale ? Math.round(Number(scale) * 100) : 100;
}

function applySize(value: number) {
  if (!Number.isInteger(value)) return;
  const next = Math.max(minFontSize, Math.min(maxFontSize, value));
  document.documentElement.style.setProperty('--screen-font-scale', String(next / 100));
  window.dispatchEvent(new Event('zone-font-change'));
  try {
    localStorage.setItem(fontSizeKey, String(next));
  } catch {
    // The selection still applies until the page reloads.
  }
}

const decrease = () => applySize(currentSize() - 5);
const increase = () => applySize(currentSize() + 5);
const buttonStyle = 'size-[48px] flex items-center justify-center rounded-xl hover:bg-secondary disabled:opacity-35 disabled:cursor-default disabled:hover:bg-transparent';

export function FontSizeControls({ isAr }: { isAr: boolean }) {
  const size = useSyncExternalStore(subscribe, currentSize, () => 100);
  const label = isAr ? 'حجم الخط' : 'Font size';
  const smaller = isAr ? 'تصغير الخط' : 'Decrease font size';
  const larger = isAr ? 'تكبير الخط' : 'Increase font size';

  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  function edit() {
    if (!input.current || !dialog.current) return;
    input.current.value = String(size);
    dialog.current.showModal();
    input.current.select();
  }
  function reset() {
    applySize(100);
    dialog.current?.close();
  }
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (input.current) applySize(input.current.valueAsNumber);
    dialog.current?.close();
  }
  function close() { dialog.current?.close(); }

  return (
    <div role="group" aria-label={label} className="flex flex-wrap min-h-[56px] items-center justify-between gap-1 px-4">
      <span className="flex items-center gap-3 text-sm font-bold">
        <Type size={18} />{label}
      </span>
      <div dir="ltr" className="flex items-center">
        <button type="button" className={buttonStyle} onClick={decrease}
          disabled={size === minFontSize} aria-label={smaller} title={smaller}>
          <Minus size={18} />
        </button>
        <button type="button" onClick={edit} title={label} aria-label={label + ' ' + size + '%'}
          className="h-[42px] min-w-[44px] rounded-lg font-semibold tabular-nums hover:bg-secondary">
          <span aria-live="polite" className="[font-size:13px]">{size}%</span>
        </button>
        <button type="button" className={buttonStyle} onClick={increase}
          disabled={size === maxFontSize} aria-label={larger} title={larger}>
          <Plus size={18} />
        </button>
      </div>
      <dialog ref={dialog} aria-label={label} dir={isAr ? 'rtl' : 'ltr'}
        className="fixed inset-0 m-auto w-[320px] max-w-[94vw] rounded-2xl border border-border bg-card p-[20px] text-foreground backdrop:bg-black/50">
        <form onSubmit={submit} className="grid gap-[16px] [font-size:16px]">
          <label className="grid gap-[8px] font-bold">
            {label} ({minFontSize}% – {maxFontSize}%)
            <input ref={input} type="number" inputMode="numeric" dir="ltr" required
              min={minFontSize} max={maxFontSize} step={1}
              className="w-full rounded-lg border border-border bg-background p-[10px]" />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-[8px]">
            <button type="submit" className="rounded-lg bg-primary px-[14px] py-[10px] text-primary-foreground">{isAr ? 'تطبيق' : 'Apply'}</button>
            <button type="button" onClick={reset}>{isAr ? 'رجوع لـ 100%' : 'Reset 100%'}</button>
            <button type="button" onClick={close}>{isAr ? 'إلغاء' : 'Cancel'}</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
