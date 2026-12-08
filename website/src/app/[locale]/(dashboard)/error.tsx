'use client';

import { useCallback } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const handleReset = useCallback(() => {
    reset();
  }, [reset]);

  return (
    <div className="max-w-lg mx-auto my-12 rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 shrink-0">
          <AlertTriangle size={20} />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold tracking-tight">Something went wrong</h2>
          <p className="text-sm text-muted-foreground">
            {error?.message || 'Unable to load this section right now.'}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={handleReset}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity"
      >
        <RefreshCw size={15} />
        Try Again
      </button>
    </div>
  );
}
