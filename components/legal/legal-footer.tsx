import Link from 'next/link';

import { withLocale } from '@/lib/i18n';
import { getServerTranslator } from '@/lib/i18n/server';
import { getLegalConfig } from '@/lib/legal/config';

export async function LegalFooter() {
  const config = getLegalConfig();
  if (!config) return null;

  const { locale, t } = await getServerTranslator();
  const link = 'inline-flex min-h-11 items-center underline underline-offset-4';

  return (
    <footer className='flex flex-wrap items-center justify-center gap-x-6 border-t border-line bg-surface px-4 py-3 text-sm text-content-muted'>
      <span>{config.controller}</span>
      <Link className={link} href={withLocale(locale, '/legal/privacy')}>
        {t('legal.privacy')}
      </Link>
      <Link className={link} href={withLocale(locale, '/legal/terms')}>
        {t('legal.terms')}
      </Link>
      <a className={link} href={`mailto:${config.contactEmail}`}>
        {t('legal.contact')}
      </a>
    </footer>
  );
}
