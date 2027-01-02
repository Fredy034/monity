'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';

import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { apiRequest } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n/client';
import { MIN_PASSWORD_LENGTH } from '@/lib/password';
import { usePendingAction } from '@/lib/use-pending-action';

export function ResetPasswordForm() {
  const router = useRouter();
  const { t, withLocale, errorText } = useI18n();
  const [email, setEmail] = useState('');
  const [isCodeSent, setIsCodeSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { isPending, run } = usePendingAction();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    await run(async () => {
      try {
        if (!isCodeSent) {
          await apiRequest('/api/auth/password/forgot', { method: 'POST', body: { email } });
          setIsCodeSent(true);
          return;
        }
        await apiRequest('/api/auth/password/reset', { method: 'POST', body: { email, otp, password } });
      } catch (reason) {
        setError(errorText(reason, t('auth.reset.failed')));
        return;
      }
      router.replace(withLocale('/dashboard'));
      router.refresh();
    });
  }

  return (
    <form className='space-y-5' onSubmit={onSubmit}>
      <h2 className='text-2xl font-semibold tracking-tight'>{t('auth.reset.title')}</h2>
      <p role='status' className='text-sm leading-6 text-content-muted'>
        {isCodeSent ? t('auth.reset.sent') : t('auth.reset.text')}
      </p>
      <Field label={t('auth.form.email')}>
        <input
          className={financeUi.input}
          type='email'
          autoComplete='email'
          required
          readOnly={isCodeSent}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      {isCodeSent && (
        <>
          <Field label={t('auth.reset.code')}>
            <input
              className={financeUi.input}
              inputMode='numeric'
              autoComplete='one-time-code'
              required
              value={otp}
              onChange={(event) => setOtp(event.target.value)}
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
        </>
      )}
      {error && (
        <p role='alert' className='text-sm text-negative'>
          {error}
        </p>
      )}
      <Button type='submit' variant='primary' className='w-full' disabled={isPending}>
        {isPending ? t('auth.form.processing') : isCodeSent ? t('auth.reset.save') : t('auth.reset.send')}
      </Button>
      {isCodeSent && (
        <Button className='w-full' disabled={isPending} onClick={() => setIsCodeSent(false)}>
          {t('auth.reset.again')}
        </Button>
      )}
      <Link className='inline-flex min-h-11 items-center text-sm underline underline-offset-4' href={withLocale('/sign-in')}>
        {t('auth.reset.back')}
      </Link>
    </form>
  );
}
