'use client';

import { type ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

import { Button } from '@/components/ui/button';

type ModalProps = {
  onClose: () => void;
  /** Blocks Escape and backdrop clicks while an action runs. */
  isBusy?: boolean;
  className: string;
  children: ReactNode;
} & ({ labelledBy: string; label?: never } | { label: string; labelledBy?: never });

/**
 * Native modal. The browser keeps focus inside and makes the page behind inert.
 * Mount it to open and unmount it to close. Mark the first control to focus with data-autofocus.
 */
export function Modal({ onClose, isBusy = false, className, labelledBy, label, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();

    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      aria-label={label}
      className={`border-line bg-surface-raised text-content shadow-2xl outline-none backdrop:bg-slate-950/50 ${className}`}
      onCancel={(event) => {
        // A file picker inside the dialog also fires a cancel event that bubbles up here.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!isBusy) onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isBusy) onClose();
      }}
    >
      {children}
    </dialog>,
    document.body,
  );
}

type DialogProps = {
  title: string;
  description?: string;
  closeLabel: string;
  onClose: () => void;
  isBusy?: boolean;
  children: ReactNode;
};

export function Dialog({ title, description, closeLabel, onClose, isBusy = false, children }: DialogProps) {
  const titleId = useId();

  return (
    <Modal
      labelledBy={titleId}
      onClose={onClose}
      isBusy={isBusy}
      className='m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-xl overflow-y-auto rounded-2xl border'
    >
      {/* The padding is inside, so a press on it is not taken for a backdrop press. */}
      <div className='p-4 sm:p-6'>
        <header className='mb-4 flex items-start justify-between gap-3'>
          <div className='min-w-0'>
            <h2 id={titleId} className='text-lg font-semibold'>
              {title}
            </h2>
            {description ? <p className='mt-1 text-sm text-content-muted'>{description}</p> : null}
          </div>
          <Button onClick={onClose} disabled={isBusy} className='shrink-0'>
            {closeLabel}
          </Button>
        </header>
        {children}
      </div>
    </Modal>
  );
}
