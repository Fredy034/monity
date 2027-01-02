import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { FinanceShell } from '@/components/finance/finance-shell';
import { ProfileSettingsForm } from '@/components/finance/profile-settings-form';
import { isEmailDeliveryEnabled } from '@/lib/email-delivery';
import { withLocale } from '@/lib/i18n';
import { getServerTranslator } from '@/lib/i18n/server';
import { getResolvedSessionFromCookies } from '@/lib/insforge/session';
import { requireLegalAcceptance } from '@/lib/legal/page';

export default async function ProfileSettingsPage() {
  const session = await getResolvedSessionFromCookies(await cookies());
  const { locale, t } = await getServerTranslator();

  if (!session) {
    redirect(withLocale(locale, `/sign-in?next=${encodeURIComponent(withLocale(locale, '/settings/profile'))}`));
  }
  await requireLegalAcceptance(session, locale);

  return (
    <FinanceShell
      title={t('profile.pageTitle')}
      subtitle={t('profile.pageSubtitle')}
      account={{
        email: session.user.email,
        displayName: session.user.displayName,
        avatarUrl: session.user.profile?.avatar_url ?? null,
      }}
    >
      <ProfileSettingsForm
        avatarUrl={session.user.profile?.avatar_url ?? null}
        initialDisplayName={session.user.displayName ?? ''}
        initialEmail={session.user.email}
        hasEmailDelivery={isEmailDeliveryEnabled()}
      />
    </FinanceShell>
  );
}
