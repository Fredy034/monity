'use client';

import { useCallback, useEffect, useState } from 'react';

import { DeleteConfirmDialog } from '@/components/finance/delete-confirm-dialog';
import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { StyledSelect } from '@/components/finance/styled-select';
import { financeUi } from '@/components/finance/ui';
import { useToast } from '@/components/ui/toast-provider';
import { apiJson, apiRequest } from '@/lib/api-client';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import { useI18n } from '@/lib/i18n/client';
import { usePendingAction } from '@/lib/use-pending-action';

type Account = {
  id: string;
  name: string;
  type: string;
  initial_balance: number;
  current_balance: number;
  currency: string;
  is_active: boolean;
};

export function AccountsManager() {
  const { t, locale, errorText } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { addToast } = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [name, setName] = useState('');
  const [type, setType] = useState('bank');
  const [currency, setCurrency] = useState('USD');
  const [initialBalance, setInitialBalance] = useState('0');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Account | null>(null);
  const { isPending: isDeleting, run: runDelete } = usePendingAction();
  const { isPending: isCreating, run: runCreate } = usePendingAction();

  const reportError = useCallback(
    (reason: unknown, title: string, fallback: string) => {
      const message = errorText(reason, fallback);
      setError(message);
      addToast({ title, description: message, variant: 'error' });
    },
    [addToast, errorText],
  );

  const load = useCallback(async () => {
    setIsLoading(true);

    try {
      const payload = await apiJson<{ data?: Account[] }>('/api/accounts');
      setAccounts(payload.data ?? []);
      setError(null);
    } catch (reason) {
      reportError(reason, t('accounts.loadErrorTitle'), t('accounts.loadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [reportError, t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    await runCreate(async () => {
      try {
        await apiRequest('/api/accounts', {
          method: 'POST',
          body: { name, type, currency, initialBalance: Number(initialBalance), isActive: true },
        });
      } catch (reason) {
        reportError(reason, t('accounts.createErrorTitle'), t('accounts.createFailed'));
        return;
      }

      setName('');
      setInitialBalance('0');
      addToast({ title: t('accounts.createSuccessTitle'), description: t('accounts.createSuccessText') });
      await load();
    });
  }

  async function onDeleteConfirm() {
    if (!deleteTarget) return;
    const target = deleteTarget;

    await runDelete(async () => {
      try {
        await apiRequest(`/api/accounts/${target.id}`, { method: 'DELETE' });
      } catch (reason) {
        reportError(reason, t('accounts.deleteErrorTitle'), t('accounts.deleteFailed'));
        return;
      }

      setError(null);
      setDeleteTarget(null);
      addToast({ title: t('accounts.deleteSuccessTitle'), description: t('accounts.deleteSuccessText') });
      await load();
    });
  }

  return (
    <div className='space-y-6'>
      <form className={`${financeUi.formCard} grid gap-3 sm:grid-cols-2 xl:grid-cols-5`} onSubmit={onCreate}>
        <div>
          <label className={financeUi.label}>{t('accounts.name')}</label>
          <input
            className={financeUi.input}
            placeholder={t('accounts.namePlaceholder')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </div>
        <div>
          <label className={financeUi.label}>{t('accounts.type')}</label>
          <StyledSelect value={type} onChange={(event) => setType(event.target.value)}>
            <option value='bank'>{t('accounts.accountTypeBank')}</option>
            <option value='cash'>{t('accounts.accountTypeCash')}</option>
            <option value='credit_card'>{t('accounts.accountTypeCreditCard')}</option>
            <option value='debit_card'>{t('accounts.accountTypeDebitCard')}</option>
          </StyledSelect>
        </div>
        <div>
          <label className={financeUi.label}>{t('accounts.currency')}</label>
          <input
            className={financeUi.input}
            placeholder='USD'
            value={currency}
            maxLength={3}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
            required
          />
        </div>
        <div>
          <label className={financeUi.label}>{t('accounts.openingBalance')}</label>
          <input
            type='number'
            step='0.01'
            className={financeUi.input}
            placeholder='0.00'
            value={initialBalance}
            onChange={(event) => setInitialBalance(event.target.value)}
            onFocus={() => {
              if (initialBalance === '0') setInitialBalance('');
            }}
            required
          />
        </div>
        <div className='flex items-end'>
          <button type='submit' className={`${financeUi.primaryButton} w-full`} disabled={isCreating}>
            {isCreating ? t('common.saving') : t('accounts.add')}
          </button>
        </div>
      </form>

      {error ? <p className={financeUi.errorBanner}>{error}</p> : null}

      {isLoading ? (
        <div className={financeUi.loadingWrap}>
          <span className={financeUi.spinner} />
          <span>{t('accounts.loading')}</span>
        </div>
      ) : null}

      <div className='space-y-3'>
        {!isLoading && accounts.length === 0 ? <div className={financeUi.emptyState}>{t('accounts.empty')}</div> : null}
        {accounts.map((account) => (
          <article
            key={account.id}
            className={`${financeUi.listCard} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}
          >
            <div className='min-w-0'>
              <p className='font-semibold text-slate-900 dark:text-slate-100'>{account.name}</p>
              <p className='text-sm text-slate-600 dark:text-slate-400'>
                {account.type.replace('_', ' ')} | {account.currency}
              </p>
              <p className='mt-1 text-sm font-medium text-emerald-600'>
                {t('accounts.currentBalance')}:{' '}
                {displayFinancialValue(formatMoney(account.current_balance, { locale, currency: account.currency }), shouldMask)}
              </p>
            </div>
            <button
              type='button'
              className={`${financeUi.dangerButton} w-full sm:w-auto`}
              onClick={() => setDeleteTarget(account)}
              disabled={isDeleting}
            >
              {t('common.delete')}
            </button>
          </article>
        ))}
      </div>

      <DeleteConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={t('accounts.deleteConfirmTitle')}
        description={t('accounts.deleteConfirmDescription')}
        impact={t('accounts.deleteConfirmImpact')}
        resourceLabel={t('accounts.deleteConfirmResourceLabel')}
        resourceName={deleteTarget?.name ?? ''}
        confirmLabel={isDeleting ? t('accounts.deleteInProgress') : t('accounts.deleteConfirmAction')}
        cancelLabel={t('common.cancel')}
        closeLabel={t('common.close')}
        isSubmitting={isDeleting}
        onCancel={() => {
          if (isDeleting) return;
          setDeleteTarget(null);
        }}
        onConfirm={onDeleteConfirm}
      />
    </div>
  );
}
