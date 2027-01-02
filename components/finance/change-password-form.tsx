'use client';

import Link from 'next/link';
import { type FormEvent, useState } from 'react';

import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast-provider';
import { apiRequest } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n/client';
import { MIN_PASSWORD_LENGTH } from '@/lib/password';
import { usePendingAction } from '@/lib/use-pending-action';

export function ChangePasswordForm({ hasEmailDelivery }: { hasEmailDelivery: boolean }) {
  const { addToast } = useToast();
  const { t, withLocale, errorText } = useI18n();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { isPending, run } = usePendingAction();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    await run(async () => {
      try {
        await apiRequest('/api/user/password', {
          method: 'POST',
          body: { currentPassword: current, newPassword: password },
        });
      } catch (reason) {
        setError(errorText(reason, t('profile.passwordFailed')));
        return;
      }
      setCurrent('');
      setPassword('');
      addToast({ title: t('profile.passwordChanged'), description: t('profile.passwordChangedText') });
    });
  }

  return (
    <section className={financeUi.formCard}>
      <h2 className='text-lg font-semibold text-content'>{t('profile.passwordTitle')}</h2>
      <p className='mt-1 text-sm text-content-muted'>
        {t('profile.passwordText')}{' '}
        {hasEmailDelivery ? (
          <Link className='underline underline-offset-4' href={withLocale('/reset-password')}>
            {t('profile.passwordRecover')}
          </Link>
        ) : null}
      </p>
      <form className='mt-4 space-y-4' onSubmit={onSubmit}>
        <Field label={t('profile.currentPassword')}>
          <input
            className={financeUi.input}
            type='password'
            autoComplete='current-password'
            required
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
          />
        </Field>
        <Field label={t('auth.reset.newPassword')} help={t('auth.reset.passwordHelp')}>
          <input
            className={financeUi.input}
            type='password'
            autoComplete='new-password'
            required
            minLength={MIN_PASSWORD_LENGTH}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        {error && (
          <p role='alert' className='text-sm text-negative'>
            {error}
          </p>
        )}
        <div className='flex sm:justify-end'>
          <Button type='submit' fullWidthOnMobile disabled={isPending}>
            {isPending ? t('profile.saving') : t('profile.passwordSave')}
          </Button>
        </div>
      </form>
    </section>
  );
}
