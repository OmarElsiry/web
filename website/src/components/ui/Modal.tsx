'use client';

import { useId, useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react';

type Props = Omit<ComponentPropsWithoutRef<'dialog'>, 'open' | 'onCancel'> & {
  onDismiss?: () => void;
};

/** Keep React in charge of dismissal while the browser handles modality and focus. */
export function Modal({ onDismiss, children, ...props }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (!dialog.hasAttribute('aria-label') && !dialog.hasAttribute('aria-labelledby')) {
      const title = dialog.querySelector('h2, h3') ?? dialog.querySelector('p');
      if (title) {
        title.id ||= titleId;
        dialog.setAttribute('aria-labelledby', title.id);
      }
    }
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true });
    return () => dialog.close();
  }, [titleId]);

  function handleDialogCancel(event: React.SyntheticEvent<HTMLDialogElement, Event>) {
    event.preventDefault();
    onDismiss?.();
  }
  return (
    <dialog {...props} ref={ref} data-zone-modal="" aria-modal="true" onCancel={handleDialogCancel}>
      {children}
    </dialog>
  );
}
