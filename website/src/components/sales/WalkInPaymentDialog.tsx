'use client';

import { useEffect, useId, useRef } from 'react';

export default function WalkInPaymentDialog({
  total,
  locale,
  onBack,
  onConfirm,
}: {
  total: number;
  locale: string;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const description = useId();
  const isAr = locale.startsWith('ar');
  const amount = new Intl.NumberFormat(isAr ? 'ar-EG' : 'en-EG', { style: 'currency', currency: 'EGP' }).format(
    total,
  );

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function handleDialogCancel(event: React.SyntheticEvent<HTMLDialogElement, Event>) {
    event.preventDefault();
    onBack();
  }
  return (
    <dialog
      ref={dialog}
      dir={isAr ? 'rtl' : 'ltr'}
      aria-labelledby={title}
      aria-describedby={description}
      onCancel={handleDialogCancel}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-black/60 print:hidden"
    >
      <h2 id={title} className="text-lg font-bold">
        {isAr ? 'تأكيد استلام كامل المبلغ' : 'Confirm full payment received'}
      </h2>
      <p id={description} className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {isAr ? (
          <>
            الفاتورة دي بدون عميل وهتتسجل مدفوعة بالكامل. أكّد بس بعد ما تستلم{' '}
            <strong className="text-foreground">{amount}</strong>.
          </>
        ) : (
          <>
            This sale has no customer and will be recorded as fully paid. Confirm after receiving{' '}
            <strong className="text-foreground">{amount}</strong>.
          </>
        )}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          autoFocus
          onClick={onBack}
          className="min-h-11 flex-1 rounded-xl border border-border px-3 text-sm font-semibold"
        >
          {isAr ? 'رجوع' : 'Go back'}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="min-h-11 flex-1 rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground"
        >
          {isAr ? 'استلمت كامل المبلغ' : 'I received full payment'}
        </button>
      </div>
    </dialog>
  );
}
