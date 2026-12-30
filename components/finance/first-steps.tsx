'use client';

import Link from 'next/link';

import { financeUi } from '@/components/finance/ui';
import { useI18n } from '@/lib/i18n/client';

/** Shown instead of an empty dashboard until the person has an account. */
export function FirstSteps() {
  const { t, withLocale } = useI18n();
  const steps = [
    { title: t('firstSteps.accountTitle'), text: t('firstSteps.accountText') },
    { title: t('firstSteps.transactionTitle'), text: t('firstSteps.transactionText') },
    { title: t('firstSteps.dashboardTitle'), text: t('firstSteps.dashboardText') },
  ];

  return (
    <section className={financeUi.formCard}>
      <h2 className='text-lg font-semibold text-slate-950 dark:text-slate-100'>{t('firstSteps.title')}</h2>
      <p className='mt-1 text-sm text-slate-600 dark:text-slate-400'>{t('firstSteps.subtitle')}</p>
      <ol className='mt-5 space-y-4'>
        {steps.map((step, index) => (
          <li key={step.title} className='flex gap-3'>
            <span
              aria-hidden='true'
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                index === 0
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
              }`}
            >
              {index + 1}
            </span>
            <div className='min-w-0'>
              <h3 className='font-medium text-slate-900 dark:text-slate-100'>{step.title}</h3>
              <p className='mt-0.5 text-sm text-slate-600 dark:text-slate-400'>{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <Link href={withLocale('/accounts')} className={`${financeUi.primaryButton} mt-6 w-full sm:w-auto`}>
        {t('firstSteps.action')}
      </Link>
    </section>
  );
}
