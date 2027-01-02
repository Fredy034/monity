import Link from 'next/link';
import { notFound } from 'next/navigation';

import { withLocale } from '@/lib/i18n';
import { getServerTranslator } from '@/lib/i18n/server';
import { getLegalConfig } from '@/lib/legal/config';
import { getLegalDocument, type LegalDocumentName } from '@/lib/legal/documents';

export async function LegalDocumentPage({ name }: { name: LegalDocumentName }) {
  const config = getLegalConfig();
  if (!config) notFound();

  const { locale, t } = await getServerTranslator();
  const document = getLegalDocument(name, locale, config);

  return (
    <main className='mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-8'>
      <Link href={withLocale(locale, '/')} className='inline-flex min-h-11 items-center text-sm underline underline-offset-4'>
        {t('common.backHome')}
      </Link>
      <h1 className='mt-4 text-3xl font-semibold tracking-tight'>{document.title}</h1>
      <p className='mt-2 text-sm text-content-subtle'>
        {t('legal.version')}: {config.version}
      </p>
      {document.sections.map((section) => (
        <section key={section.heading} className='mt-8'>
          <h2 className='text-xl font-semibold'>{section.heading}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph} className='mt-3 leading-7 text-content-muted'>
              {paragraph}
            </p>
          ))}
        </section>
      ))}
    </main>
  );
}
