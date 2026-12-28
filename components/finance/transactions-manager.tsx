'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { ActionButton } from '@/components/finance/action-button';
import { DeleteConfirmDialog } from '@/components/finance/delete-confirm-dialog';
import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { StyledSelect } from '@/components/finance/styled-select';
import { financeUi } from '@/components/finance/ui';
import { useToast } from '@/components/ui/toast-provider';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import { canLoadMoreTransactions } from '@/lib/finance/transaction-pagination';
import { resolveTransactionDateWindow } from '@/lib/finance/transaction-period';
import { useTransactionExport } from '@/lib/finance/use-transaction-export';
import { transactionCsvTemplate } from '@/lib/finance/transaction-csv';
import { useI18n } from '@/lib/i18n/client';

type Account = { id: string; name: string; currency: string; is_active: boolean };
type Category = { id: string; name: string; type: 'income' | 'expense'; color: string | null };
type Tx = {
  id: string;
  account_id: string;
  category_id: string | null;
  transfer_account_id?: string | null;
  transfer_amount?: number | null;
  type: 'income' | 'expense' | 'transfer' | 'adjustment';
  amount: number;
  description: string | null;
  transaction_date: string;
};

type TransactionsPagePayload = {
  data?: Tx[];
  page?: {
    nextCursor?: string | null;
    hasMore?: boolean;
  };
  message?: string;
};

type CsvPreview = {
  action: 'preview' | 'commit';
  total: number;
  valid: number;
  invalid: number;
  duplicates: number;
  imported: number;
  rows: Array<{ line: number; values: Record<string, string>; errors: string[]; duplicate: boolean }>;
};

const ADD_PANEL_STORAGE_KEY = 'monity.transactions.addPanelOpen';
const FILTERS_PANEL_STORAGE_KEY = 'monity.transactions.filtersPanelOpen';
const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 450;

function appendWithoutDuplicates(existing: Tx[], incoming: Tx[]) {
  const seen = new Set(existing.map((tx) => tx.id));
  const merged = [...existing];

  for (const tx of incoming) {
    if (seen.has(tx.id)) continue;
    seen.add(tx.id);
    merged.push(tx);
  }

  return merged;
}

