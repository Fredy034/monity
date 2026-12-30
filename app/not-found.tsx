import Link from 'next/link';

import { financeUi } from '@/components/finance/ui';
import { withLocale } from '@/lib/i18n';
import { getServerTranslator } from '@/lib/i18n/server';

export default async function NotFound() {
  const { locale, t } = await getServerTranslator();

  return (
    <main className={`${financeUi.shellBackground} flex items-center justify-center`}>
      <div className={`${financeUi.panel} w-full max-w-md text-center`}>
        <h1 className='text-2xl font-semibold'>{t('common.notFoundTitle')}</h1>
        <p className='mt-2 text-sm text-content-muted'>{t('common.notFoundText')}</p>
        <Link href={withLocale(locale, '/')} className={`${financeUi.primaryButton} mt-5`}>
          {t('common.backHome')}
        </Link>
      </div>
    </main>
  );
}
