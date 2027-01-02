'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

import { CategoryBadge } from '@/components/finance/category-badge';
import { DeleteConfirmDialog } from '@/components/finance/delete-confirm-dialog';
import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { StyledSelect } from '@/components/finance/styled-select';
import {
  type EditableTransaction,
  type TransactionAccount,
  type TransactionCategory,
  TransactionForm,
} from '@/components/finance/transaction-form';
import { TransactionTransferPanel } from '@/components/finance/transaction-transfer-panel';
import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast-provider';
import { apiJson, apiRequest } from '@/lib/api-client';
import { formatDateOnly } from '@/lib/finance/dates';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import { canLoadMoreTransactions } from '@/lib/finance/transaction-pagination';
import { resolveTransactionDateWindow } from '@/lib/finance/transaction-period';
import { localizeCategories } from '@/lib/i18n/category-names';
import { useI18n } from '@/lib/i18n/client';
import { useDeviceState } from '@/lib/use-device-state';
import { useLoadEffect } from '@/lib/use-load-effect';
import { usePendingAction } from '@/lib/use-pending-action';

type TransactionsPagePayload = {
  data?: EditableTransaction[];
  page?: {
    nextCursor?: string | null;
    hasMore?: boolean;
  };
  message?: string;
};

const ADD_PANEL_STORAGE_KEY = 'monity.transactions.addPanelOpen';
const FILTERS_PANEL_STORAGE_KEY = 'monity.transactions.filtersPanelOpen';
const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 450;

function appendWithoutDuplicates(existing: EditableTransaction[], incoming: EditableTransaction[]) {
  const seen = new Set(existing.map((tx) => tx.id));
  const merged = [...existing];

  for (const tx of incoming) {
    if (seen.has(tx.id)) continue;
    seen.add(tx.id);
    merged.push(tx);
  }

  return merged;
}

const readAddPanel = () => window.localStorage.getItem(ADD_PANEL_STORAGE_KEY) === '1';
const readFiltersPanel = () => window.localStorage.getItem(FILTERS_PANEL_STORAGE_KEY) === '1';