export function TransactionsManager() {
  const { t, locale } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { addToast } = useToast();
  const { exportTransactionsToPDF } = useTransactionExport();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Tx[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [type, setType] = useState<'income' | 'expense' | 'transfer' | 'adjustment'>('expense');
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [transferAccountId, setTransferAccountId] = useState('');
  const [transferAmount, setTransferAmount] = useState('0');
  const [amount, setAmount] = useState('0');
  const [description, setDescription] = useState('');
  const [transactionDate, setTransactionDate] = useState(new Date().toISOString().slice(0, 10));
  const [editingTx, setEditingTx] = useState<Tx | null>(null);
  const [editingCategoryId, setEditingCategoryId] = useState('');
  const [editingTransferAccountId, setEditingTransferAccountId] = useState('');
  const [editingTransferAmount, setEditingTransferAmount] = useState('0');
  const [editingAmount, setEditingAmount] = useState('0');
  const [editingDescription, setEditingDescription] = useState('');
  const [editingDate, setEditingDate] = useState(new Date().toISOString().slice(0, 10));
  const [isUpdating, setIsUpdating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isModalHostReady, setIsModalHostReady] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Tx | null>(null);
  const [isAddPanelOpen, setIsAddPanelOpen] = useState(false);
  const [isFiltersPanelOpen, setIsFiltersPanelOpen] = useState(false);
  const [isCsvPanelOpen, setIsCsvPanelOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvPreview, setCsvPreview] = useState<CsvPreview | null>(null);
  const [isCsvBusy, setIsCsvBusy] = useState(false);
  const [hasLoadedPanelPreferences, setHasLoadedPanelPreferences] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense' | 'transfer' | 'adjustment'>('all');
  const [filterCategoryId, setFilterCategoryId] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const transactionsRequestIdRef = useRef(0);
  const isResetPendingRef = useRef(false);

  const filteredCategories = type === 'transfer' || type === 'adjustment' ? [] : categories.filter((item) => item.type === type);
  const accountMap = useMemo(() => new Map(accounts.map((item) => [item.id, item])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((item) => [item.id, item])), [categories]);
  const filterCategories = useMemo(() => {
    if (filterType === 'all') return categories;
    if (filterType === 'transfer' || filterType === 'adjustment') return [];
    return categories.filter((category) => category.type === filterType);
  }, [categories, filterType]);
  const dateWindow = useMemo(
    () => resolveTransactionDateWindow({ fromDate, toDate }),
    [fromDate, toDate],
  );

  const loadLookups = useCallback(async () => {
    const [accountsRes, categoriesRes] = await Promise.all([fetch('/api/accounts'), fetch('/api/categories')]);
    const [accountsPayload, categoriesPayload] = await Promise.all([accountsRes.json(), categoriesRes.json()]);

    if (!accountsRes.ok || !categoriesRes.ok) {
      const message = accountsPayload.message ?? categoriesPayload.message ?? t('transactions.loadFailed');
      setError(message);
      addToast({ title: t('transactions.loadErrorTitle'), description: message, variant: 'error' });
      return;
    }

    const accountData = (accountsPayload.data ?? []).filter((item: Account) => item.is_active);
    const categoryData = categoriesPayload.data ?? [];

    setAccounts(accountData);
    setCategories(categoryData);
  }, [addToast, t]);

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
        const params = new URLSearchParams();
        params.set('pageSize', String(PAGE_SIZE));

        if (cursor) params.set('cursor', cursor);
        if (filterType !== 'all') params.set('type', filterType);
        if (filterCategoryId !== 'all') params.set('categoryId', filterCategoryId);
        if (dateWindow.fromDate) params.set('fromDate', dateWindow.fromDate);
        if (dateWindow.toDate) params.set('toDate', dateWindow.toDate);
        if (minAmount.trim()) params.set('minAmount', minAmount.trim());
        if (maxAmount.trim()) params.set('maxAmount', maxAmount.trim());

        const normalizedSearch = debouncedSearchQuery.trim();
        if (normalizedSearch) {
          params.set('search', normalizedSearch);
        }

        const response = await fetch(`/api/transactions?${params.toString()}`);
        const payload = (await response.json()) as TransactionsPagePayload;
        if (requestId !== transactionsRequestIdRef.current) return;

        if (!response.ok) {
          const message = payload.message ?? t('transactions.loadFailed');
          setError(message);
          addToast({ title: t('transactions.loadErrorTitle'), description: message, variant: 'error' });
          return;
        }

        const nextBatch = payload.data ?? [];
        const nextPageCursor = payload.page?.nextCursor ?? null;
        const nextHasMore = Boolean(payload.page?.hasMore);

        setTransactions((prev) => (reset ? nextBatch : appendWithoutDuplicates(prev, nextBatch)));
        setNextCursor(nextPageCursor);
        setHasMore(nextHasMore);
      } catch {
        if (requestId !== transactionsRequestIdRef.current) return;
        const message = t('transactions.loadFailed');
        setError(message);
        addToast({ title: t('transactions.loadErrorTitle'), description: message, variant: 'error' });
      } finally {
        if (requestId === transactionsRequestIdRef.current) {
          if (reset) isResetPendingRef.current = false;
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [addToast, dateWindow.fromDate, dateWindow.toDate, debouncedSearchQuery, filterCategoryId, filterType, maxAmount, minAmount, t],
  );

  useEffect(() => {
    void loadLookups();
  }, [loadLookups]);

  useEffect(() => {
    void fetchTransactions({ reset: true });
  }, [fetchTransactions]);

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
    setIsModalHostReady(true);
  }, []);

  useEffect(() => {
    const addPanelStored = window.localStorage.getItem(ADD_PANEL_STORAGE_KEY);
    const filtersPanelStored = window.localStorage.getItem(FILTERS_PANEL_STORAGE_KEY);

    if (addPanelStored === '1') setIsAddPanelOpen(true);
    if (filtersPanelStored === '1') setIsFiltersPanelOpen(true);

    setHasLoadedPanelPreferences(true);
  }, []);

  useEffect(() => {
    if (!hasLoadedPanelPreferences) return;
    window.localStorage.setItem(ADD_PANEL_STORAGE_KEY, isAddPanelOpen ? '1' : '0');
    window.localStorage.setItem(FILTERS_PANEL_STORAGE_KEY, isFiltersPanelOpen ? '1' : '0');
  }, [hasLoadedPanelPreferences, isAddPanelOpen, isFiltersPanelOpen]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timeoutId);
  }, [searchQuery]);

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const selectedAccountId = accountId || accounts[0]?.id;
    const selectedCategoryId = type === 'transfer' || type === 'adjustment' ? null : categoryId || filteredCategories[0]?.id;

    if (!selectedAccountId) {
      const message = t('transactions.accountRequired');
      setError(message);
      addToast({ title: t('transactions.accountRequiredTitle'), description: message, variant: 'error' });
      return;
    }

    if (type !== 'transfer' && type !== 'adjustment' && !selectedCategoryId) {
      const message = t('transactions.categoryRequired');
      setError(message);
      addToast({ title: t('transactions.categoryRequiredTitle'), description: message, variant: 'error' });
      return;
    }

    const response = await fetch('/api/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type,
        accountId: selectedAccountId,
        ...(selectedCategoryId ? { categoryId: selectedCategoryId } : {}),
        amount: Number(amount),
        ...(type === 'transfer' ? { transferAccountId, transferAmount: Number(transferAmount) } : {}),
        description,
        transactionDate,
      }),
    });

    const payload = await response.json();
    if (!response.ok) {
      const message = payload.message ?? t('transactions.createFailed');
      setError(message);
      addToast({ title: t('transactions.createErrorTitle'), description: message, variant: 'error' });
      return;
    }

    setTransferAccountId('');
    setTransferAmount('0');
    setCategoryId('');
    setDescription('');
    setAmount('0');
    addToast({ title: t('transactions.createSuccessTitle'), description: t('transactions.createSuccessText') });
    await fetchTransactions({ reset: true });
  }

  async function onDeleteConfirm() {
    if (!deleteTarget || isDeleting) return;

    setIsDeleting(true);
    try {
      const response = await fetch(`/api/transactions/${deleteTarget.id}`, { method: 'DELETE' });
      if (!response.ok) {
        const payload = await response.json();
        const message = payload.message ?? t('transactions.deleteFailed');
        setError(message);
        addToast({ title: t('transactions.deleteErrorTitle'), description: message, variant: 'error' });
        return;
      }

      setDeleteTarget(null);
      addToast({ title: t('transactions.deleteSuccessTitle'), description: t('transactions.deleteSuccessText') });
      await fetchTransactions({ reset: true });
    } finally {
      setIsDeleting(false);
    }
  }

  function startEdit(tx: Tx) {
    setEditingTx(tx);
    setEditingCategoryId(tx.category_id ?? '');
    setEditingTransferAccountId(tx.transfer_account_id ?? '');
    setEditingTransferAmount(String(tx.transfer_amount ?? tx.amount));
    setEditingAmount(String(tx.amount));
    setEditingDescription(tx.description ?? '');
    setEditingDate(tx.transaction_date);
  }

  function cancelEdit() {
    setEditingTx(null);
    setEditingCategoryId('');
    setEditingAmount('0');
    setEditingDescription('');
    setEditingDate(new Date().toISOString().slice(0, 10));
  }

  async function onUpdateTransaction(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingTx) return;

    const nextCategoryId = editingCategoryId || editingTx.category_id;
    const parsedAmount = Number(editingAmount);

    if (editingTx.type !== 'transfer' && editingTx.type !== 'adjustment' && !nextCategoryId) {
      const message = t('transactions.categoryRequired');
      setError(message);
      addToast({ title: t('transactions.categoryRequiredTitle'), description: message, variant: 'error' });
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount === 0 || (editingTx.type !== 'adjustment' && parsedAmount < 0)) {
      const message = t('transactions.invalidAmount');
      setError(message);
      addToast({ title: t('transactions.updateErrorTitle'), description: message, variant: 'error' });
      return;
    }

    setIsUpdating(true);
    try {
      const response = await fetch(`/api/transactions/${editingTx.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: editingTx.type,
          accountId: editingTx.account_id,
          ...(nextCategoryId ? { categoryId: nextCategoryId } : {}),
          amount: parsedAmount,
          ...(editingTx.type === 'transfer'
            ? { transferAccountId: editingTransferAccountId, transferAmount: Number(editingTransferAmount) }
            : {}),
          description: editingDescription,
          transactionDate: editingDate,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        const message = payload.message ?? t('transactions.updateFailed');
        setError(message);
        addToast({ title: t('transactions.updateErrorTitle'), description: message, variant: 'error' });
        return;
      }

      addToast({ title: t('transactions.updateSuccessTitle'), description: t('transactions.updateSuccessText') });
      cancelEdit();
      await fetchTransactions({ reset: true });
    } finally {
      setIsUpdating(false);
    }
  }

  function clearFilters() {
    setSearchQuery('');
    setFilterType('all');
    setFilterCategoryId('all');
    setFromDate('');
    setToDate('');
    setMinAmount('');
    setMaxAmount('');
  }

  async function handleExport() {
    if (transactions.length === 0) {
      addToast({
        title: t('transactions.exportEmptyTitle'),
        description: t('transactions.exportEmptyDescription'),
        variant: 'error',
      });
      return;
    }

    setIsExporting(true);
    try {
      await exportTransactionsToPDF({
        transactions,
        accounts: accountMap,
        categories: categoryMap,
        locale,
        formatMoney: (amount, currency) => formatMoney(amount, { locale, currency }),
        t,
      });
      addToast({
        title: t('transactions.exportSuccessTitle'),
        description: t('transactions.exportSuccessDescription'),
        variant: 'success',
      });
    } catch (err) {
      console.error('Export failed:', err);
      addToast({
        title: t('transactions.exportErrorTitle'),
        description: t('transactions.exportErrorDescription'),
        variant: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  }

  function downloadTextFile(content: string, filename: string, mimeType: string) {
    const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadTemplate() {
    downloadTextFile(transactionCsvTemplate(), 'monity-transactions-template.csv', 'text/csv;charset=utf-8');
  }

  function currentCsvFilters() {
    const params = new URLSearchParams();
    if (filterType !== 'all') params.set('type', filterType);
    if (filterCategoryId !== 'all') params.set('categoryId', filterCategoryId);
    if (dateWindow.fromDate) params.set('fromDate', dateWindow.fromDate);
    if (dateWindow.toDate) params.set('toDate', dateWindow.toDate);
    if (minAmount.trim()) params.set('minAmount', minAmount.trim());
    if (maxAmount.trim()) params.set('maxAmount', maxAmount.trim());
    if (debouncedSearchQuery.trim()) params.set('search', debouncedSearchQuery.trim());
    return params;
  }

  async function handleCsvExport() {
    setIsCsvBusy(true);
    try {
      const response = await fetch(`/api/transactions/export?${currentCsvFilters().toString()}`);
      if (!response.ok) {
        const payload = await response.json();
        throw new Error(payload.message ?? t('transactions.csvExportFailed'));
      }
      downloadTextFile(await response.text(), 'monity-transactions.csv', 'text/csv;charset=utf-8');
      addToast({ title: t('transactions.csvExportSuccessTitle'), description: t('transactions.csvExportSuccessText') });
    } catch (exportError) {
      addToast({ title: t('transactions.csvExportFailed'), description: exportError instanceof Error ? exportError.message : t('transactions.csvExportFailed'), variant: 'error' });
    } finally {
      setIsCsvBusy(false);
    }
  }

  async function previewCsv(file: File) {
    setIsCsvBusy(true);
    setCsvPreview(null);
    try {
      const text = await file.text();
      setCsvText(text);
      const response = await fetch('/api/transactions/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv: text, action: 'preview' }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message ?? t('transactions.csvImportFailed'));
      setCsvPreview(payload.data as CsvPreview);
    } catch (previewError) {
      addToast({ title: t('transactions.csvImportFailed'), description: previewError instanceof Error ? previewError.message : t('transactions.csvImportFailed'), variant: 'error' });
    } finally {
      setIsCsvBusy(false);
    }
  }

  async function commitCsvImport() {
    if (!csvText || !csvPreview || csvPreview.invalid > 0 || isCsvBusy) return;
    setIsCsvBusy(true);
    try {
      const response = await fetch('/api/transactions/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv: csvText, action: 'commit' }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message ?? t('transactions.csvImportFailed'));
      const result = payload.data as CsvPreview;
      setCsvPreview(result);
      setCsvText('');
      addToast({ title: t('transactions.csvImportSuccessTitle'), description: t('transactions.csvImportedCount').replace('{count}', String(result.imported)) });
      await fetchTransactions({ reset: true });
    } catch (commitError) {
      addToast({ title: t('transactions.csvImportFailed'), description: commitError instanceof Error ? commitError.message : t('transactions.csvImportFailed'), variant: 'error' });
    } finally {
      setIsCsvBusy(false);
    }
  }

  function downloadCsvErrorReport() {
    if (!csvPreview) return;
    const escape = (value: string) => {
      const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const lines = [
      ['row', 'error', 'date', 'type', 'account', 'category', 'amount', 'description', 'destination_account', 'destination_amount'].join(','),
      ...csvPreview.rows.filter((row) => row.errors.length).map((row) =>
        [String(row.line), row.errors.map((errorCode) => t(`transactions.csvError_${errorCode}`)).join('; '), ...Object.values(row.values)].map(escape).join(','),
      ),
    ];
    downloadTextFile(`\uFEFF${lines.join('\r\n')}`, 'monity-transactions-errors.csv', 'text/csv;charset=utf-8');
  }

  return (
    <div className='space-y-6'>
      <section className={financeUi.formCard}>
        <div className='flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
          <div className='min-w-0'>
            <h2 className={financeUi.sectionTitle}>{t('transactions.actionsTitle')}</h2>
            <p className='mt-1 text-sm text-slate-500 dark:text-slate-400'>{t('transactions.actionsSubtitle')}</p>
          </div>
          <div className='grid w-full grid-cols-1 gap-2 min-[480px]:grid-cols-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end'>
            <ActionButton className='w-full sm:w-auto' type='button' variant='secondary' onClick={() => setIsAddPanelOpen((value) => !value)}>
              {isAddPanelOpen ? t('transactions.hideAddPanel') : t('transactions.showAddPanel')}
            </ActionButton>
            <ActionButton className='w-full sm:w-auto' type='button' variant='secondary' onClick={() => setIsFiltersPanelOpen((value) => !value)}>
              {isFiltersPanelOpen ? t('transactions.hideFiltersPanel') : t('transactions.showFiltersPanel')}
            </ActionButton>
            <ActionButton
              type='button'
              variant='secondary'
              className='w-full min-[480px]:col-span-2 sm:w-auto'
              onClick={handleExport}
              disabled={isExporting || transactions.length === 0}
            >
              {isExporting ? t('transactions.exporting') : t('transactions.exportPDF')}
            </ActionButton>
            <ActionButton type='button' variant='secondary' className='w-full sm:w-auto' onClick={() => setIsCsvPanelOpen((value) => !value)}>
              {isCsvPanelOpen ? t('transactions.hideCsvTools') : t('transactions.csvTools')}
            </ActionButton>
            <ActionButton type='button' variant='secondary' className='w-full sm:w-auto' onClick={handleCsvExport} disabled={isCsvBusy}>
              {isCsvBusy ? t('transactions.exporting') : t('transactions.exportCSV')}
            </ActionButton>
          </div>
        </div>

        {isCsvPanelOpen ? (
          <div className={`${financeUi.formCard} mt-4 space-y-4`}>
            <p className='text-sm text-slate-600 dark:text-slate-300'>{t('transactions.csvTemplateHelp')}</p>
            <div className='flex flex-wrap gap-2'>
              <ActionButton type='button' variant='secondary' onClick={downloadTemplate}>{t('transactions.downloadTemplate')}</ActionButton>
              <label className={`${financeUi.secondaryButton} inline-flex cursor-pointer items-center`}>
                {isCsvBusy ? t('transactions.csvChecking') : t('transactions.chooseCsv')}
                <input type='file' accept='.csv,text/csv' className='sr-only' disabled={isCsvBusy}
                  onChange={(event) => { const file = event.target.files?.[0]; if (file) void previewCsv(file); event.currentTarget.value = ''; }} />
              </label>
            </div>
            {csvPreview ? (
              <div className='space-y-3' aria-live='polite'>
                <p className='text-sm text-slate-700 dark:text-slate-200'>
                  {t('transactions.csvPreviewSummary').replace('{total}', String(csvPreview.total)).replace('{valid}', String(csvPreview.valid)).replace('{invalid}', String(csvPreview.invalid)).replace('{duplicates}', String(csvPreview.duplicates))}
                </p>
                {csvPreview.rows.some((row) => row.errors.length) ? (
                  <ActionButton type='button' variant='secondary' onClick={downloadCsvErrorReport}>{t('transactions.downloadErrorReport')}</ActionButton>
                ) : null}
                <div className='max-h-80 overflow-auto rounded-xl border border-slate-200 dark:border-slate-700'>
                  <table className='min-w-full text-left text-sm'>
                    <thead className='sticky top-0 bg-slate-100 dark:bg-slate-800'><tr>
                      <th className='p-2'>{t('transactions.csvRow')}</th><th className='p-2'>{t('transactions.date')}</th>
                      <th className='p-2'>{t('transactions.type')}</th><th className='p-2'>{t('transactions.account')}</th>
                      <th className='p-2'>{t('transactions.amount')}</th><th className='p-2'>{t('transactions.csvStatus')}</th>
                    </tr></thead>
                    <tbody>{csvPreview.rows.slice(0, 100).map((row) => (
                      <tr key={row.line} className='border-t border-slate-200 dark:border-slate-700'>
                        <td className='p-2'>{row.line}</td><td className='p-2'>{row.values.date}</td>
                        <td className='p-2'>{row.values.type}</td><td className='p-2'>{row.values.account}</td>
                        <td className='p-2'>{displayFinancialValue(row.values.amount, shouldMask)}</td>
                        <td className='p-2'>{row.errors.length ? row.errors.map((code) => t(`transactions.csvError_${code}`)).join(', ') : row.duplicate ? t('transactions.csvDuplicate') : t('transactions.csvReady')}</td>
                      </tr>
                    ) )}</tbody>
                  </table>
                </div>
                {csvPreview.invalid === 0 && csvPreview.action === 'preview' ? (
                  <ActionButton type='button' variant='primary' onClick={commitCsvImport} disabled={isCsvBusy || csvPreview.valid === csvPreview.duplicates}>
                    {isCsvBusy ? t('transactions.csvImporting') : t('transactions.importCsv')}
                  </ActionButton>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {isAddPanelOpen ? (
          <form className='mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-6' onSubmit={onCreate}>
            <div>
              <label className={financeUi.label}>{t('transactions.type')}</label>
              <StyledSelect value={type} onChange={(event) => {
                setType(event.target.value as 'income' | 'expense' | 'transfer' | 'adjustment');
                setCategoryId('');
              }}>
                <option value='expense'>{t('dashboard.expense')}</option>
                <option value='income'>{t('dashboard.income')}</option>
                <option value='transfer'>{t('transactions.transfer')}</option>
                <option value='adjustment'>{t('transactions.adjustment')}</option>
              </StyledSelect>
            </div>
            <div>
              <label className={financeUi.label}>{t('transactions.account')}</label>
              <StyledSelect
                value={accountId || accounts[0]?.id || ''}
                onChange={(event) => {
                  const nextAccountId = event.target.value;
                  setAccountId(nextAccountId);
                  if (nextAccountId === transferAccountId) setTransferAccountId('');
                }}
                required
              >
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </StyledSelect>
            </div>
            {type === 'transfer' ? (
              <div>
                <label className={financeUi.label}>{t('transactions.destinationAccount')}</label>
                <StyledSelect value={transferAccountId} onChange={(event) => {
                  const nextAccountId = event.target.value;
                  setTransferAccountId(nextAccountId);
                  if (accountMap.get(accountId || accounts[0]?.id || '')?.currency === accountMap.get(nextAccountId)?.currency) {
                    setTransferAmount(amount);
                  }
                }} required>
                  <option value=''>{t('transactions.selectDestinationAccount')}</option>
                  {accounts.filter((account) => account.id !== (accountId || accounts[0]?.id)).map((account) => (
                    <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>
                  ))}
                </StyledSelect>
              </div>
            ) : type === 'adjustment' ? null : (
            <div>
              <label className={financeUi.label}>{t('transactions.category')}</label>
              <StyledSelect
                value={categoryId || filteredCategories[0]?.id || ''}
                onChange={(event) => setCategoryId(event.target.value)}
                required
              >
                {filteredCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </StyledSelect>
            </div>
            )}
            <div>
              <label className={financeUi.label}>{t('transactions.amount')}</label>
              <input
                type='number'
                step='0.01'
                className={financeUi.input}
                value={amount}
                onChange={(event) => {
                  const nextAmount = event.target.value;
                  setAmount(nextAmount);
                  if (type === 'transfer' && accountMap.get(accountId || accounts[0]?.id || '')?.currency === accountMap.get(transferAccountId)?.currency) {
                    setTransferAmount(nextAmount);
                  }
                }}
                onFocus={() => {
                  if (amount === '0') setAmount('');
                }}
                required
              />
            </div>
            {type === 'adjustment' && <p className='text-sm'>{t('transactions.adjustmentHint')}</p>}
            {type === 'transfer' ? (
              <div>
                <label className={financeUi.label}>{t('transactions.destinationAmount')}</label>
                <input type='number' step='0.01' className={financeUi.input} value={transferAmount}
                  onChange={(event) => setTransferAmount(event.target.value)} required />
              </div>
            ) : null}
            <div>
              <label className={financeUi.label}>{t('transactions.date')}</label>
              <input
                type='date'
                className={financeUi.input}
                value={transactionDate}
                onChange={(event) => setTransactionDate(event.target.value)}
                required
              />
            </div>
            <div className='flex items-end'>
              <button type='submit' className={`${financeUi.primaryButton} w-full`}>
                {t('transactions.add')}
              </button>
            </div>
            <div className='sm:col-span-2 xl:col-span-6'>
              <label className={financeUi.label}>{t('transactions.description')}</label>
              <input
                className={financeUi.input}
                placeholder={t('transactions.descriptionPlaceholder')}
                required={type === 'adjustment'}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
          </form>
        ) : null}
        {isFiltersPanelOpen ? (
          <div className='mt-5 border-t border-slate-200 pt-5 dark:border-slate-700'>
            <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
              <h3 className={financeUi.sectionTitle}>{t('transactions.filtersTitle')}</h3>
              <ActionButton type='button' variant='secondary' onClick={clearFilters}>
                {t('transactions.clearFilters')}
              </ActionButton>
            </div>
            <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
            <div className='xl:col-span-2'>
              <label className={financeUi.label}>{t('transactions.search')}</label>
              <input
                className={financeUi.input}
                placeholder={t('transactions.searchPlaceholder')}
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </div>

            <div>
              <label className={financeUi.label}>{t('transactions.type')}</label>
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
            </div>

            <div>
              <label className={financeUi.label}>{t('transactions.category')}</label>
              <StyledSelect value={filterCategoryId} onChange={(event) => setFilterCategoryId(event.target.value)}>
                <option value='all'>{t('transactions.allCategories')}</option>
                {filterCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </StyledSelect>
            </div>

            <div>
              <label className={financeUi.label}>{t('transactions.fromDate')}</label>
              <input
                type='date'
                className={financeUi.input}
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
              />
            </div>

            <div>
              <label className={financeUi.label}>{t('transactions.toDate')}</label>
              <input
                type='date'
                className={financeUi.input}
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
              />
            </div>

            {dateWindow.isCustom ? (
              <div className='rounded-xl border border-cyan-200 bg-cyan-50 p-3 dark:border-cyan-900/60 dark:bg-cyan-950/20 sm:col-span-2'>
                <p className='text-sm font-medium text-cyan-900 dark:text-cyan-100'>{t('transactions.customRangeActive')}</p>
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

            <div>
              <label className={financeUi.label}>{t('transactions.minAmount')}</label>
              <input
                type='number'
                step='0.01'
                className={financeUi.input}
                value={minAmount}
                onChange={(event) => setMinAmount(event.target.value)}
              />
            </div>

            <div>
              <label className={financeUi.label}>{t('transactions.maxAmount')}</label>
              <input
                type='number'
                step='0.01'
                className={financeUi.input}
                value={maxAmount}
                onChange={(event) => setMaxAmount(event.target.value)}
              />
            </div>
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
        {!isLoading && transactions.length === 0 ? (
          <div className={financeUi.emptyState}>{t('transactions.empty')}</div>
        ) : null}
        {transactions.map((tx) => (
          <article
            key={tx.id}
            className={`${financeUi.listCard} grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center`}
          >
            <div className='min-w-0'>
              <p className='font-semibold text-slate-900 dark:text-slate-100'>
                {tx.description || t('transactions.noDescription')}
              </p>
              <div className='mt-1 flex flex-wrap items-center gap-2'>
                <p className='text-sm text-slate-600 dark:text-slate-400'>{tx.transaction_date}</p>
                {tx.type === 'adjustment' ? (
                  <span className='text-sm'>{t('transactions.adjustment')} · {accountMap.get(tx.account_id)?.name}</span>
                ) : tx.type === 'transfer' ? (
                  <span className='rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800 dark:bg-sky-900/40 dark:text-sky-200'>
                    {t('transactions.transfer')} · {accountMap.get(tx.account_id)?.name} → {accountMap.get(tx.transfer_account_id ?? '')?.name ?? t('transactions.unknownAccount')}
                  </span>
                ) : (
                  <CategoryBadge category={categoryMap.get(tx.category_id ?? '')} fallbackLabel={t('transactions.unknownCategory')} />
                )}
              </div>
            </div>
            <div className='grid w-full grid-cols-2 items-center gap-2 sm:w-auto sm:grid-cols-[auto_auto_auto]'>
              <p className={`col-span-2 text-lg font-semibold sm:col-span-1 sm:mr-2 sm:text-sm ${tx.type === 'income' || (tx.type === 'adjustment' && tx.amount > 0) ? 'text-emerald-600' : tx.type === 'transfer' ? 'text-sky-600' : 'text-rose-600'}`}>
                {displayFinancialValue(
                  tx.type === 'transfer'
                    ? `${formatMoney(tx.amount, { locale, currency: accountMap.get(tx.account_id)?.currency })} → ${formatMoney(tx.transfer_amount ?? tx.amount, { locale, currency: accountMap.get(tx.transfer_account_id ?? '')?.currency })}`
                    : `${tx.type === 'income' || (tx.type === 'adjustment' && tx.amount > 0) ? '+' : tx.type === 'adjustment' ? '' : '-'}${formatMoney(tx.amount, { locale, currency: accountMap.get(tx.account_id)?.currency })}`,
                  shouldMask,
                )}
              </p>
              <ActionButton type='button' variant='secondary' fullWidthOnMobile onClick={() => startEdit(tx)}>
                {t('common.edit')}
              </ActionButton>
              <ActionButton
                type='button'
                variant='danger'
                fullWidthOnMobile
                onClick={() => setDeleteTarget(tx)}
                disabled={isDeleting}
              >
                {t('common.delete')}
              </ActionButton>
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
          <div className='text-center text-sm text-slate-500 dark:text-slate-400'>{t('transactions.endOfList')}</div>
        ) : null}
      </div>

      {editingTx && isModalHostReady
        ? createPortal(
            <div className='fixed inset-0 z-100 flex items-center justify-center p-4'>
              <button
                type='button'
                className='absolute inset-0 bg-slate-900/35 backdrop-blur-[1px]'
                onClick={cancelEdit}
                aria-label={t('common.close')}
              />

              <section className={`${financeUi.modalCard} relative z-10 w-full max-w-xl`}>
                <div className='mb-4 flex items-start justify-between gap-3'>
                  <div>
                    <h3 className='text-lg font-semibold text-slate-900 dark:text-slate-100'>
                      {t('transactions.editModalTitle')}
                    </h3>
                    <p className='mt-1 text-sm text-slate-600 dark:text-slate-400'>
                      {t('transactions.editModalSubtitle')}
                    </p>
                  </div>
                  <ActionButton type='button' variant='secondary' onClick={cancelEdit}>
                    {t('common.close')}
                  </ActionButton>
                </div>

                <form className='grid gap-3 sm:grid-cols-2' onSubmit={onUpdateTransaction}>
                  {editingTx.type !== 'adjustment' && <div>
                    <label className={financeUi.label}>{t(editingTx.type === 'transfer' ? 'transactions.destinationAccount' : 'transactions.category')}</label>
                    {editingTx.type === 'transfer' ? (
                      <StyledSelect value={editingTransferAccountId} onChange={(event) => setEditingTransferAccountId(event.target.value)} required>
                        {accounts.filter((account) => account.id !== editingTx.account_id).map((account) => (
                          <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>
                        ))}
                      </StyledSelect>
                    ) : <StyledSelect
                      value={editingCategoryId}
                      onChange={(event) => setEditingCategoryId(event.target.value)}
                    >
                      {categories
                        .filter((category) => category.type === editingTx.type)
                        .map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                    </StyledSelect>}
                  </div>}

                  {editingTx.type === 'transfer' ? (
                    <div>
                      <label className={financeUi.label}>{t('transactions.destinationAmount')}</label>
                      <input type='number' step='0.01' className={financeUi.input} value={editingTransferAmount}
                        onChange={(event) => setEditingTransferAmount(event.target.value)} required />
                    </div>
                  ) : null}

                  <div>
                    <label className={financeUi.label}>{t('transactions.amount')}</label>
                    <input
                      type='number'
                      step='0.01'
                      className={financeUi.input}
                      value={editingAmount}
                      onChange={(event) => setEditingAmount(event.target.value)}
                      onFocus={() => {
                        if (editingAmount === '0') setEditingAmount('');
                      }}
                      required
                    />
                  </div>

                  <div>
                    <label className={financeUi.label}>{t('transactions.date')}</label>
                    <input
                      type='date'
                      className={financeUi.input}
                      value={editingDate}
                      onChange={(event) => setEditingDate(event.target.value)}
                      required
                    />
                  </div>

                  <div className='sm:col-span-2'>
                    <label className={financeUi.label}>{t('transactions.description')}</label>
                    <input
                      className={financeUi.input}
                      placeholder={t('transactions.descriptionPlaceholder')}
                      required={editingTx.type === 'adjustment'}
                      value={editingDescription}
                      onChange={(event) => setEditingDescription(event.target.value)}
                    />
                  </div>

                  <div className='sm:col-span-2 flex flex-wrap justify-end gap-2'>
                    <ActionButton type='button' variant='secondary' onClick={cancelEdit}>
                      {t('common.cancel')}
                    </ActionButton>
                    <ActionButton type='submit' variant='primary' disabled={isUpdating}>
                      {isUpdating ? t('dashboard.saving') : t('common.save')}
                    </ActionButton>
                  </div>
                </form>
              </section>
            </div>,
            document.body,
          )
        : null}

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
        onCancel={() => {
          if (isDeleting) return;
          setDeleteTarget(null);
        }}
        onConfirm={onDeleteConfirm}
      />
    </div>
  );
}

function CategoryBadge({ category, fallbackLabel }: { category?: Category; fallbackLabel: string }) {
  return (
    <span className='inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200'>
      <span className='h-1.5 w-1.5 rounded-full' style={{ backgroundColor: category?.color ?? '#94A3B8' }} />
      {category?.name ?? fallbackLabel}
    </span>
  );
}
