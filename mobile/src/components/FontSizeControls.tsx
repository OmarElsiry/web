'use client';

import { Minus, Plus, Type } from 'lucide-react';
import { useSyncExternalStore } from 'react';

function subscribe(listener: () => void) {
  window.addEventListener('zone-font-change', listener);
  return () => window.removeEventListener('zone-font-change', listener);
}

function currentSize() {
  const value = Number(document.documentElement.dataset.fontSize);
  return value === 80 || value === 90 ? value : 100;
}

function adjustSize(delta: number) {
  const next = String(Math.min(100, Math.max(80, currentSize() + delta)));
  document.documentElement.dataset.fontSize = next;
  window.dispatchEvent(new Event('zone-font-change'));
  try {
    localStorage.setItem('zone_font_size', next);
  } catch {
    // The selection still applies until the page reloads.
  }
}

const decrease = () => adjustSize(-10);
const increase = () => adjustSize(10);
const buttonStyle = 'size-[48px] flex items-center justify-center rounded-xl hover:bg-secondary disabled:opacity-35 disabled:cursor-default disabled:hover:bg-transparent';

export function FontSizeControls({ isAr }: { isAr: boolean }) {
  const size = useSyncExternalStore(subscribe, currentSize, () => 100);
  const label = isAr ? 'حجم الخط' : 'Font size';
  const smaller = isAr ? 'تصغير الخط' : 'Decrease font size';
  const larger = isAr ? 'تكبير الخط' : 'Increase font size';

  return (
    <div role="group" aria-label={label} className="flex min-h-[56px] items-center justify-between gap-1 px-4">
      <span className="flex items-center gap-3 text-sm font-bold">
        <Type size={18} />{label}
      </span>
      <div dir="ltr" className="flex items-center">
        <button type="button" className={buttonStyle} onClick={decrease}
          disabled={size === 80} aria-label={smaller} title={smaller}>
          <Minus size={18} />
        </button>
        <output className="min-w-[44px] text-center text-sm font-semibold tabular-nums">{size}%</output>
        <button type="button" className={buttonStyle} onClick={increase}
          disabled={size === 100} aria-label={larger} title={larger}>
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
}
