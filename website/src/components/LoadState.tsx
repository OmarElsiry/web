import { useLocale } from 'next-intl';

export function LoadingRows() {
  const ar = useLocale() === 'ar';
  return (
    <div role="status" className="space-y-3 motion-safe:animate-pulse">
      <span className="sr-only">{ar ? 'جارٍ التحميل' : 'Loading'}</span>
      {[1, 2, 3, 4].map(row => (
        <div key={row} className="flex items-center gap-4 rounded-xl border border-border bg-card p-4">
          <div className="flex-1 space-y-2">
            <div className="h-4 w-2/3 rounded bg-muted" />
            <div className="h-3 w-1/3 rounded bg-muted" />
          </div>
          <div className="h-6 w-16 rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}

export function LoadError({ retry }: { retry: () => void }) {
  const ar = useLocale() === 'ar';
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-sm">
      {ar ? 'تعذر تحميل البيانات. تحقق من الاتصال.' : 'Could not load data. Check your connection.'}
      <button type="button" onClick={retry} className="rounded-xl bg-primary px-4 py-3 font-bold text-primary-foreground">
        {ar ? 'إعادة المحاولة' : 'Try again'}
      </button>
    </div>
  );
}