export function TransactionsManager() {
  const { t, locale, errorText, withLocale } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { addToast } = useToast();
  const [accounts, setAccounts] = useState<TransactionAccount[]>([]);
  const [categories, setCategories] = useState<TransactionCategory[]>([]);
  const [transactions, setTransactions] = useState<EditableTransaction[]>([]);
  const [hasLoadedLookups, setHasLoadedLookups] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [editingTx, setEditingTx] = useState<EditableTransaction | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { isPending: isDeleting, run: runDelete } = usePendingAction();
  const [deleteTarget, setDeleteTarget] = useState<EditableTransaction | null>(null);
  const [isAddPanelOpen, setIsAddPanelOpen, hasLoadedPanelPreferences] = useDeviceState(false, readAddPanel);
  const [isFiltersPanelOpen, setIsFiltersPanelOpen] = useDeviceState(false, readFiltersPanel);
  const [isCsvPanelOpen, setIsCsvPanelOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense' | 'transfer' | 'adjustment'>('all');
  const [filterCategoryId, setFilterCategoryId] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [filterAccountId, setFilterAccountId] = useState('all');
  const [typedFilters, setTypedFilters] = useState({ search: '', minAmount: '', maxAmount: '' });
  const addFormRef = useRef<HTMLFormElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const transactionsRequestIdRef = useRef(0);
  const isResetPendingRef = useRef(false);

  const hasActiveAccounts = accounts.some((account) => account.is_active);
  const accountMap = useMemo(() => new Map(accounts.map((item) => [item.id, item])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((item) => [item.id, item])), [categories]);
  const filterCategories = useMemo(() => {
    if (filterType === 'all') return categories;
    if (filterType === 'transfer' || filterType === 'adjustment') return [];
    return categories.filter((category) => category.type === filterType);
  }, [categories, filterType]);
  const dateWindow = useMemo(() => resolveTransactionDateWindow({ fromDate, toDate }), [fromDate, toDate]);

  const reportError = useCallback(
    (reason: unknown, title: string, fallback: string) => {
      const message = errorText(reason, fallback);
      setError(message);
      addToast({ title, description: message, variant: 'error' });
    },
    [addToast, errorText],
  );

  const loadLookups = useCallback(async () => {
    try {
      const [accountsPayload, categoriesPayload] = await Promise.all([
        apiJson<{ data?: TransactionAccount[] }>('/api/accounts'),
        apiJson<{ data?: TransactionCategory[] }>('/api/categories'),
      ]);
      setAccounts(accountsPayload.data ?? []);
      setCategories(localizeCategories(categoriesPayload.data ?? [], t));
      setHasLoadedLookups(true);
    } catch (reason) {
      reportError(reason, t('transactions.loadErrorTitle'), t('transactions.loadFailed'));
    }
  }, [reportError, t]);

  const filterParams = useMemo(() => {
    const params = new URLSearchParams();
    if (filterType !== 'all') params.set('type', filterType);
    if (filterAccountId !== 'all') params.set('accountId', filterAccountId);
    if (filterCategoryId !== 'all') params.set('categoryId', filterCategoryId);
    if (dateWindow.fromDate) params.set('fromDate', dateWindow.fromDate);
    if (dateWindow.toDate) params.set('toDate', dateWindow.toDate);
    if (typedFilters.minAmount) params.set('minAmount', typedFilters.minAmount);
    if (typedFilters.maxAmount) params.set('maxAmount', typedFilters.maxAmount);
    if (typedFilters.search) params.set('search', typedFilters.search);
    return params.toString();
  }, [dateWindow.fromDate, dateWindow.toDate, filterAccountId, filterCategoryId, filterType, typedFilters]);
  const hasActiveFilters = filterParams !== '';

  const fetchTransactions = useCallback(
    async ({ cursor, reset }: { cursor?: string | null; reset: boolean }) => {
      const requestId = ++transactionsRequestIdRef.current;
      if (reset) {
        isResetPendingRef.current = true;
        setIsLoading(true);
        setIsLoadingMore(false);
        setTransactions([]);
        setNextCursor(null);
        setHasMore(false);
      } else {
        setIsLoadingMore(true);
      }

      setError(null);

      try {
        const params = new URLSearchParams(filterParams);
        params.set('pageSize', String(PAGE_SIZE));
        if (cursor) params.set('cursor', cursor);

        const payload = await apiJson<TransactionsPagePayload>(`/api/transactions?${params.toString()}`);
        if (requestId !== transactionsRequestIdRef.current) return;

        const nextBatch = payload.data ?? [];
        const nextPageCursor = payload.page?.nextCursor ?? null;
        const nextHasMore = Boolean(payload.page?.hasMore);

        setTransactions((prev) => (reset ? nextBatch : appendWithoutDuplicates(prev, nextBatch)));
        setNextCursor(nextPageCursor);
        setHasMore(nextHasMore);
      } catch (reason) {
        if (requestId !== transactionsRequestIdRef.current) return;
        reportError(reason, t('transactions.loadErrorTitle'), t('transactions.loadFailed'));
      } finally {
        if (requestId === transactionsRequestIdRef.current) {
          if (reset) isResetPendingRef.current = false;
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [filterParams, reportError, t],
  );

  const loadFirstPage = useCallback(() => fetchTransactions({ reset: true }), [fetchTransactions]);

  useLoadEffect(loadLookups);
  useLoadEffect(loadFirstPage);

  const loadMoreTransactions = useCallback(() => {
    if (
      !canLoadMoreTransactions({
        hasMore,
        nextCursor,
        isLoading,
        isLoadingMore,
        isResetPending: isResetPendingRef.current,
      })
    ) {
      return;
    }
    void fetchTransactions({ cursor: nextCursor, reset: false });
  }, [fetchTransactions, hasMore, isLoading, isLoadingMore, nextCursor]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        loadMoreTransactions();
      },
      { rootMargin: '220px 0px' },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMoreTransactions]);

  useEffect(() => {
    if (!hasLoadedPanelPreferences) return;
    window.localStorage.setItem(ADD_PANEL_STORAGE_KEY, isAddPanelOpen ? '1' : '0');
    window.localStorage.setItem(FILTERS_PANEL_STORAGE_KEY, isFiltersPanelOpen ? '1' : '0');
  }, [hasLoadedPanelPreferences, isAddPanelOpen, isFiltersPanelOpen]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const next = { search: searchQuery.trim(), minAmount: minAmount.trim(), maxAmount: maxAmount.trim() };
      setTypedFilters((current) =>
        current.search === next.search && current.minAmount === next.minAmount && current.maxAmount === next.maxAmount
          ? current
          : next,
      );
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timeoutId);
  }, [maxAmount, minAmount, searchQuery]);

  async function onDeleteConfirm() {
    if (!deleteTarget) return;
    const target = deleteTarget;

    await runDelete(async () => {
      setDeleteError(null);
      try {
        await apiRequest(`/api/transactions/${target.id}`, { method: 'DELETE' });
      } catch (reason) {
        setDeleteError(errorText(reason, t('transactions.deleteFailed')));
        return;
      }

      setError(null);
      setDeleteTarget(null);
      addToast({ title: t('transactions.deleteSuccessTitle'), description: t('transactions.deleteSuccessText') });
      await fetchTransactions({ reset: true });
    });
  }

  function openAddPanel() {
    setIsAddPanelOpen(true);
    // Wait for the form to be on the page before moving to it.
    requestAnimationFrame(() => {
      addFormRef.current?.scrollIntoView({ block: 'center' });
      addFormRef.current?.querySelector<HTMLElement>('input[type=number]')?.focus({ preventScroll: true });
    });
  }

  function clearFilters() {
    setSearchQuery('');
    setFilterType('all');
    setFilterAccountId('all');
    setFilterCategoryId('all');
    setFromDate('');
    setToDate('');
    setMinAmount('');
    setMaxAmount('');
  }

  return (
    <div className='space-y-6 pb-16 sm:pb-0'>
      <section className={financeUi.formCard}>
        <div className='flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
          <div className='min-w-0'>
            <h2 className={financeUi.sectionTitle}>{t('transactions.actionsTitle')}</h2>
            <p className='mt-1 text-sm text-content-subtle'>{t('transactions.actionsSubtitle')}</p>
          </div>
          <div className='flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end'>
            <Button
              variant='primary'
              fullWidthOnMobile
              // The fixed button at the bottom opens the form on a phone.
              className={isAddPanelOpen ? '' : 'max-sm:hidden'}
              aria-expanded={isAddPanelOpen}
              onClick={() => (isAddPanelOpen ? setIsAddPanelOpen(false) : openAddPanel())}
            >
              {isAddPanelOpen ? t('transactions.hideAddPanel') : t('transactions.showAddPanel')}
            </Button>
            <Button
              className='flex-1 sm:flex-none'
              aria-expanded={isFiltersPanelOpen}
              onClick={() => setIsFiltersPanelOpen((value) => !value)}
            >
              {t('transactions.filtersTitle')}
            </Button>
            <Button
              className='flex-1 sm:flex-none'
              aria-expanded={isCsvPanelOpen}
              onClick={() => setIsCsvPanelOpen((value) => !value)}
            >
              {t('transactions.importExport')}
            </Button>
          </div>
        </div>

        {isCsvPanelOpen ? (
          <TransactionTransferPanel
            filterParams={filterParams}
            accounts={accountMap}
            categories={categoryMap}
            onImported={() => fetchTransactions({ reset: true })}
          />
        ) : null}

        {isAddPanelOpen && hasLoadedLookups && !hasActiveAccounts ? (
          <div className={`${financeUi.emptyState} mt-3`}>
            <p>{t('transactions.accountRequired')}</p>
            <Link href={withLocale('/accounts')} className={`${financeUi.primaryButton} mt-3`}>
              {t('firstSteps.action')}
            </Link>
          </div>
        ) : null}
        {isAddPanelOpen && hasActiveAccounts ? (
          <TransactionForm
            formRef={addFormRef}
            className='mt-4 border-t border-line pt-4'
            accounts={accounts}
            categories={categories}
            onSaved={() => fetchTransactions({ reset: true })}
          />
        ) : null}
        {isFiltersPanelOpen ? (
          <div className='mt-5 border-t border-line pt-5'>
            <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
              <h3 className={financeUi.sectionTitle}>{t('transactions.filtersTitle')}</h3>
              <Button type='button' variant='secondary' onClick={clearFilters}>
                {t('transactions.clearFilters')}
              </Button>
            </div>
            <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
              <Field className='xl:col-span-2' label={t('transactions.search')}>
                <input
                  className={financeUi.input}
                  placeholder={t('transactions.searchPlaceholder')}
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                />
              </Field>

              <Field label={t('transactions.account')}>
                <StyledSelect value={filterAccountId} onChange={(event) => setFilterAccountId(event.target.value)}>
                  <option value='all'>{t('transactions.allAccounts')}</option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </StyledSelect>
              </Field>

              <Field label={t('transactions.type')}>
                <StyledSelect
                  value={filterType}
                  onChange={(event) => {
                    const nextType = event.target.value as 'all' | 'income' | 'expense' | 'transfer' | 'adjustment';
                    setFilterType(nextType);
                    setFilterCategoryId('all');
                  }}
                >
                  <option value='all'>{t('transactions.allTypes')}</option>
                  <option value='expense'>{t('dashboard.expense')}</option>
                  <option value='income'>{t('dashboard.income')}</option>
                  <option value='transfer'>{t('transactions.transfer')}</option>
                  <option value='adjustment'>{t('transactions.adjustment')}</option>
                </StyledSelect>
              </Field>

              <Field label={t('transactions.category')}>
                <StyledSelect value={filterCategoryId} onChange={(event) => setFilterCategoryId(event.target.value)}>
                  <option value='all'>{t('transactions.allCategories')}</option>
                  {filterCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </StyledSelect>
              </Field>

              <Field label={t('transactions.fromDate')}>
                <input
                  type='date'
                  className={financeUi.input}
                  value={fromDate}
                  onChange={(event) => setFromDate(event.target.value)}
                />
              </Field>

              <Field label={t('transactions.toDate')}>
                <input
                  type='date'
                  className={financeUi.input}
                  value={toDate}
                  onChange={(event) => setToDate(event.target.value)}
                />
              </Field>

              {dateWindow.isCustom ? (
                <div className='rounded-xl border border-cyan-200 bg-cyan-50 p-3 dark:border-cyan-900/60 dark:bg-cyan-950/20 sm:col-span-2'>
                  <p className='text-sm font-medium text-cyan-900 dark:text-cyan-100'>
                    {t('transactions.customRangeActive')}
                  </p>
                  <button
                    type='button'
                    className='mt-2 text-sm font-semibold text-cyan-700 underline underline-offset-2 dark:text-cyan-300'
                    onClick={() => {
                      setFromDate('');
                      setToDate('');
                    }}
                  >
                    {t('transactions.returnToSelectedMonth')}
                  </button>
                </div>
              ) : null}

              <Field label={t('transactions.minAmount')}>
                <input
                  type='number'
                  step='0.01'
                  className={financeUi.input}
                  value={minAmount}
                  onChange={(event) => setMinAmount(event.target.value)}
                />
              </Field>

              <Field label={t('transactions.maxAmount')}>
                <input
                  type='number'
                  step='0.01'
                  className={financeUi.input}
                  value={maxAmount}
                  onChange={(event) => setMaxAmount(event.target.value)}
                />
              </Field>
            </div>
          </div>
        ) : null}
      </section>

      {error ? <p className={financeUi.errorBanner}>{error}</p> : null}

      {isLoading ? (
        <div className={financeUi.loadingWrap}>
          <span className={financeUi.spinner} />
          <span>{t('transactions.loading')}</span>
        </div>
      ) : null}

      <div className='space-y-3'>
        {!isLoading && !error && transactions.length === 0 ? (
          <div className={financeUi.emptyState}>
            <p>{t(hasActiveFilters ? 'transactions.emptyFiltered' : 'transactions.empty')}</p>
            {hasActiveFilters ? (
              <Button className='mt-3' onClick={clearFilters}>
                {t('transactions.clearFilters')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {transactions.map((tx) => (
          <article
            key={tx.id}
            className={`${financeUi.listCard} grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center`}
          >
            <div className='min-w-0'>
              <p className='font-semibold text-content'>{tx.description || t('transactions.noDescription')}</p>
              <div className='mt-1 flex flex-wrap items-center gap-2'>
                <p className='text-sm text-content-muted'>
                  {formatDateOnly(tx.transaction_date, locale)} ·{' '}
                  {accountMap.get(tx.account_id)?.name ?? t('transactions.unknownAccount')}
                </p>
                {tx.type === 'adjustment' ? (
                  <span className='rounded-full border border-line bg-surface-muted px-2 py-0.5 text-xs font-medium text-content-muted'>
                    {t(tx.investment_id ? 'transactions.investment' : 'transactions.adjustment')}
                  </span>
                ) : tx.type === 'transfer' ? (
                  <span className='rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800 dark:bg-sky-900/40 dark:text-sky-200'>
                    {t('transactions.transfer')} →{' '}
                    {accountMap.get(tx.transfer_account_id ?? '')?.name ?? t('transactions.unknownAccount')}
                  </span>
                ) : (
                  <CategoryBadge
                    category={categoryMap.get(tx.category_id ?? '')}
                    fallbackLabel={t('transactions.unknownCategory')}
                  />
                )}
              </div>
            </div>
            <div className='grid w-full grid-cols-2 items-center gap-2 sm:w-auto sm:grid-cols-[auto_auto_auto]'>
              <p
                className={`col-span-2 text-lg font-semibold sm:col-span-1 sm:mr-2 sm:text-sm ${tx.type === 'income' || (tx.type === 'adjustment' && tx.amount > 0) ? 'text-positive' : tx.type === 'transfer' ? 'text-transfer' : 'text-negative'}`}
              >
                {displayFinancialValue(
                  tx.type === 'transfer'
                    ? `${formatMoney(tx.amount, { locale, currency: accountMap.get(tx.account_id)?.currency })} → ${formatMoney(tx.transfer_amount ?? tx.amount, { locale, currency: accountMap.get(tx.transfer_account_id ?? '')?.currency })}`
                    : `${tx.type === 'income' || (tx.type === 'adjustment' && tx.amount > 0) ? '+' : tx.type === 'adjustment' ? '' : '-'}${formatMoney(tx.amount, { locale, currency: accountMap.get(tx.account_id)?.currency })}`,
                  shouldMask,
                )}
              </p>
              {tx.investment_id ? (
                <Link
                  href={withLocale('/investments')}
                  className={`${financeUi.secondaryButton} col-span-2 w-full sm:w-auto`}
                >
                  {t('transactions.viewInvestment')}
                </Link>
              ) : (
                <>
                  <Button type='button' variant='secondary' fullWidthOnMobile onClick={() => setEditingTx(tx)}>
                    {t('common.edit')}
                  </Button>
                  <Button
                    type='button'
                    variant='danger'
                    fullWidthOnMobile
                    onClick={() => setDeleteTarget(tx)}
                    disabled={isDeleting}
                  >
                    {t('common.delete')}
                  </Button>
                </>
              )}
            </div>
          </article>
        ))}

        {transactions.length > 0 ? <div ref={loadMoreRef} className='h-1 w-full' aria-hidden='true' /> : null}

        {isLoadingMore ? (
          <div className={financeUi.loadingWrap}>
            <span className={financeUi.spinner} />
            <span>{t('transactions.loadingMore')}</span>
          </div>
        ) : null}

        {!isLoading && !hasMore && transactions.length > 0 ? (
          <div className='text-center text-sm text-content-subtle'>{t('transactions.endOfList')}</div>
        ) : null}
      </div>

      {!isAddPanelOpen ? (
        <div className='fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface-raised p-3 sm:hidden'>
          <Button variant='primary' className='w-full' onClick={openAddPanel}>
            {t('transactions.showAddPanel')}
          </Button>
        </div>
      ) : null}

      {editingTx ? (
        <Dialog
          title={t('transactions.editModalTitle')}
          description={t('transactions.editModalSubtitle')}
          closeLabel={t('common.close')}
          onClose={() => setEditingTx(null)}
        >
          <TransactionForm
            key={editingTx.id}
            transaction={editingTx}
            accounts={accounts}
            categories={categories}
            onCancel={() => setEditingTx(null)}
            onSaved={() => {
              setEditingTx(null);
              void fetchTransactions({ reset: true });
            }}
          />
        </Dialog>
      ) : null}

      <DeleteConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={t('transactions.deleteConfirmTitle')}
        description={t('transactions.deleteConfirmDescription')}
        impact={t('transactions.deleteConfirmImpact')}
        resourceLabel={t('transactions.deleteConfirmResourceLabel')}
        resourceName={deleteTarget?.description || t('transactions.noDescription')}
        confirmLabel={isDeleting ? t('transactions.deleteInProgress') : t('transactions.deleteConfirmAction')}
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
