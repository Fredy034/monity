'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';

import { apiRequest } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n/client';
import { pendingEmail } from '@/lib/pending-email';
import { safeNextPath } from '@/lib/safe-next-path';

const RESEND_WAIT_SECONDS = 60;

type Props = {
  endpoint: string;
};

export function VerificationForm({ endpoint }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, withLocale, errorText } = useI18n();
  const next = safeNextPath(searchParams.get('next'), '/dashboard');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendWait, setResendWait] = useState(0);

  // After hydration: the server cannot read the storage of the browser.
  useEffect(() => {
    setEmail(pendingEmail.read());
  }, []);

  useEffect(() => {
    if (resendWait <= 0) return;
    const timer = window.setTimeout(() => setResendWait((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendWait]);

  async function handleResend() {
    setError(null);
    setSuccess(null);
    if (!email.trim()) {
      setError(t('auth.verify.emailFirst'));
      return;
    }

    setIsResending(true);
    try {
      await apiRequest('/api/auth/resend-verification', { method: 'POST', body: { email } });
      setSuccess(t('auth.verify.resent'));
      setResendWait(RESEND_WAIT_SECONDS);
    } catch (reason) {
      setError(errorText(reason, t('auth.verify.resendFailed')));
    } finally {
      setIsResending(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setIsSubmitting(true);

    try {
      await apiRequest(endpoint, { method: 'POST', body: { email, otp: otp.trim() } });
      pendingEmail.clear();
      setSuccess(t('auth.verify.success'));
      router.replace(withLocale(next));
      router.refresh();
    } catch (reason) {
      setError(errorText(reason, t('auth.verify.failed')));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className='space-y-5' onSubmit={handleSubmit}>
      <div>
        <label className='mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300' htmlFor='verify-email'>
          {t('auth.form.email')}
        </label>
        <input
          id='verify-email'
          type='email'
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className='h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-50 dark:focus:border-slate-500 dark:focus:bg-slate-700'
          placeholder={t('auth.form.emailPlaceholder')}
        />
      </div>

      <div>
        <label className='mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300' htmlFor='otp'>
          {t('auth.verify.codeLabel')}
        </label>
        <input
          id='otp'
          type='text'
          inputMode='numeric'
          autoComplete='one-time-code'
          required
          value={otp}
          onChange={(event) => setOtp(event.target.value)}
          className='h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-50 dark:focus:border-slate-500 dark:focus:bg-slate-700'
          placeholder={t('auth.verify.codePlaceholder')}
        />
      </div>

      {error ? (
        <p
          role='alert'
          className='rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/20 dark:text-rose-400'
        >
          {error}
        </p>
      ) : null}

      {success ? (
        <p
          role='status'
          className='rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-300'
        >
          {success}
        </p>
      ) : null}

      <button
        type='submit'
        disabled={isSubmitting}
        className='inline-flex h-12 w-full items-center justify-center rounded-2xl bg-action px-5 text-sm font-semibold text-white transition hover:bg-action-hover disabled:cursor-not-allowed disabled:opacity-60'
      >
        {isSubmitting ? t('auth.verify.submitting') : t('auth.verify.submit')}
      </button>

      <button
        type='button'
        onClick={handleResend}
        disabled={isResending || resendWait > 0}
        className='inline-flex h-11 w-full items-center justify-center rounded-2xl text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 dark:text-slate-300 dark:hover:bg-slate-700/50'
      >
        {isResending
          ? t('auth.verify.resending')
          : resendWait > 0
            ? t('auth.verify.resendIn').replace('{seconds}', String(resendWait))
            : t('auth.verify.resend')}
      </button>
    </form>
  );
}
