'use client';

import { useCallback, useMemo, useState } from 'react';

import { DeleteConfirmDialog } from '@/components/finance/delete-confirm-dialog';
import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { PeriodNavigator } from '@/components/finance/period-navigator';
import { StyledSelect } from '@/components/finance/styled-select';
import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast-provider';
import { apiJson, apiRequest } from '@/lib/api-client';
import { formatMonthLabel, localFinancePeriod } from '@/lib/finance/dates';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import type { FinancePeriod } from '@/lib/finance/period';
import { localizeCategories } from '@/lib/i18n/category-names';
import { useI18n } from '@/lib/i18n/client';
import { useDeviceState } from '@/lib/use-device-state';
import { useLoadEffect } from '@/lib/use-load-effect';
import { usePendingAction } from '@/lib/use-pending-action';

type Budget = {
  id: string;
  category_id: string;
  period_month: string;
  limit_amount: number;
  spent: number;
  currency: string;
};

type Account = { id: string; currency: string; is_active: boolean };

type Category = {
  id: string;
  name: string;
  type: 'income' | 'expense';
  is_system: boolean;
};

export function BudgetsManager() {
  const { t, locale, errorText } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { addToast } = useToast();
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  // The server does not know the month of the person's device.
  const [period, setPeriod] = useDeviceState<FinancePeriod | null>(null, localFinancePeriod);
  const periodMonth = period ? `${period.year}-${String(period.month).padStart(2, '0')}-01` : null;
  const [categoryId, setCategoryId] = useState('');
  const [limitAmount, setLimitAmount] = useState('0');
  const [currency, setCurrency] = useState('USD');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<Budget | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { isPending: isDeleting, run: runDelete } = usePendingAction();
  const { isPending: isSaving, run: runSave } = usePendingAction();
  const [editing, setEditing] = useState<Budget | null>(null);
  const [editLimit, setEditLimit] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const { isPending: isUpdating, run: runUpdate } = usePendingAction();

  const expenseCategories = useMemo(() => categories.filter((item) => item.type === 'expense'), [categories]);

  const reportError = useCallback(
    (reason: unknown, title: string, fallback: string) => {
      const message = errorText(reason, fallback);
      setError(message);
      addToast({ title, description: message, variant: 'error' });
    },
    [addToast, errorText],
  );

  const load = useCallback(async () => {
    if (!periodMonth) return;
    setIsLoading(true);
    try {
      const [categoriesPayload, budgetsPayload, accountsPayload] = await Promise.all([
        apiJson<{ data?: Category[] }>('/api/categories'),
        apiJson<{ data?: Budget[] }>(`/api/budgets?periodMonth=${periodMonth}`),
        apiJson<{ data?: Account[] }>('/api/accounts'),
      ]);

      const accountData = (accountsPayload.data ?? []).filter((item) => item.is_active);
      setCategories(localizeCategories(categoriesPayload.data ?? [], t));
      setBudgets(budgetsPayload.data ?? []);
      setAccounts(accountData);
      setCurrency((current) =>
        accountData.length > 0 && !accountData.some((account) => account.currency === current)
          ? accountData[0].currency
          : current,
      );
      setError(null);
    } catch (reason) {
      reportError(reason, t('budgets.loadErrorTitle'), t('budgets.loadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [periodMonth, reportError, t]);

  useLoadEffect(load);

  async function onSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const selectedCategoryId = categoryId || expenseCategories[0]?.id;
    if (!selectedCategoryId) {
      const message = t('budgets.createCategoryFirst');
      setError(message);
      addToast({ title: t('budgets.categoryRequiredTitle'), description: message, variant: 'error' });
      return;
    }

    await runSave(async () => {
      try {
        await apiRequest('/api/budgets', {
          method: 'POST',
          body: { categoryId: selectedCategoryId, periodMonth, limitAmount: Number(limitAmount), currency },
        });
      } catch (reason) {
        reportError(reason, t('budgets.saveErrorTitle'), t('budgets.saveFailed'));
        return;
      }

      addToast({ title: t('budgets.saveSuccessTitle'), description: t('budgets.saveSuccessText') });
      await load();
    });
  }

  async function onSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const target = editing;

    await runUpdate(async () => {
      setEditError(null);
      try {
        await apiRequest(`/api/budgets/${target.id}`, {
          method: 'PATCH',
          body: {
            categoryId: target.category_id,
            periodMonth: target.period_month,
            limitAmount: Number(editLimit),
            currency: target.currency,
          },
        });
      } catch (reason) {
        setEditError(errorText(reason, t('budgets.saveFailed')));
        return;
      }

      setEditing(null);
      addToast({ title: t('budgets.saveSuccessTitle'), description: t('budgets.saveSuccessText') });
      await load();
    });
  }

  async function onDeleteConfirm() {
    if (!deleteTarget) return;
    const target = deleteTarget;

    await runDelete(async () => {
      setDeleteError(null);
      try {
        await apiRequest(`/api/budgets/${target.id}`, { method: 'DELETE' });
      } catch (reason) {
        setDeleteError(errorText(reason, t('budgets.deleteFailed')));
        return;
      }

      setError(null);
      setDeleteTarget(null);
      addToast({ title: t('budgets.deleteSuccessTitle'), description: t('budgets.deleteSuccessText') });
      await load();
    });
  }

  function categoryName(budget: Budget) {
    return categories.find((item) => item.id === budget.category_id)?.name ?? t('budgets.unknownCategory');
  }

  function formatMonth(dateOnly: string) {
    return `${formatMonthLabel(Number(dateOnly.slice(5, 7)), locale, 'long')} ${dateOnly.slice(0, 4)}`;
  }

  return (
    <div className='space-y-6'>
      {period ? (
        <div>
          <p className='mb-2 text-sm font-medium text-content-muted'>{t('budgets.month')}</p>
          <PeriodNavigator
            value={period}
            availableYears={[period.year - 1, period.year + 1]}
            locale={locale}
            onChange={setPeriod}
          />
        </div>
      ) : null}

      <form className={`${financeUi.formCard} grid gap-3 sm:grid-cols-2 xl:grid-cols-4`} onSubmit={onSave}>
        <Field label={t('budgets.category')}>
          <StyledSelect
            value={categoryId || expenseCategories[0]?.id || ''}
            onChange={(event) => setCategoryId(event.target.value)}
            required
          >
            {expenseCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </StyledSelect>
        </Field>
        <Field label={t('budgets.limitAmount')}>
          <input
            type='number'
            step='0.01'
            min='0.01'
            className={financeUi.input}
            value={limitAmount}
            onChange={(event) => setLimitAmount(event.target.value)}
            onFocus={() => {
              if (limitAmount === '0') setLimitAmount('');
            }}
            required
          />
        </Field>
        <Field label={t('budgets.currency')}>
          <StyledSelect value={currency} onChange={(event) => setCurrency(event.target.value)} required>
            {[...new Set(accounts.map((account) => account.currency))].sort().map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </StyledSelect>
        </Field>
        <div className='flex items-end'>
          <button type='submit' className={`${financeUi.primaryButton} w-full`} disabled={isSaving}>
            {isSaving ? t('common.saving') : t('budgets.save')}
          </button>
        </div>
      </form>

      {error ? <p className={financeUi.errorBanner}>{error}</p> : null}

      {isLoading ? (
        <div className={financeUi.loadingWrap}>
          <span className={financeUi.spinner} />
          <span>{t('budgets.loading')}</span>
        </div>
      ) : null}

      <div className='space-y-3'>
        {!isLoading && budgets.length === 0 ? <div className={financeUi.emptyState}>{t('budgets.empty')}</div> : null}
        {budgets.map((budget) => {
          const isExceeded = budget.spent > budget.limit_amount;
          const difference = Math.abs(budget.limit_amount - budget.spent);
          const money = (amount: number) =>
            displayFinancialValue(formatMoney(amount, { locale, currency: budget.currency }), shouldMask);

          return (
            <article key={budget.id} className={`${financeUi.listCard} space-y-3`}>
              <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
                <div className='min-w-0'>
                  <p className='font-semibold text-content'>{categoryName(budget)}</p>
                  <p className='mt-1 text-sm text-content-muted'>
                    {money(budget.spent)} / {money(budget.limit_amount)}
                  </p>
                </div>
                <div className='flex gap-2'>
                  <Button
                    className='flex-1 sm:flex-none'
                    onClick={() => {
                      setEditError(null);
                      setEditLimit(String(budget.limit_amount));
                      setEditing(budget);
                    }}
                  >
                    {t('common.edit')}
                  </Button>
                  <Button
                    variant='danger'
                    className='flex-1 sm:flex-none'
                    onClick={() => setDeleteTarget(budget)}
                    disabled={isDeleting}
                  >
                    {t('common.delete')}
                  </Button>
                </div>
              </div>
              <div className='h-2 overflow-hidden rounded-full bg-line'>
                <div
                  className={`h-full rounded-full ${isExceeded ? 'bg-(--chart-expense)' : 'bg-(--chart-balance)'}`}
                  style={{ width: `${Math.min((budget.spent / budget.limit_amount) * 100, 100)}%` }}
                />
              </div>
              <p className={`text-sm ${isExceeded ? 'font-medium text-negative' : 'text-content-muted'}`}>
                {t(isExceeded ? 'budgets.exceededBy' : 'budgets.remaining')} {money(difference)}
              </p>
            </article>
          );
        })}
      </div>

      {editing ? (
        <Dialog
          title={t('budgets.editTitle')}
          description={`${categoryName(editing)} · ${formatMonth(editing.period_month)}`}
          closeLabel={t('common.close')}
          onClose={() => setEditing(null)}
          isBusy={isUpdating}
        >
          <form className='space-y-3' onSubmit={onSaveEdit}>
            <Field label={`${t('budgets.limitAmount')} (${editing.currency})`}>
              <input
                type='number'
                step='0.01'
                min='0.01'
                className={financeUi.input}
                value={editLimit}
                onChange={(event) => setEditLimit(event.target.value)}
                required
              />
            </Field>
            {editError ? (
              <p role='alert' className={financeUi.errorBanner}>
                {editError}
              </p>
            ) : null}
            <div className='flex flex-wrap justify-end gap-2'>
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
        title={t('budgets.deleteConfirmTitle')}
        description={t('budgets.deleteConfirmDescription')}
        impact={t('budgets.deleteConfirmImpact')}
        resourceLabel={t('budgets.deleteConfirmResourceLabel')}
        resourceName={deleteTarget ? `${categoryName(deleteTarget)} · ${formatMonth(deleteTarget.period_month)}` : ''}
        confirmLabel={isDeleting ? t('budgets.deleteInProgress') : t('budgets.deleteConfirmAction')}
        cancelLabel={t('common.cancel')}
        closeLabel={t('common.close')}
        isSubmitting={isDeleting}
        error={deleteError}
        onCancel={() => {
          setDeleteError(null);
          setDeleteTarget(null);
        }}
        onConfirm={onDeleteConfirm}
      />
    </div>
  );
}
