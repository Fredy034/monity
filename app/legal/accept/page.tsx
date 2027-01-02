import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { AuthShell } from '@/components/auth/auth-shell';
import { LogoutButton } from '@/components/auth/logout-button';
import { PrivacyControls } from '@/components/finance/privacy-controls';
import { AcceptForm } from '@/components/legal/accept-form';
import { withLocale } from '@/lib/i18n';
import { getServerTranslator } from '@/lib/i18n/server';
import { getResolvedSessionFromCookies } from '@/lib/insforge/session';
import { getLegalConfig } from '@/lib/legal/config';

export default async function AcceptLegalPage() {
  const session = await getResolvedSessionFromCookies(await cookies());
  const { locale, t } = await getServerTranslator();
  const legal = getLegalConfig();

  if (!session) redirect(withLocale(locale, '/sign-in'));
  if (!legal) redirect(withLocale(locale, '/dashboard'));

  return (
    <AuthShell eyebrow='Monity' title={t('legal.acceptTitle')} description={t('legal.acceptText')}>
      <p className='mb-4 text-sm leading-6 text-content-muted'>{t('legal.acceptText')}</p>
      <AcceptForm version={legal.version} />
      <div className='mt-6 space-y-4'>
        <LogoutButton className='w-full' />
        <PrivacyControls email={session.user.email} />
      </div>
    </AuthShell>
  );
}
