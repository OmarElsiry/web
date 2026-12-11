'use client';

import React, { useCallback } from 'react';
import { Search, X } from 'lucide-react';
import clsx from 'clsx';

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  clearLabel?: string;
  variant?: 'mobile' | 'desktop';
  className?: string;
  inputClassName?: string;
  trailing?: React.ReactNode;
  onFocus?: () => void;
  autoFocus?: boolean;
  id?: string;
}

/**
 * Collision-proof Flexbox search input container.
 * Uses a flex row (`[Search icon] [input flex-1 min-w-0] [Clear X]`) with `type="text"`
 * so icons and clear controls can NEVER overlap text in RTL or LTR on any browser or zoom level.
 */
export const SearchInput = React.memo(function SearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  clearLabel = 'Clear search',
  variant = 'desktop',
  className,
  inputClassName,
  trailing,
  onFocus,
  autoFocus,
  id,
}: SearchInputProps) {
  const isMobile = variant === 'mobile';

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value),
    [onChange],
  );

  const handleClear = useCallback(() => onChange(''), [onChange]);

  return (
    <div
      className={clsx(
        'flex items-center gap-2.5 min-w-0 transition-colors',
        isMobile
          ? 'h-12 px-3.5 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 focus-within:border-[#EA580C] focus-within:ring-2 focus-within:ring-[#EA580C]/20'
          : 'h-10 px-3.5 rounded-xl bg-card border border-border focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15',
        className,
      )}
    >
      <Search
        size={isMobile ? 18 : 16}
        className={clsx(
          'shrink-0 pointer-events-none',
          isMobile ? 'text-muted-foreground' : 'text-muted-foreground',
        )}
        aria-hidden="true"
      />
      <input
        id={id}
        type="text"
        inputMode="search"
        value={value}
        onChange={handleInputChange}
        onFocus={onFocus}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        className={clsx(
          'flex-1 min-w-0 bg-transparent border-0 outline-none focus:outline-none focus-visible:outline-none text-sm',
          isMobile
            ? 'text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400'
            : 'text-foreground placeholder:text-muted-foreground font-medium',
          inputClassName,
        )}
      />
      {value && (
        <button
          type="button"
          onClick={handleClear}
          aria-label={clearLabel}
          className={clsx(
            'shrink-0 flex items-center justify-center rounded-full transition-colors',
            isMobile
              ? 'w-7 h-7 text-muted-foreground hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              : 'w-6 h-6 text-muted-foreground hover:text-foreground hover:bg-secondary',
          )}
        >
          <X size={14} />
        </button>
      )}
      {trailing && <div className="shrink-0 flex items-center">{trailing}</div>}
    </div>
  );
});
