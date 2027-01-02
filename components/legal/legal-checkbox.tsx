'use client';

import Link from 'next/link';

import { useI18n } from '@/lib/i18n/client';

export function LegalCheckbox({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const { t, withLocale } = useI18n();
  const link = 'font-medium underline underline-offset-4';

  return (
    <div className='flex items-start gap-3 text-sm leading-6 text-content-muted'>
      <input
        id='legal-acceptance'
        type='checkbox'
        required
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className='mt-0.5 h-5 w-5 shrink-0 accent-action'
      />
      <div>
        <label htmlFor='legal-acceptance'>{t('legal.accept')}</label>{' '}
        <Link className={link} href={withLocale('/legal/privacy')} target='_blank'>
          {t('legal.privacy')}
        </Link>
        {' · '}
        <Link className={link} href={withLocale('/legal/terms')} target='_blank'>
          {t('legal.terms')}
        </Link>
      </div>
    </div>
  );
}
