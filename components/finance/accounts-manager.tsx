'use client';

import { useCallback, useState } from 'react';

import { DeleteConfirmDialog } from '@/components/finance/delete-confirm-dialog';
import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { StyledSelect } from '@/components/finance/styled-select';
import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast-provider';
import { apiJson, apiRequest } from '@/lib/api-client';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import { MAX_NAME_LENGTH } from '@/lib/finance/validation';
import { useI18n } from '@/lib/i18n/client';
import { useLoadEffect } from '@/lib/use-load-effect';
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

const ACCOUNT_TYPES = ['bank', 'cash', 'credit_card', 'debit_card'] as const;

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
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { isPending: isDeleting, run: runDelete } = usePendingAction();
  const { isPending: isCreating, run: runCreate } = usePendingAction();
  const [editing, setEditing] = useState<Account | null>(null);
  const [editBalance, setEditBalance] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const { isPending: isUpdating, run: runUpdate } = usePendingAction();
  const activeAccounts = accounts.filter((account) => account.is_active);
  const archivedAccounts = accounts.filter((account) => !account.is_active);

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

  useLoadEffect(load);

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

  function updateAccount(account: Account) {
    return apiRequest(`/api/accounts/${account.id}`, {
      method: 'PATCH',
      body: {
        name: account.name,
        type: account.type,
        currency: account.currency,
        initialBalance: account.initial_balance,
        isActive: account.is_active,
      },
    });
  }

  async function onSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const target = editing;

    await runUpdate(async () => {
      setEditError(null);
      try {
        await updateAccount({ ...target, initial_balance: Number(editBalance) });
      } catch (reason) {
        setEditError(errorText(reason, t('accounts.updateFailed')));
        return;
      }

      setEditing(null);
      addToast({ title: t('accounts.updateSuccessTitle'), description: t('accounts.updateSuccessText') });
      await load();
    });
  }

  async function onToggleArchived(account: Account) {
    await runUpdate(async () => {
      try {
        await updateAccount({ ...account, is_active: !account.is_active });
      } catch (reason) {
        reportError(reason, t('accounts.updateErrorTitle'), t('accounts.updateFailed'));
        return;
      }

      addToast(
        account.is_active
          ? { title: t('accounts.archiveSuccessTitle'), description: t('accounts.archiveSuccessText') }
          : { title: t('accounts.restoreSuccessTitle'), description: t('accounts.restoreSuccessText') },
      );
      await load();
    });
  }

  async function onDeleteConfirm() {
    if (!deleteTarget) return;
    const target = deleteTarget;

    await runDelete(async () => {
      setDeleteError(null);
      try {
        await apiRequest(`/api/accounts/${target.id}`, { method: 'DELETE' });
      } catch (reason) {
        setDeleteError(errorText(reason, t('accounts.deleteFailed')));
        return;
      }

      setError(null);
      setDeleteTarget(null);
      addToast({ title: t('accounts.deleteSuccessTitle'), description: t('accounts.deleteSuccessText') });
      await load();
    });
  }

  function renderAccount(account: Account) {
    return (
      <article
        key={account.id}
        className={`${financeUi.listCard} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}
      >
        <div className='min-w-0'>
          <p className='font-semibold text-content'>{account.name}</p>
          <p className='text-sm text-content-muted'>
            {t(`accounts.accountType_${account.type}`, account.type)} · {account.currency}
          </p>
          <p className={`mt-1 text-sm font-medium ${account.current_balance < 0 ? 'text-negative' : 'text-content'}`}>
            {t('accounts.currentBalance')}:{' '}
            {displayFinancialValue(
              formatMoney(account.current_balance, { locale, currency: account.currency }),
              shouldMask,
            )}
          </p>
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button
            className='flex-1 sm:flex-none'
            onClick={() => {
              setEditError(null);
              setEditBalance(String(account.initial_balance));
              setEditing(account);
            }}
          >
            {t('common.edit')}
          </Button>
          <Button className='flex-1 sm:flex-none' onClick={() => void onToggleArchived(account)} disabled={isUpdating}>
            {t(account.is_active ? 'accounts.archive' : 'accounts.restore')}
          </Button>
          <Button
            variant='danger'
            className='flex-1 sm:flex-none'
            onClick={() => setDeleteTarget(account)}
            disabled={isDeleting}
          >
            {t('common.delete')}
          </Button>
        </div>
      </article>
    );
  }

  return (
    <div className='space-y-6'>
      <form className={`${financeUi.formCard} grid gap-3 sm:grid-cols-2 xl:grid-cols-5`} onSubmit={onCreate}>
        <Field label={t('accounts.name')}>
          <input
            className={financeUi.input}
            placeholder={t('accounts.namePlaceholder')}
            value={name}
            maxLength={MAX_NAME_LENGTH}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </Field>
        <Field label={t('accounts.type')}>
          <StyledSelect value={type} onChange={(event) => setType(event.target.value)}>
            {ACCOUNT_TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`accounts.accountType_${value}`)}
              </option>
            ))}
          </StyledSelect>
        </Field>
        <Field label={t('accounts.currency')}>
          <input
            className={financeUi.input}
            placeholder='USD'
            value={currency}
            maxLength={3}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
            required
          />
        </Field>
        <Field label={t('accounts.openingBalance')}>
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
        </Field>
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
        {activeAccounts.map(renderAccount)}
        {archivedAccounts.length > 0 ? (
          <details className='space-y-3'>
            <summary className='flex min-h-11 cursor-pointer items-center font-medium text-content-muted'>
              {t('accounts.archived')} ({archivedAccounts.length})
            </summary>
            <p className='text-sm text-content-muted'>{t('accounts.archivedHelp')}</p>
            {archivedAccounts.map(renderAccount)}
          </details>
        ) : null}
      </div>

      {editing ? (
        <Dialog
          title={t('accounts.editTitle')}
          closeLabel={t('common.close')}
          onClose={() => setEditing(null)}
          isBusy={isUpdating}
        >
          <form className='grid gap-3 sm:grid-cols-2' onSubmit={onSaveEdit}>
            <Field label={t('accounts.name')} className='sm:col-span-2'>
              <input
                className={financeUi.input}
                value={editing.name}
                maxLength={MAX_NAME_LENGTH}
                onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                required
              />
            </Field>
            <Field label={t('accounts.type')}>
              <StyledSelect
                value={editing.type}
                onChange={(event) => setEditing({ ...editing, type: event.target.value })}
              >
                {ACCOUNT_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {t(`accounts.accountType_${value}`)}
                  </option>
                ))}
              </StyledSelect>
            </Field>
            <Field label={t('accounts.openingBalance')}>
              <input
                type='number'
                step='0.01'
                className={financeUi.input}
                value={editBalance}
                onChange={(event) => setEditBalance(event.target.value)}
                required
              />
            </Field>
            <Field label={t('accounts.currency')} help={t('accounts.currencyLocked')} className='sm:col-span-2'>
              <input className={financeUi.input} value={editing.currency} disabled />
            </Field>
            {editError ? (
              <p role='alert' className={`${financeUi.errorBanner} sm:col-span-2`}>
                {editError}
              </p>
            ) : null}
            <div className='flex flex-wrap justify-end gap-2 sm:col-span-2'>
              <Button onClick={() => setEditing(null)} disabled={isUpdating}>
                {t('common.cancel')}
              </Button>
              <Button type='submit' variant='primary' disabled={isUpdating}>
                {isUpdating ? t('common.saving') : t('common.save')}
              </Button>
            </div>
          </form>
        </Dialog>
      ) : null}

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
        error={deleteError}
        alternative={
          deleteTarget?.is_active
            ? {
                label: t('accounts.archive'),
                onClick: () => {
                  setDeleteError(null);
                  setDeleteTarget(null);
                  void onToggleArchived(deleteTarget);
                },
              }
            : undefined
        }
        onCancel={() => {
          setDeleteError(null);
          setDeleteTarget(null);
        }}
        onConfirm={onDeleteConfirm}
      />
    </div>
  );
}
