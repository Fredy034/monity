'use client';

import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

type DeleteConfirmDialogProps = {
  isOpen: boolean;
  title: string;
  description: string;
  impact: string;
  resourceLabel: string;
  resourceName: string;
  confirmLabel: string;
  cancelLabel: string;
  closeLabel: string;
  isSubmitting?: boolean;
  /** Why the deletion was refused. Shown here because the page behind is covered. */
  error?: string | null;
  /** What to do instead, such as archiving. Offered once the deletion is refused. */
  alternative?: { label: string; onClick: () => void };
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeleteConfirmDialog({
  isOpen,
  title,
  description,
  impact,
  resourceLabel,
  resourceName,
  confirmLabel,
  cancelLabel,
  closeLabel,
  isSubmitting = false,
  error = null,
  alternative,
  onCancel,
  onConfirm,
}: DeleteConfirmDialogProps) {
  if (!isOpen) return null;

  return (
    <Dialog title={title} description={description} closeLabel={closeLabel} onClose={onCancel} isBusy={isSubmitting}>
      <div className='space-y-3 text-sm'>
        <div className={financeUi.panelSoft}>
          <p className='text-content-muted'>{resourceLabel}</p>
          <p className='mt-1 font-semibold wrap-anywhere'>{resourceName}</p>
        </div>
        <p className='text-content-muted'>{impact}</p>
        {error ? (
          <p role='alert' className={financeUi.errorBanner}>
            {error}
          </p>
        ) : null}
      </div>
      <div className='mt-5 flex flex-wrap justify-end gap-2'>
        <Button onClick={onCancel} disabled={isSubmitting} data-autofocus>
          {cancelLabel}
        </Button>
        {error && alternative ? (
          <Button variant='primary' onClick={alternative.onClick} disabled={isSubmitting}>
            {alternative.label}
          </Button>
        ) : (
          <Button variant='danger' onClick={onConfirm} disabled={isSubmitting}>
            {confirmLabel}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
