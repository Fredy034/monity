'use client';

import googleLogo from '@/public/icons/google.svg';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';

import { Captcha, CAPTCHA_SITE_KEY } from '@/components/auth/captcha';
import { LegalCheckbox } from '@/components/legal/legal-checkbox';
import { apiJson, ApiError } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n/client';
import { pendingEmail } from '@/lib/pending-email';
import { safeNextPath } from '@/lib/safe-next-path';
import Image from 'next/image';

type Props = {
  mode: 'sign-in' | 'sign-up';
  endpoint: string;
  submitLabel: string;
  footerHref: string;
  footerLabel: string;
  showName?: boolean;
  /** Without messages by email there is no recovery, and only Google creates accounts. */
  hasEmailDelivery: boolean;
  /** When there are legal texts to accept, their version. */
  legalVersion?: string;
};

export function CredentialsForm({ mode, endpoint, submitLabel, footerHref, footerLabel, showName = false, hasEmailDelivery, legalVersion }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { locale, t, withLocale, errorText } = useI18n();
  const next = safeNextPath(searchParams.get('next'), '/dashboard');
  const callbackError = searchParams.get('error');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [hasAcceptedLegal, setHasAcceptedLegal] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    callbackError ? errorText({ code: callbackError }, t('auth.form.authFailed')) : null,
  );
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  const isGoogleOnly = mode === 'sign-up' && !hasEmailDelivery;

  const verifyPath = withLocale(`/verify-email?next=${encodeURIComponent(next)}`);

  async function handleGoogle() {
    setError(null);
    setIsGoogleSubmitting(true);
    try {
      const payload = await apiJson<{ url?: string }>('/api/auth/oauth/google/start', { cache: 'no-store' });
      if (!payload.url) throw new Error('Missing Google sign-in URL.');
      window.location.assign(payload.url);
    } catch (reason) {
      setError(errorText(reason, t('auth.form.oauthStartFailed')));
      setIsGoogleSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const payload = await apiJson<{ requiresVerification?: boolean }>(endpoint, {
        method: 'POST',
        body: { email, password, ...(showName ? { name } : {}), ...(legalVersion ? { legalVersion } : {}), ...(captchaToken ? { captchaToken } : {}) },
      });

      if (mode === 'sign-up' && payload.requiresVerification) {
        pendingEmail.save(email.trim());
        router.replace(verifyPath);
        return;
      }

      router.replace(withLocale(next));
      router.refresh();
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === 'email_not_confirmed' && hasEmailDelivery) {
        pendingEmail.save(email.trim());
        router.push(verifyPath);
        return;
      }
      setError(errorText(reason, t('auth.form.authFailed')));
      setCaptchaToken('');
      setCaptchaAttempt((attempt) => attempt + 1);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className='space-y-5' onSubmit={handleSubmit}>
      {isGoogleOnly ? null : (
        <>
          <div>
            <label className='mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300' htmlFor='email'>
              {t('auth.form.email')}
            </label>
            <input
              id='email'
              type='email'
              autoComplete='email'
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className='h-12 w-full rounded-2xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-50 dark:focus:bg-slate-700 dark:focus:border-slate-500 bg-slate-50 px-4 text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white'
              placeholder={t('auth.form.emailPlaceholder')}
            />
          </div>

          {showName ? (
            <div>
              <label className='mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300' htmlFor='name'>
                {t('auth.form.name')}
              </label>
              <input
                id='name'
                type='text'
                autoComplete='name'
                value={name}
                onChange={(event) => setName(event.target.value)}
                className='h-12 w-full rounded-2xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-50 dark:focus:bg-slate-700 dark:focus:border-slate-500 bg-slate-50 px-4 text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white'
                placeholder={t('auth.form.namePlaceholder')}
              />
            </div>
          ) : null}

          <div>
            <label className='mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300' htmlFor='password'>
              {t('auth.form.password')}
            </label>
            <input
              id='password'
              type='password'
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className='h-12 w-full rounded-2xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-50 dark:focus:bg-slate-700 dark:focus:border-slate-500 bg-slate-50 px-4 text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white'
              placeholder='••••••••'
            />
          </div>

          {legalVersion ? <LegalCheckbox checked={hasAcceptedLegal} onChange={setHasAcceptedLegal} /> : null}

          {mode === 'sign-up' && CAPTCHA_SITE_KEY ? (
            <Captcha key={captchaAttempt} siteKey={CAPTCHA_SITE_KEY} locale={locale} onToken={setCaptchaToken} />
          ) : null}
        </>
      )}

      {error ? (
        <p
          role='alert'
          className='rounded-2xl border border-rose-200 dark:border-rose-900/50 dark:bg-rose-950/20 dark:text-rose-400 bg-rose-50 px-4 py-3 text-sm text-rose-700'
        >
          {error}
        </p>
      ) : null}

      {isGoogleOnly ? null : (
        <>
          <button
            type='submit'
            disabled={isSubmitting || (mode === 'sign-up' && Boolean(CAPTCHA_SITE_KEY) && !captchaToken)}
            className='inline-flex h-12 w-full items-center justify-center rounded-2xl bg-action px-5 text-sm font-semibold text-white transition hover:bg-action-hover disabled:cursor-not-allowed disabled:opacity-60'
          >
            {isSubmitting && (
              <span className='mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent' />
            )}
            {isSubmitting ? t('auth.form.processing') : submitLabel}
          </button>

          {mode === 'sign-in' ? (
            <div className='text-sm text-slate-600 dark:text-slate-400'>
              {hasEmailDelivery ? (
                <Link className='inline-flex min-h-11 items-center underline underline-offset-4' href={withLocale('/reset-password')}>
                  {t('auth.form.forgotPassword')}
                </Link>
              ) : null}
              <p className='text-xs leading-5'>{t('auth.form.sessionLength')}</p>
            </div>
          ) : null}

          <div className='relative py-1 text-center'>
            <span className='absolute inset-x-0 top-1/2 h-px dark:bg-slate-700 -translate-y-1/2 bg-slate-200' />
            <span className='relative inline-block dark:bg-slate-800/40 dark:text-slate-400 bg-white px-3 text-xs font-medium uppercase tracking-[0.18em] text-slate-500'>
              {t('auth.form.orContinueWith')}
            </span>
          </div>
        </>
      )}

      <button
        type='button'
        disabled={isGoogleSubmitting}
        onClick={handleGoogle}
        className='inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800/30 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-800/50 bg-white px-5 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-slate-300 hover:bg-slate-50'
      >
        {isGoogleSubmitting ? (
          <span className='inline-flex items-center gap-2'>
            <span className='inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent' />
            {t('auth.form.redirectingToGoogle')}
          </span>
        ) : (
          <>
            <Image src={googleLogo} alt='Google' width={18} height={18} />
            {t('auth.form.continueWithGoogle')}
          </>
        )}
      </button>

      <div className='flex items-center justify-between text-sm text-slate-600 dark:text-slate-400'>
        <Link
          className='inline-flex min-h-11 items-center font-medium text-slate-900 dark:text-slate-50 underline decoration-slate-300 dark:decoration-slate-700 underline-offset-4'
          href={next === '/dashboard' ? footerHref : `${footerHref}?next=${encodeURIComponent(next)}`}
        >
          {footerLabel}
        </Link>
        <Link
          className='inline-flex min-h-11 items-center text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-300'
          href={withLocale('/')}
        >
          {t('common.backHome')}
        </Link>
      </div>
    </form>
  );
}
