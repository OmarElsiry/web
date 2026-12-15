import type { ChangeEventHandler } from 'react';

type DateFilterProps = {
  label: string;
  value: string;
  onChange: ChangeEventHandler<HTMLInputElement>;
  isArabic: boolean;
};

export function DateFilter({ label, value, onChange, isArabic }: DateFilterProps) {
  const prompt = isArabic && !value;
  return (
    <label className="flex min-h-[44px] min-w-0 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm focus-within:border-primary">
      <span className="shrink-0 font-semibold">{label}</span>
      <span className="relative min-w-0 flex-1">
        <input
          type="date"
          dir="ltr"
          value={value}
          onChange={onChange}
          className={`peer min-h-10 w-full min-w-0 rounded-md bg-transparent ${prompt ? 'text-transparent focus:text-foreground' : ''}`}
        />
        {prompt && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 right-6 grid place-items-center whitespace-nowrap text-muted-foreground peer-focus:hidden">
            اختر التاريخ
          </span>
        )}
      </span>
    </label>
  );
}
