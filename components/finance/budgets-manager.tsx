'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { DeleteConfirmDialog } from '@/components/finance/delete-confirm-dialog';
import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { StyledSelect } from '@/components/finance/styled-select';
import { financeUi } from '@/components/finance/ui';
import { useToast } from '@/components/ui/toast-provider';
import { apiJson, apiRequest } from '@/lib/api-client';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import { useI18n } from '@/lib/i18n/client';
import { usePendingAction } from '@/lib/use-pending-action';

type Budget = {
  id: string;
  category_id: string;
  period_month: string;
  limit_amount: number;
  currency: string;
};

type Account = { id: string; currency: string; is_active: boolean };

type Category = {
  id: string;
  name: string;
  type: 'income' | 'expense';
};

function currentMonthStart() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

export function BudgetsManager() {
  const { t, locale, errorText } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { addToast } = useToast();
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [periodMonth, setPeriodMonth] = useState(currentMonthStart());
  const [categoryId, setCategoryId] = useState('');
  const [limitAmount, setLimitAmount] = useState('0');
  const [currency, setCurrency] = useState('USD');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Budget | null>(null);
  const { isPending: isDeleting, run: runDelete } = usePendingAction();
  const { isPending: isSaving, run: runSave } = usePendingAction();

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
    setIsLoading(true);
    try {
      const [categoriesPayload, budgetsPayload, accountsPayload] = await Promise.all([
        apiJson<{ data?: Category[] }>('/api/categories'),
        apiJson<{ data?: Budget[] }>(`/api/budgets?periodMonth=${periodMonth}`),
        apiJson<{ data?: Account[] }>('/api/accounts'),
      ]);

      const accountData = (accountsPayload.data ?? []).filter((item) => item.is_active);
      setCategories(categoriesPayload.data ?? []);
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

  useEffect(() => {
    void load();
  }, [load]);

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

  async function onDeleteConfirm() {
    if (!deleteTarget) return;
    const target = deleteTarget;

    await runDelete(async () => {
      try {
        await apiRequest(`/api/budgets/${target.id}`, { method: 'DELETE' });
      } catch (reason) {
        reportError(reason, t('budgets.deleteErrorTitle'), t('budgets.deleteFailed'));
        return;
      }

      setError(null);
      setDeleteTarget(null);
      addToast({ title: t('budgets.deleteSuccessTitle'), description: t('budgets.deleteSuccessText') });
      await load();
    });
  }

  return (
    <div className='space-y-6'>
      <form className={`${financeUi.formCard} grid gap-3 sm:grid-cols-2 xl:grid-cols-4`} onSubmit={onSave}>
        <div>
          <label className={financeUi.label}>{t('budgets.month')}</label>
          <input
            type='date'
            className={financeUi.input}
            value={periodMonth}
            onChange={(event) => setPeriodMonth(event.target.value)}
          />
        </div>
        <div>
          <label className={financeUi.label}>{t('budgets.category')}</label>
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
        </div>
        <div>
          <label className={financeUi.label}>{t('budgets.limitAmount')}</label>
          <input
            type='number'
            step='0.01'
            className={financeUi.input}
            value={limitAmount}
            onChange={(event) => setLimitAmount(event.target.value)}
            onFocus={() => {
              if (limitAmount === '0') setLimitAmount('');
            }}
            required
          />
        </div>
        <div>
          <label className={financeUi.label}>{t('budgets.currency')}</label>
          <StyledSelect value={currency} onChange={(event) => setCurrency(event.target.value)} required>
            {[...new Set(accounts.map((account) => account.currency))].sort().map((code) => (
              <option key={code} value={code}>{code}</option>
            ))}
          </StyledSelect>
        </div>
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
          const category = categories.find((item) => item.id === budget.category_id);
          return (
            <article
              key={budget.id}
              className={`${financeUi.listCard} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}
            >
              <div className='min-w-0'>
                <p className='font-semibold text-slate-900'>{category?.name ?? t('budgets.unknownCategory')}</p>
                <p className='text-sm text-slate-600'>{budget.period_month}</p>
              </div>
              <div className='flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-start'>
                <p className='font-semibold text-amber-600'>
                  {displayFinancialValue(formatMoney(budget.limit_amount, { locale, currency: budget.currency }), shouldMask)}
                </p>
                <button
                  type='button'
                  className={`${financeUi.dangerButton} w-full sm:w-auto`}
                  onClick={() => setDeleteTarget(budget)}
                  disabled={isDeleting}
                >
                  {t('common.delete')}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <DeleteConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={t('budgets.deleteConfirmTitle')}
        description={t('budgets.deleteConfirmDescription')}
        impact={t('budgets.deleteConfirmImpact')}
        resourceLabel={t('budgets.deleteConfirmResourceLabel')}
        resourceName={deleteTarget ? `${deleteTarget.period_month}` : ''}
        confirmLabel={isDeleting ? t('budgets.deleteInProgress') : t('budgets.deleteConfirmAction')}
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
