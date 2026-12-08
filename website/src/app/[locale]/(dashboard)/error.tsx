'use client';

import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useLocale } from 'next-intl';

export default function DashboardError({
  reset,
}: {
  reset: () => void;
}) {
  const isAr = useLocale() === 'ar';

  return (
    <div className="max-w-lg mx-auto my-12 rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
      <div className="flex items-start gap-3" role="alert">
        <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 shrink-0">
          <AlertTriangle size={20} aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold tracking-tight">
            {isAr ? 'تعذّر فتح الصفحة' : 'Couldn’t open this page'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {isAr ? 'جرّب فتح الصفحة مرة أخرى.' : 'Try loading this page again.'}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={reset}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity"
      >
        <RefreshCw size={15} aria-hidden="true" />
        {isAr ? 'إعادة المحاولة' : 'Try again'}
      </button>
    </div>
  );
}
