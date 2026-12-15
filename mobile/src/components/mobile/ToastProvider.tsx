'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import clsx from 'clsx';

type ToastVariant = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function MobileToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const id of timers.values()) {
        window.clearTimeout(id);
      }
      timers.clear();
    };
  }, []);

  const dismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message: string, variant: ToastVariant = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, variant }]);
    const timer = window.setTimeout(() => {
      timersRef.current.delete(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
    timersRef.current.set(id, timer);
  }, []);

  const contextValue = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed inset-x-3 bottom-[calc(78px+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 pointer-events-none"
        >
          {toasts.map((toast) => {
            function handleDismiss() {
              return dismiss(toast.id);
            }
            return (
              <div
                key={toast.id}
                role="status"
                className={clsx(
                  'zone-sheet-in pointer-events-auto w-full max-w-md flex items-center gap-3 px-4 py-3 rounded-2xl shadow-md text-sm font-medium',
                  toast.variant === 'success' && 'bg-emerald-700 text-white',
                  toast.variant === 'error' && 'bg-red-700 text-white',
                  toast.variant === 'info' &&
                    'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950',
                )}
              >
                {toast.variant === 'success' && <CheckCircle2 size={18} className="shrink-0" />}
                {toast.variant === 'error' && <AlertCircle size={18} className="shrink-0" />}
                {toast.variant === 'info' && <Info size={18} className="shrink-0" />}
                <span className="flex-1 leading-snug">{toast.message}</span>
                <button
                  type="button"
                  onClick={handleDismiss}
                  aria-label="Close notification"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full hover:bg-white/15 transition-colors"
                >
                  <X size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useMobileToast() {
  return useContext(ToastContext);
}
