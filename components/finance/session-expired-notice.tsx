'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { financeUi } from '@/components/finance/ui';
import { SESSION_ACTIVE_EVENT, SESSION_EXPIRED_EVENT } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n/client';

/** Signing in opens in another tab so that a half-written form in this one is not lost. */
export function SessionExpiredNotice() {
  const { t, withLocale } = useI18n();
  const pathname = usePathname();
  const [isExpired, setIsExpired] = useState(false);

  useEffect(() => {
    const markExpired = () => setIsExpired(true);
    const markActive = () => setIsExpired(false);
    window.addEventListener(SESSION_EXPIRED_EVENT, markExpired);
    window.addEventListener(SESSION_ACTIVE_EVENT, markActive);
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, markExpired);
      window.removeEventListener(SESSION_ACTIVE_EVENT, markActive);
    };
  }, []);

  if (!isExpired) return null;

  return (
    <div
      role='alert'
      className='mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200'
    >
      <div>
        <p className='font-semibold'>{t('session.expiredTitle')}</p>
        <p className='mt-1'>{t('session.expiredText')}</p>
      </div>
      <a
        href={withLocale(`/sign-in?next=${encodeURIComponent(pathname)}`)}
        target='_blank'
        rel='noopener'
        className={financeUi.secondaryButton}
      >
        {t('session.signInAgain')}
      </a>
    </div>
  );
}
