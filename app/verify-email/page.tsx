import { redirect } from 'next/navigation';

import { AuthShell } from '@/components/auth/auth-shell';
import { VerificationForm } from '@/components/auth/verification-form';
import { isEmailDeliveryEnabled } from '@/lib/email-delivery';
import { withLocale } from '@/lib/i18n';
import { getServerTranslator } from '@/lib/i18n/server';
import { getResolvedSessionFromCookies } from '@/lib/insforge/session';
import { cookies } from 'next/headers';

export default async function VerifyEmailPage() {
  const session = await getResolvedSessionFromCookies(await cookies());
  const { locale, t } = await getServerTranslator();

  if (session) {
    redirect(withLocale(locale, '/dashboard'));
  }

  if (!isEmailDeliveryEnabled()) redirect(withLocale(locale, '/sign-in'));

  return (
    <AuthShell
      eyebrow={t('auth.verify.eyebrow')}
      title={t('auth.verify.title')}
      description={t('auth.verify.description')}
    >
      <div className='mb-6'>
        <h2 className='text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-300'>
          {t('auth.verify.cardTitle')}
        </h2>
        <p className='mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400'>{t('auth.verify.cardText')}</p>
      </div>
      <VerificationForm endpoint='/api/auth/verify-email' />
    </AuthShell>
  );
}
