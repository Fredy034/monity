'use client';

import { useState } from 'react';

import { financeUi } from '@/components/finance/ui';
import { Button, buttonClass } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { apiRequest } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n/client';
import { usePendingAction } from '@/lib/use-pending-action';

/** Lets a person take a copy of their data or delete their account. */
export function PrivacyControls({ email }: { email: string }) {
  const { t, withLocale, errorText } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { isPending, run } = usePendingAction();

  async function onDelete(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    await run(async () => {
      try {
        await apiRequest('/api/user/me', { method: 'DELETE', body: { email: confirmation } });
      } catch (reason) {
        setError(errorText(reason, t('profile.deleteFailed')));
        return;
      }
      // A full load drops everything about the account that is still in memory.
      window.location.assign(withLocale('/'));
    });
  }

  return (
    <section className={financeUi.formCard}>
      <h2 className='text-lg font-semibold text-content'>{t('profile.dataTitle')}</h2>
      <p className='mt-1 text-sm text-content-muted'>{t('profile.dataText')}</p>
      <div className='mt-4 flex flex-col gap-2 sm:flex-row'>
        <a className={buttonClass()} href='/api/user/export' download>
          {t('profile.downloadData')}
        </a>
        <Button variant='danger' onClick={() => setIsOpen(true)}>
          {t('profile.deleteAccount')}
        </Button>
      </div>

      {isOpen && (
        <Dialog
          title={t('profile.deleteTitle')}
          description={t('profile.deleteText')}
          closeLabel={t('common.cancel')}
          onClose={() => setIsOpen(false)}
          isBusy={isPending}
        >
          <form className='space-y-4' onSubmit={onDelete}>
            <Field label={t('profile.deleteConfirm')} help={email}>
              <input
                data-autofocus
                className={financeUi.input}
                type='email'
                autoComplete='off'
                required
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </Field>
            {error && (
              <p role='alert' className='text-sm text-negative'>
                {error}
              </p>
            )}
            <Button
              type='submit'
              variant='danger'
              className='w-full'
              disabled={isPending || confirmation.trim().toLowerCase() !== email.toLowerCase()}
            >
              {isPending ? t('profile.deleting') : t('profile.deleteAccount')}
            </Button>
          </form>
        </Dialog>
      )}
    </section>
  );
}
