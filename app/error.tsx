'use client';

import { useEffect } from 'react';

import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n/client';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t, withLocale } = useI18n();

  useEffect(() => {
    console.error('Page failed:', error);
  }, [error]);

  return (
    <main className={`${financeUi.shellBackground} flex items-center justify-center`}>
      <div role='alert' className={`${financeUi.panel} w-full max-w-md text-center`}>
        <h1 className='text-2xl font-semibold'>{t('common.errorTitle')}</h1>
        <p className='mt-2 text-sm text-content-muted'>{t('common.errorText')}</p>
        <div className='mt-5 flex flex-wrap justify-center gap-2'>
          {/* A full page load on purpose: it also clears whatever broke the page. */}
          <a href={withLocale('/')} className={financeUi.secondaryButton}>
            {t('common.backHome')}
          </a>
          <Button variant='primary' onClick={reset}>
            {t('common.retry')}
          </Button>
        </div>
      </div>
    </main>
  );
}
