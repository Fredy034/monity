'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';

import { DeleteConfirmDialog } from '@/components/finance/delete-confirm-dialog';
import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import {
  InvestmentCloseForm,
  InvestmentForm,
  InvestmentPayoutForm,
  type InvestmentAccount,
} from '@/components/finance/investment-forms';
import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast-provider';
import { apiJson, apiRequest } from '@/lib/api-client';
import { formatDateOnly, localDateOnly } from '@/lib/finance/dates';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import {
  addMonths,
  estimatePayment,
  investedByCurrency,
  termProgress,
  type Investment,
} from '@/lib/finance/investments';
import { useI18n } from '@/lib/i18n/client';
import { useLoadEffect } from '@/lib/use-load-effect';
import { usePendingAction } from '@/lib/use-pending-action';

type OpenDialog = { kind: 'create' } | { kind: 'edit' | 'close' | 'payout' | 'delete'; investment: Investment };

export function InvestmentsManager() {
  const { t, locale, errorText, withLocale } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { addToast } = useToast();
  const [data, setData] = useState<{ investments: Investment[]; accounts: InvestmentAccount[] } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [isFormBusy, setIsFormBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { isPending, run } = usePendingAction();

  const load = useCallback(async () => {
    try {
      const [investments, accounts] = await Promise.all([
        apiJson<{ data: Investment[] }>('/api/investments'),
        apiJson<{ data: InvestmentAccount[] }>('/api/accounts'),
      ]);
      setData({ investments: investments.data, accounts: accounts.data });
      setLoadError(null);
    } catch (reason) {
      setLoadError(errorText(reason, t('investments.loadFailed')));
    }
  }, [errorText, t]);

  useLoadEffect(load);

  const closeDialog = () => setDialog(null);

  async function onSaved() {
    closeDialog();
    addToast({ title: t('investments.savedTitle'), description: t('investments.savedText') });
    await load();
  }

  async function onDelete(investment: Investment) {
    await run(async () => {
      setDeleteError(null);
      try {
        await apiRequest(`/api/investments/${investment.id}`, { method: 'DELETE' });
      } catch (reason) {
        setDeleteError(errorText(reason, t('investments.deleteFailed')));
        return;
      }
      closeDialog();
      addToast({ title: t('investments.deletedTitle'), description: t('investments.deletedText') });
      await load();
    });
  }

  async function onUndo(investment: Investment, target: 'close' | 'payouts') {
    const isPayout = target === 'payouts';
    await run(async () => {
      try {
        await apiRequest(`/api/investments/${investment.id}/${target}`, { method: 'DELETE' });
      } catch (reason) {
        addToast({
          title: t(isPayout ? 'investments.payoutUndoFailed' : 'investments.reopenFailed'),
          description: errorText(reason, t('investments.saveFailed')),
          variant: 'error',
        });
        return;
      }
      addToast({
        title: t(isPayout ? 'investments.payoutUndoneTitle' : 'investments.reopenedTitle'),
        description: t(isPayout ? 'investments.payoutUndoneText' : 'investments.reopenedText'),
      });
      await load();
    });
  }

  if (!data) {
    return loadError ? (
      <div className='space-y-3'>
        <p role='alert' className={financeUi.errorBanner}>
          {loadError}
        </p>
        <Button onClick={() => void load()}>{t('common.retry')}</Button>
      </div>
    ) : (
      <div role='status' className='space-y-4'>
        <span className='sr-only'>{t('common.loading')}</span>
        <div className='h-28 animate-pulse rounded-xl bg-surface-muted motion-reduce:animate-none' />
        <div className='h-52 animate-pulse rounded-xl bg-surface-muted motion-reduce:animate-none' />
      </div>
    );
  }

  const { investments, accounts } = data;
  const today = localDateOnly();
  const rate = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const plural = new Intl.PluralRules(locale);
  const active = investments.filter((item) => item.status === 'active');
  const closed = investments
    .filter((item) => item.status !== 'active')
    .sort((a, b) => (b.closed_on ?? '').localeCompare(a.closed_on ?? ''));
  const hasActiveAccount = accounts.some((item) => item.is_active);
  const money = (value: number, currency: string) =>
    displayFinancialValue(formatMoney(value, { locale, currency }), shouldMask);
  const title = (item: Investment) => `CDT ${item.account_name}`;
  const openDelete = (investment: Investment) => {
    setDeleteError(null);
    setDialog({ kind: 'delete', investment });
  };

  const figure = (label: string, value: string, tone = 'text-content') => (
    <div>
      <dt className='text-sm text-content-muted'>{label}</dt>
      <dd className={`mt-1 text-lg font-semibold wrap-anywhere ${tone}`}>{value}</dd>
    </div>
  );

  function renderActive(item: Investment) {
    const isMonthly = item.payout === 'monthly';
    const gain = estimatePayment(item);
    const hasPayoutLeft = isMonthly && item.payouts_count < item.term_months;
    const nextPayout = addMonths(item.start_date, item.payouts_count + 1);
    const isPayoutDue = hasPayoutLeft && nextPayout <= today;
    const { daysLeft, percent } = termProgress(item.start_date, item.maturity_date, today);
    const hasMatured = item.maturity_date <= today;
    const maturity = formatDateOnly(item.maturity_date, locale);

    return (
      <article key={item.id} className={`${financeUi.listCard} space-y-4`}>
        <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
          <div className='min-w-0'>
            <h3 className='font-semibold wrap-anywhere text-content'>{title(item)}</h3>
            <p className='text-sm text-content-muted'>
              {t(item.renewed_from_id ? 'investments.renewedRate' : 'investments.annualRate').replace(
                '{rate}',
                rate.format(item.annual_rate),
              )}
              {item.nominal_rate === null
                ? null
                : ` · ${t('investments.nominalShort').replace('{rate}', rate.format(item.nominal_rate))}`}
            </p>
          </div>
          <div className='flex flex-wrap gap-2'>
            {hasPayoutLeft ? (
              <Button
                variant={isPayoutDue ? 'primary' : 'secondary'}
                className='w-full sm:w-auto'
                onClick={() => setDialog({ kind: 'payout', investment: item })}
              >
                {t('investments.registerPayout')}
              </Button>
            ) : null}
            <Button
              variant={hasMatured && !isPayoutDue ? 'primary' : 'secondary'}
              className='w-full sm:w-auto'
              onClick={() => setDialog({ kind: 'close', investment: item })}
            >
              {t('investments.registerClose')}
            </Button>
            <Button className='flex-1 sm:flex-none' onClick={() => setDialog({ kind: 'edit', investment: item })}>
              {t('common.edit')}
            </Button>
            <Button variant='danger' className='flex-1 sm:flex-none' onClick={() => openDelete(item)}>
              {t('common.delete')}
            </Button>
          </div>
        </div>
        <dl className='grid gap-3 sm:grid-cols-3'>
          {figure(t('investments.principal'), money(item.principal, item.currency))}
          {figure(
            t(isMonthly ? 'investments.monthlyInterest' : 'investments.estimatedGain'),
            money(gain, item.currency),
            'text-positive',
          )}
          {isMonthly
            ? figure(t('investments.receivedInterest'), money(item.payouts_total, item.currency))
            : figure(t('investments.expectedTotal'), money(item.principal + gain, item.currency))}
        </dl>
        {isMonthly ? (
          <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-content-muted'>
            <p>
              <span className={isPayoutDue ? 'font-semibold text-warning' : undefined}>
                {hasPayoutLeft
                  ? t(isPayoutDue ? 'investments.payoutDue' : 'investments.nextPayout').replace(
                      '{date}',
                      formatDateOnly(nextPayout, locale),
                    )
                  : t('investments.allPayoutsReceived')}
              </span>{' '}
              ·{' '}
              {t('investments.payoutProgress')
                .replace('{count}', String(item.payouts_count))
                .replace('{total}', String(item.term_months))}
            </p>
            {item.payouts_count > 0 ? (
              <Button onClick={() => void onUndo(item, 'payouts')} disabled={isPending}>
                {t('investments.undoPayout')}
              </Button>
            ) : null}
          </div>
        ) : null}
        <div>
          <div aria-hidden='true' className='h-2 overflow-hidden rounded-full bg-line'>
            <div className='h-2 rounded-full bg-(--chart-balance)' style={{ width: `${percent}%` }} />
          </div>
          <div className='mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-content-muted'>
            <span>{t('investments.openedOn').replace('{date}', formatDateOnly(item.start_date, locale))}</span>
            {hasMatured ? (
              <strong className='font-semibold text-warning'>
                {t('investments.maturedOn').replace('{date}', maturity)}
              </strong>
            ) : (
              <span>
                <strong className='font-semibold text-content'>
                  {t(plural.select(daysLeft) === 'one' ? 'investments.daysLeft_one' : 'investments.daysLeft_other').replace(
                    '{count}',
                    String(daysLeft),
                  )}
                </strong>{' '}
                · {t('investments.maturesOnDate').replace('{date}', maturity)}
              </span>
            )}
          </div>
        </div>
      </article>
    );
  }

  function renderClosed(item: Investment) {
    const gain = (item.final_amount ?? 0) - item.principal + item.payouts_total;
    return (
      <article
        key={item.id}
        className={`${financeUi.listCard} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}
      >
        <div className='min-w-0'>
          <h3 className='font-semibold wrap-anywhere text-content'>{title(item)}</h3>
          <p className='text-sm text-content-muted'>
            {t(item.status === 'renewed' ? 'investments.renewedOnDate' : 'investments.collectedOnDate').replace(
              '{date}',
              formatDateOnly(item.closed_on ?? '', locale),
            )}
          </p>
          <p className='mt-1 text-sm text-content'>
            {money(item.principal, item.currency)} → {money(item.final_amount ?? 0, item.currency)}{' '}
            <span className={`font-semibold ${gain < 0 ? 'text-negative' : 'text-positive'}`}>
              ({money(gain, item.currency)})
            </span>
          </p>
          {item.payouts_total > 0 ? (
            <p className='text-sm text-content-muted'>
              {t('investments.includesInterest').replace('{amount}', () => money(item.payouts_total, item.currency))}
            </p>
          ) : null}
        </div>
        {item.status === 'collected' ? (
          <div className='flex flex-wrap gap-2'>
            <Button className='flex-1 sm:flex-none' onClick={() => void onUndo(item, 'close')} disabled={isPending}>
              {t('investments.reopen')}
            </Button>
            <Button variant='danger' className='flex-1 sm:flex-none' onClick={() => openDelete(item)}>
              {t('common.delete')}
            </Button>
          </div>
        ) : null}
      </article>
    );
  }

  const formProps = { accounts, onSaved, onCancel: closeDialog, onBusyChange: setIsFormBusy };

  return (
    <div className='space-y-6'>
      {loadError ? (
        <p role='alert' className={financeUi.errorBanner}>
          {loadError}
        </p>
      ) : null}

      {[...investedByCurrency(investments)].map(([currency, total]) => {
        const available = accounts
          .filter((item) => item.currency === currency)
          .reduce((sum, item) => sum + item.current_balance, 0);
        const cards = [
          { label: t('investments.available'), value: available, help: t('investments.availableHelp') },
          {
            label: t('investments.invested'),
            value: total.invested,
            help: t('investments.investedHelp').replace('{amount}', () => money(total.gain, currency)),
            tone: 'text-positive',
          },
          { label: t('investments.netWorth'), value: available + total.invested, help: t('investments.netWorthHelp') },
        ];
        return (
          <section key={currency} aria-label={currency} className='grid gap-3 sm:grid-cols-3'>
            {cards.map((card) => (
              <article key={card.label} className={financeUi.listCard}>
                <p className='text-sm text-content-muted'>{card.label}</p>
                <p
                  className={`mt-1 text-2xl font-semibold wrap-anywhere sm:text-xl lg:text-2xl ${card.value < 0 ? 'text-negative' : (card.tone ?? 'text-content')}`}
                >
                  {money(card.value, currency)}
                </p>
                <p className='mt-1 text-sm text-content-muted'>{card.help}</p>
              </article>
            ))}
          </section>
        );
      })}

      <section className='space-y-3'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <h2 className={financeUi.sectionTitle}>{t('investments.active')}</h2>
          {hasActiveAccount ? (
            <Button variant='primary' onClick={() => setDialog({ kind: 'create' })}>
              {t('investments.register')}
            </Button>
          ) : null}
        </div>
        {active.length === 0 ? (
          <div className={financeUi.emptyState}>
            <p>{t(hasActiveAccount ? 'investments.empty' : 'investments.needsAccount')}</p>
            {hasActiveAccount ? null : (
              <Link href={withLocale('/accounts')} className={`${financeUi.primaryButton} mt-3`}>
                {t('investments.goToAccounts')}
              </Link>
            )}
          </div>
        ) : null}
        {active.map(renderActive)}
      </section>

      {closed.length > 0 ? (
        <details>
          <summary className='flex min-h-11 cursor-pointer items-center font-medium text-content-muted'>
            {t('investments.closed')} ({closed.length})
          </summary>
          <div className='mt-3 space-y-3'>{closed.map(renderClosed)}</div>
        </details>
      ) : null}

      {dialog && dialog.kind !== 'delete' ? (
        <Dialog
          title={t(
            dialog.kind === 'create'
              ? 'investments.register'
              : dialog.kind === 'edit'
                ? 'investments.editTitle'
                : dialog.kind === 'payout'
                  ? 'investments.registerPayout'
                  : 'investments.registerClose',
          )}
          description={dialog.kind === 'create' ? t('investments.registerHelp') : title(dialog.investment)}
          closeLabel={t('common.close')}
          onClose={closeDialog}
          isBusy={isFormBusy}
        >
          {dialog.kind === 'close' ? (
            <InvestmentCloseForm {...formProps} investment={dialog.investment} />
          ) : dialog.kind === 'payout' ? (
            <InvestmentPayoutForm {...formProps} investment={dialog.investment} />
          ) : (
            <InvestmentForm {...formProps} investment={dialog.kind === 'edit' ? dialog.investment : undefined} />
          )}
        </Dialog>
      ) : null}

      {dialog?.kind === 'delete' ? (
        <DeleteConfirmDialog
          isOpen
          title={t('investments.deleteTitle')}
          description={t('investments.deleteDescription')}
          impact={t(dialog.investment.renewed_from_id ? 'investments.deleteRenewalImpact' : 'investments.deleteImpact')}
          resourceLabel='CDT'
          resourceName={`${title(dialog.investment)} · ${money(dialog.investment.principal, dialog.investment.currency)}`}
          confirmLabel={isPending ? t('investments.deleting') : t('investments.deleteAction')}
          cancelLabel={t('common.cancel')}
          closeLabel={t('common.close')}
          isSubmitting={isPending}
          error={deleteError}
          onCancel={closeDialog}
          onConfirm={() => void onDelete(dialog.investment)}
        />
      ) : null}
    </div>
  );
}
