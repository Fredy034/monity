import { redirect } from 'next/navigation';

import { FinanceShell } from '@/components/finance/finance-shell';
import { TransactionsManager } from '@/components/finance/transactions-manager';
import { withLocale } from '@/lib/i18n';
import { getServerTranslator } from '@/lib/i18n/server';
import { getResolvedSessionFromCookies } from '@/lib/insforge/session';
import { requireLegalAcceptance } from '@/lib/legal/page';
import { cookies } from 'next/headers';

export default async function TransactionsPage() {
  const session = await getResolvedSessionFromCookies(await cookies());
  const { locale, t } = await getServerTranslator();

  if (!session) {
    redirect(withLocale(locale, `/sign-in?next=${encodeURIComponent(withLocale(locale, '/transactions'))}`));
  }
  await requireLegalAcceptance(session, locale);

  return (
    <FinanceShell
      title={t('transactions.pageTitle')}
      subtitle={t('transactions.pageSubtitle')}
      account={{
        email: session.user.email,
        displayName: session.user.displayName,
        avatarUrl: session.user.profile?.avatar_url ?? null,
      }}
    >
      <TransactionsManager />
    </FinanceShell>
  );
}
