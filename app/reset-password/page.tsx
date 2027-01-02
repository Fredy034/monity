import { redirect } from 'next/navigation';

import { AuthShell } from '@/components/auth/auth-shell';
import { ResetPasswordForm } from '@/components/auth/reset-password-form';
import { isEmailDeliveryEnabled } from '@/lib/email-delivery';
import { withLocale } from '@/lib/i18n';
import { getServerTranslator } from '@/lib/i18n/server';

export default async function ResetPasswordPage() {
  const { locale, t } = await getServerTranslator();

  if (!isEmailDeliveryEnabled()) redirect(withLocale(locale, '/sign-in'));

  return (
    <AuthShell eyebrow='Monity' title={t('auth.reset.title')} description={t('auth.reset.text')}>
      <ResetPasswordForm />
    </AuthShell>
  );
}
