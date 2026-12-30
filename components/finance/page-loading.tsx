import { financeUi } from '@/components/finance/ui';
import { getServerTranslator } from '@/lib/i18n/server';

/** Same frame as FinanceShell, so the page does not jump when it arrives. */
export async function PageLoading() {
  const { t } = await getServerTranslator();
  const block = 'animate-pulse rounded-xl bg-surface-muted motion-reduce:animate-none';

  return (
    <main className={financeUi.shellBackground} aria-busy='true'>
      <div className={`mx-auto w-full max-w-7xl ${financeUi.panel}`}>
        <p role='status' className='sr-only'>
          {t('common.loading')}
        </p>
        <div className='flex items-center justify-between border-b border-line pb-4'>
          <div className={`h-11 w-28 ${block}`} />
          <div className={`h-11 w-24 ${block}`} />
        </div>
        <div className={`mt-5 h-8 w-48 ${block}`} />
        <div className={`mt-3 h-4 w-64 max-w-full ${block}`} />
        <div className={`mt-8 h-40 ${block}`} />
        <div className={`mt-4 h-64 ${block}`} />
      </div>
    </main>
  );
}
