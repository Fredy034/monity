import { redirect } from 'next/navigation';

import { InvestmentsManager } from '@/components/finance/investments-manager';
import { FinanceShell } from '@/components/finance/finance-shell';
import { withLocale } from '@/lib/i18n';
import { getServerTranslator } from '@/lib/i18n/server';
import { getResolvedSessionFromCookies } from '@/lib/insforge/session';
import { requireLegalAcceptance } from '@/lib/legal/page';
import { cookies } from 'next/headers';

export default async function InvestmentsPage() {
  const session = await getResolvedSessionFromCookies(await cookies());
  const { locale, t } = await getServerTranslator();

  if (!session) {
    redirect(withLocale(locale, `/sign-in?next=${encodeURIComponent(withLocale(locale, '/investments'))}`));
  }
  await requireLegalAcceptance(session, locale);

  return (
    <FinanceShell
      title={t('investments.pageTitle')}
      subtitle={t('investments.pageSubtitle')}
      account={{
        email: session.user.email,
        displayName: session.user.displayName,
        avatarUrl: session.user.profile?.avatar_url ?? null,
      }}
    >
      <InvestmentsManager />
    </FinanceShell>
  );
}
