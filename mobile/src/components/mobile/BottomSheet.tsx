'use client';

import React, { useEffectEvent, useLayoutEffect, useRef } from 'react';
import { useLocale } from 'next-intl';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxHeightClass?: string;
}

const openSheets: HTMLElement[] = [];
let previousBodyOverflow = '';

const tabStops = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';

function trapTab(event: KeyboardEvent, sheet: HTMLElement, closeButton: HTMLElement) {
  const focusable = Array.from(sheet.querySelectorAll<HTMLElement>(tabStops)).filter(
    (element) => element.tabIndex >= 0 && !element.matches(':disabled') &&
      !element.closest('[inert]') && element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility === 'visible',
  );
  const first = focusable[0] ?? closeButton;
  const last = focusable[focusable.length - 1] ?? closeButton;
  const active = document.activeElement;
  const edge = event.shiftKey ? first : last;

  if (active !== edge && sheet.contains(active)) return;
  event.preventDefault();
  (event.shiftKey ? last : first).focus({ preventScroll: true });
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxHeightClass = 'max-h-[95dvh]',
}: BottomSheetProps) {
  const locale = useLocale();
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const requestClose = useEffectEvent(onClose);

  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    const closeButton = closeRef.current;
    if (!open || !sheet || !closeButton) return;

    const trigger = document.activeElement;
    if (openSheets.length === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openSheets.push(sheet);
    closeButton.focus({ preventScroll: true });

    const isTopSheet = () => openSheets[openSheets.length - 1] === sheet;
    const handleKey = (event: KeyboardEvent) => {
      if (!isTopSheet() || event.defaultPrevented || event.isComposing) return;
      if (event.key === 'Tab') trapTab(event, sheet, closeButton);
      if (event.key === 'Escape') {
        event.preventDefault();
        requestClose();
      }
    };
    const keepFocus = (event: FocusEvent) => {
      if (isTopSheet() && event.target instanceof Node && !sheet.contains(event.target)) {
        closeButton.focus({ preventScroll: true });
      }
    };

    document.addEventListener('keydown', handleKey);
    document.addEventListener('focusin', keepFocus);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('focusin', keepFocus);

      const wasTop = isTopSheet();
      openSheets.splice(openSheets.indexOf(sheet), 1);
      if (openSheets.length === 0) document.body.style.overflow = previousBodyOverflow;
      if (wasTop && trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
    >
      <div
        onClick={onClose}
        aria-hidden="true"
        className="zone-fade-in fixed inset-0 bg-black/60"
      />

      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`zone-sheet-in relative z-10 w-full sm:max-w-xl ${maxHeightClass} flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#181B21] text-neutral-900 dark:text-neutral-100 border-t sm:border border-neutral-200 dark:border-neutral-800 shadow-lg overflow-hidden`}
      >
        {/* Material 3 Drag Handle */}
        <div className="pt-2.5 pb-1 flex justify-center sm:hidden shrink-0">
          <div className="w-10 h-1 rounded-full bg-neutral-300 dark:bg-neutral-700" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-50 wrap-anywhere">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-muted-foreground dark:text-neutral-400 mt-0.5 wrap-anywhere">
                {subtitle}
              </p>
            )}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={locale === 'ar' ? 'إغلاق' : 'Close'}
            className="min-h-[44px] min-w-[44px] -m-1.5 flex items-center justify-center rounded-full bg-secondary text-foreground hover:bg-muted transition-colors shrink-0"
          >
            <X size={22} aria-hidden />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5">{children}</div>

        {/* Sticky Footer */}
        {footer && (
          <div className="px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#181B21] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
