'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  CategorySpendingTrendChart,
  DashboardCharts,
  type DashboardChartsPayload,
} from '@/components/finance/dashboard-charts';
import { PeriodNavigator } from '@/components/finance/period-navigator';
import { SmartInsights } from '@/components/finance/smart-insights';
import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { StyledSelect } from '@/components/finance/styled-select';
import { financeUi } from '@/components/finance/ui';
import { useToast } from '@/components/ui/toast-provider';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import type { DashboardComparisons } from '@/lib/finance/dashboard-analytics';
import { buildDeterministicInsights } from '@/lib/finance/insights';
import type { AiInsightResult } from '@/lib/finance/ai-insights';
import { parseFinancePeriodParams, type FinancePeriod } from '@/lib/finance/period';
import { useDashboardExport } from '@/lib/finance/use-dashboard-export';
import { useI18n } from '@/lib/i18n/client';

type DashboardPayload = {
  selected_currency: string;
  currency_summaries: Array<{
    currency: string;
    total_balance: number;
    month_income: number;
    month_expense: number;
    month_net: number;
  }>;
  totals: {
    total_balance: number;
    month_income: number;
    month_expense: number;
    month_net: number;
  };
  accounts: Array<{ id: string; name: string; currency: string; current_balance: number }>;
  recent_transactions: Array<{
    id: string;
    account_id: string;
    category_id: string | null;
    transfer_account_id?: string | null;
    transfer_amount?: number | null;
    type: 'income' | 'expense' | 'transfer' | 'adjustment';
    amount: number;
    description: string | null;
    transaction_date: string;
  }>;
  spending_by_category: Array<{
    category_id: string;
    category_name: string;
    color: string;
    spent: number;
  }>;
  charts: DashboardChartsPayload;
  budgets: Array<{
    id: string;
    category_id: string;
    category_name: string;
    limit_amount: number;
    spent: number;
    utilization_percent: number;
    is_exceeded: boolean;
    currency: string;
  }>;
  comparisons: DashboardComparisons;
};

type Category = {
  id: string;
  name: string;
  type: 'income' | 'expense';
  color: string | null;
};

const QUICK_ADD_STORAGE_KEY = 'monity.dashboard.quickAddOpen';

export function DashboardOverview() {
  const { t, locale } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { addToast } = useToast();
  const { exportDashboardToPDF } = useDashboardExport();
  const currentYear = new Date().getUTCFullYear();
  const currentMonth = new Date().getUTCMonth() + 1;
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);
  const [aiInsightResult, setAiInsightResult] = useState<AiInsightResult | null>(null);
  const [aiInsightError, setAiInsightError] = useState<string | null>(null);
  const [canRenderCharts, setCanRenderCharts] = useState(false);

  const [selectedPeriod, setSelectedPeriod] = useState<FinancePeriod>({ year: currentYear, month: currentMonth });
  const [hasLoadedPeriodFromUrl, setHasLoadedPeriodFromUrl] = useState(false);
  const dashboardRequestIdRef = useRef(0);
  const selectedYear = selectedPeriod.year;
  const selectedMonth = selectedPeriod.month;
  const [selectedAccountScope, setSelectedAccountScope] = useState<string>('all');
  const [selectedCurrency, setSelectedCurrency] = useState('');

  const [txType, setTxType] = useState<'income' | 'expense'>('expense');
  const [quickAddAccountId, setQuickAddAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('0');
  const [description, setDescription] = useState('');
  const [transactionDate, setTransactionDate] = useState(new Date().toISOString().slice(0, 10));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [hasLoadedQuickAddPreference, setHasLoadedQuickAddPreference] = useState(false);

  const filteredCategories = useMemo(() => categories.filter((item) => item.type === txType), [categories, txType]);
  const defaultCurrency = data?.selected_currency ?? data?.accounts[0]?.currency ?? 'USD';
  const deterministicInsights = useMemo(() => {
    if (!data) return [];
    const money = (value: number) =>
      displayFinancialValue(formatMoney(value, { locale, currency: defaultCurrency }), shouldMask);
    return buildDeterministicInsights(
      {
        totals: {
          income: data.totals.month_income,
          expense: data.totals.month_expense,
          net: data.totals.month_net,
        },
        budgets: data.budgets.map((budget) => ({
          categoryId: budget.category_id,
          categoryName: budget.category_name,
          limit: budget.limit_amount,
          spent: budget.spent,
          utilizationPercent: budget.utilization_percent,
        })),
        categories: data.spending_by_category.map((category) => ({
          categoryId: category.category_id,
          categoryName: category.category_name,
          spent: category.spent,
        })),
        categoryRecentAverage: data.comparisons.categoryRecentAverage,
      },
      {
        budgetExceeded: (category, amount) => ({
          title: `${category}: ${t('dashboard.insightBudgetExceededTitle')}`,
          description: `${t('dashboard.insightBudgetExceededDescription')} ${money(amount)}.`,
        }),
        budgetNearLimit: (category, percent) => ({
          title: `${category}: ${t('dashboard.insightBudgetNearTitle')}`,
          description: `${percent}% ${t('dashboard.insightBudgetNearDescription')}`,
        }),
        negativeNet: (amount) => ({
          title: t('dashboard.insightNegativeNetTitle'),
          description: `${t('dashboard.insightNegativeNetDescription')} ${money(amount)}.`,
        }),
        savingsRate: (percent) => ({
          title: t('dashboard.insightSavingsRateTitle'),
          description: `${t('dashboard.insightSavingsRateDescription')} ${percent}%.`,
        }),
        categoryIncrease: (category, percent) => ({
          title: `${category}: ${t('dashboard.insightCategoryIncreaseTitle')}`,
          description: `${percent}% ${t('dashboard.insightCategoryIncreaseDescription')}`,
        }),
        healthyBudgets: () => ({
          title: t('dashboard.insightHealthyBudgetsTitle'),
          description: t('dashboard.insightHealthyBudgetsDescription'),
        }),
      },
    );
  }, [data, defaultCurrency, locale, shouldMask, t]);

  useEffect(() => {
    const stored = window.localStorage.getItem(QUICK_ADD_STORAGE_KEY);
    if (stored === '1') {
      setIsQuickAddOpen(true);
    }

    setHasLoadedQuickAddPreference(true);
  }, []);

  useEffect(() => {
    if (!hasLoadedQuickAddPreference) return;
    window.localStorage.setItem(QUICK_ADD_STORAGE_KEY, isQuickAddOpen ? '1' : '0');
  }, [hasLoadedQuickAddPreference, isQuickAddOpen]);

  const fetchDashboard = useCallback(async () => {
    const requestId = ++dashboardRequestIdRef.current;
    const query = new URLSearchParams({ year: String(selectedYear), month: String(selectedMonth) });
    if (selectedCurrency) query.set('currency', selectedCurrency);
    if (selectedAccountScope !== 'all') {
      query.set('accountId', selectedAccountScope);
    }

    try {
      const response = await fetch(`/api/dashboard?${query.toString()}`);
      const payload = await response.json();
      if (requestId !== dashboardRequestIdRef.current) return;
      if (!response.ok) {
        const message = payload.message ?? t('dashboard.loadFailed');
        setError(message);
        addToast({ title: t('dashboard.loadErrorTitle'), description: message, variant: 'error' });
        return;
      }

      setError(null);
      setData(payload.data);
      if (payload.data?.selected_currency && payload.data.selected_currency !== selectedCurrency) {
        setSelectedCurrency(payload.data.selected_currency);
      }

      const nextYear = Number(payload.data?.charts?.selected_year ?? selectedYear);
      if (Number.isFinite(nextYear) && nextYear !== selectedYear) {
        setSelectedPeriod((period) => ({ ...period, year: nextYear }));
      }

      const nextMonth = Number(payload.data?.charts?.selected_month ?? selectedMonth);
      if (Number.isFinite(nextMonth) && nextMonth >= 1 && nextMonth <= 12 && nextMonth !== selectedMonth) {
        setSelectedPeriod((period) => ({ ...period, month: nextMonth }));
      }

      const nextAccount = (payload.data?.charts?.selected_account_id as string | null) ?? 'all';
      if (nextAccount !== selectedAccountScope) {
        setSelectedAccountScope(nextAccount);
      }
    } catch {
      if (requestId !== dashboardRequestIdRef.current) return;
      const message = t('dashboard.loadFailed');
      setError(message);
      addToast({ title: t('dashboard.loadErrorTitle'), description: message, variant: 'error' });
    }
  }, [addToast, selectedAccountScope, selectedCurrency, selectedMonth, selectedYear, t]);

  useEffect(() => {
    setSelectedPeriod(
      parseFinancePeriodParams(new URLSearchParams(window.location.search), {
        year: currentYear,
        month: currentMonth,
      }),
    );
    setHasLoadedPeriodFromUrl(true);
  }, [currentMonth, currentYear]);

  useEffect(() => {
    if (!hasLoadedPeriodFromUrl) return;
    const params = new URLSearchParams(window.location.search);
    params.set('year', String(selectedYear));
    params.set('month', String(selectedMonth));
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, [hasLoadedPeriodFromUrl, selectedMonth, selectedYear]);

  const fetchCategories = useCallback(async () => {
    const response = await fetch('/api/categories');
    const payload = await response.json();
    if (!response.ok) {
      const message = payload.message ?? t('dashboard.loadCategoriesFailed');
      setError(message);
      addToast({ title: t('dashboard.loadCategoriesErrorTitle'), description: message, variant: 'error' });
      return;
    }

    setCategories(payload.data ?? []);
  }, [addToast, t]);

  useEffect(() => {
    void (async () => {
      setIsLoading(true);
      try {
        await Promise.all([fetchDashboard(), fetchCategories()]);
      } finally {
        setIsLoading(false);
      }
    })();
  }, [fetchCategories, fetchDashboard]);

  useEffect(() => {
    if (!quickAddAccountId && data?.accounts[0]?.id) {
      setQuickAddAccountId(data.accounts[0].id);
    }
  }, [data?.accounts, quickAddAccountId]);

  useEffect(() => {
    setAiInsightResult(null);
    setAiInsightError(null);
  }, [selectedAccountScope, selectedMonth, selectedYear]);

  useEffect(() => {
    if (!categoryId && filteredCategories[0]?.id) {
      setCategoryId(filteredCategories[0].id);
    }
  }, [categoryId, filteredCategories]);

  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => {
      setCanRenderCharts(true);
    });

    return () => cancelAnimationFrame(id);
  }, []);

  async function onAddTransaction(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const selectedAccount = quickAddAccountId || data?.accounts[0]?.id;
    const selectedCategory = categoryId || filteredCategories[0]?.id;

    if (!selectedAccount || !selectedCategory) {
      const message = t('dashboard.missingDetails');
      setError(message);
      addToast({ title: t('dashboard.missingDetailsTitle'), description: message, variant: 'error' });
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: txType,
          accountId: selectedAccount,
          categoryId: selectedCategory,
          amount: Number(amount),
          description,
          transactionDate,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        const message = payload.message ?? t('dashboard.addFailed');
        setError(message);
        addToast({ title: t('dashboard.saveErrorTitle'), description: message, variant: 'error' });
        return;
      }

      setAmount('0');
      setDescription('');
      addToast({ title: t('dashboard.added'), description: t('dashboard.addedDescription') });
      await fetchDashboard();
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleExport() {
    setError(null);
    if (!data) {
      return;
    }

    setIsExporting(true);
    try {
      await exportDashboardToPDF({
        data,
        locale,
        t,
      });
      addToast({
        title: t('dashboard.exportSuccessTitle'),
        description: t('dashboard.exportSuccessDescription'),
        variant: 'success',
      });
    } catch (err) {
      console.error('Export failed:', err);
      const message = t('dashboard.exportErrorDescription');
      setError(message);
      addToast({
        title: t('dashboard.exportErrorTitle'),
        description: message,
        variant: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  }

  async function handleGenerateInsights() {
    setIsGeneratingInsights(true);
    setAiInsightError(null);
    try {
      const response = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          year: selectedYear,
          month: selectedMonth,
          currency: defaultCurrency,
          ...(selectedAccountScope !== 'all' ? { accountId: selectedAccountScope } : {}),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setAiInsightError(payload.message ?? t('dashboard.aiAnalysisFailed'));
        return;
      }
      setAiInsightResult(payload.data as AiInsightResult);
    } catch {
      setAiInsightError(t('dashboard.aiAnalysisFailed'));
    } finally {
      setIsGeneratingInsights(false);
    }
  }

  if (error) return <p className={financeUi.errorBanner}>{error}</p>;
  if (isLoading || !data)
    return (
      <div className={financeUi.loadingWrap}>
        <span className={financeUi.spinner} />
        <span>{t('dashboard.loading')}</span>
      </div>
    );

  return (
    <div className='space-y-6'>
      <div className='space-y-6'>
        <section className={financeUi.formCard}>
          <div className='flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
            <div className='min-w-0'>
              <h2 className={financeUi.sectionTitle}>{t('dashboard.actionsTitle')}</h2>
              <p className='mt-1 text-sm text-slate-500 dark:text-slate-400'>{t('dashboard.actionsSubtitle')}</p>
            </div>
            <div className='grid w-full grid-cols-1 gap-2 min-[480px]:grid-cols-2 sm:w-auto'>
              <button
                type='button'
                className={`${financeUi.secondaryButton} w-full sm:w-auto`}
                onClick={() => setIsQuickAddOpen((value) => !value)}
                aria-expanded={isQuickAddOpen}
              >
                {isQuickAddOpen ? t('dashboard.hideQuickAdd') : t('dashboard.showQuickAdd')}
              </button>
              <button
                type='button'
                className={`${financeUi.secondaryButton} w-full sm:w-auto`}
                onClick={handleExport}
                disabled={isExporting}
              >
                {isExporting ? t('dashboard.exporting') : t('dashboard.exportPDF')}
              </button>
            </div>
          </div>

          {isQuickAddOpen ? (
            <form className='mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-6' onSubmit={onAddTransaction}>
              <div>
                <label className={financeUi.label}>{t('dashboard.type')}</label>
                <StyledSelect
                  value={txType}
                  onChange={(event) => setTxType(event.target.value as 'income' | 'expense')}
                >
                  <option value='expense'>{t('dashboard.expense')}</option>
                  <option value='income'>{t('dashboard.income')}</option>
                </StyledSelect>
              </div>
              <div>
                <label className={financeUi.label}>{t('dashboard.account')}</label>
                <StyledSelect value={quickAddAccountId} onChange={(event) => setQuickAddAccountId(event.target.value)}>
                  {data.accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </StyledSelect>
              </div>
              <div>
                <label className={financeUi.label}>{t('dashboard.category')}</label>
                <StyledSelect value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
                  {filteredCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </StyledSelect>
              </div>
              <div>
                <label className={financeUi.label}>{t('dashboard.amount')}</label>
                <input
                  type='number'
                  step='0.01'
                  className={financeUi.input}
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  onFocus={() => {
                    if (amount === '0') setAmount('');
                  }}
                  required
                />
              </div>
              <div>
                <label className={financeUi.label}>{t('dashboard.date')}</label>
                <input
                  type='date'
                  className={financeUi.input}
                  value={transactionDate}
                  onChange={(event) => setTransactionDate(event.target.value)}
                  required
                />
              </div>
              <div className='flex items-end'>
                <button type='submit' className={`${financeUi.primaryButton} w-full`} disabled={isSubmitting}>
                  {isSubmitting ? t('dashboard.saving') : t('dashboard.add')}
                </button>
              </div>
              <div className='sm:col-span-2 xl:col-span-6'>
                <label className={financeUi.label}>{t('dashboard.description')}</label>
                <input
                  className={financeUi.input}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={t('dashboard.descriptionPlaceholder')}
                />
              </div>
            </form>
          ) : null}
        </section>

        <section className='grid gap-4'>
          {data.currency_summaries.map((summary) => (
            <article key={summary.currency} className={`${financeUi.formCard} space-y-3`}>
              <h2 className={financeUi.sectionTitle}>{summary.currency}</h2>
              <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
                <StatCard label={t('dashboard.totalBalance')} value={summary.total_balance} currency={summary.currency} locale={locale} highlight='text-emerald-600' />
                <StatCard label={t('dashboard.incomeMonth')} value={summary.month_income} currency={summary.currency} locale={locale} highlight='text-cyan-600' />
                <StatCard label={t('dashboard.expenseMonth')} value={summary.month_expense} currency={summary.currency} locale={locale} highlight='text-rose-600' />
                <StatCard label={t('dashboard.netMonth')} value={summary.month_net} currency={summary.currency} locale={locale} highlight={summary.month_net >= 0 ? 'text-emerald-600' : 'text-rose-600'} />
              </div>
            </article>
          ))}
        </section>

        <section className={financeUi.formCard}>
          <div className='flex flex-wrap items-end justify-between gap-3'>
            <div>
              <label className={financeUi.label}>{t('dashboard.period')}</label>
              <PeriodNavigator
                value={selectedPeriod}
                availableYears={data.charts.available_years}
                locale={locale}
                onChange={setSelectedPeriod}
              />
            </div>
            <div className='min-w-55 flex-[1.4]'>
              <label className={financeUi.label}>{t('dashboard.accountScope')}</label>
              <StyledSelect
                value={selectedAccountScope}
                onChange={(event) => setSelectedAccountScope(event.target.value)}
              >
                <option value='all'>{t('dashboard.allAccounts')}</option>
                {data.accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </StyledSelect>
            </div>
            <div className='min-w-40 flex-1'>
              <label className={financeUi.label}>{t('dashboard.currencyScope')}</label>
              <StyledSelect
                value={defaultCurrency}
                onChange={(event) => setSelectedCurrency(event.target.value)}
                disabled={selectedAccountScope !== 'all'}
              >
                {[...new Set(data.accounts.map((account) => account.currency))].sort().map((currency) => (
                  <option key={currency} value={currency}>{currency}</option>
                ))}
              </StyledSelect>
            </div>
          </div>
        </section>

        <section className='grid gap-4 xl:grid-cols-[1.55fr_1fr]'>
          <CategorySpendingTrendChart
            trend={data.charts.category_spending_trend}
            locale={locale}
            currency={defaultCurrency}
            title={t('dashboard.categoryTrendTitle')}
            subtitle={t('dashboard.categoryTrendSubtitle')}
            emptyText={t('dashboard.noCategoryTrendData')}
          />
          <SmartInsights
            insights={deterministicInsights}
            onGenerate={handleGenerateInsights}
            isGenerating={isGeneratingInsights}
            aiResult={aiInsightResult}
            aiError={aiInsightError}
            copy={{
              title: t('dashboard.smartInsightsTitle'),
              subtitle: t('dashboard.smartInsightsSubtitle'),
              empty: t('dashboard.noInsights'),
              generate: t('dashboard.generateDeeperAnalysis'),
              generating: t('dashboard.generatingAnalysis'),
              aiGenerated: t('dashboard.aiGenerated'),
              
              retry: t('common.retry'),
            }}
          />
        </section>

        {canRenderCharts ? (
          <DashboardCharts
            charts={data.charts}
            locale={locale}
            currency={defaultCurrency}
            copy={{
              income: t('dashboard.income'),
              expenses: t('dashboard.expense'),
              cumulative: t('dashboard.cumulativeBalanceLegend'),
              incomeVsExpensesTitle: t('dashboard.incomeVsExpensesTitle'),
              incomeVsExpensesSubtitle: t('dashboard.incomeVsExpensesSubtitle'),
              cumulativeBalanceTitle: t('dashboard.cumulativeBalanceTitle'),
              cumulativeBalanceSubtitle: t('dashboard.cumulativeBalanceSubtitle'),
              spendingDistributionTitle: t('dashboard.spendingDistributionTitle'),
              spendingDistributionSubtitle: t('dashboard.spendingDistributionSubtitle'),
              expensesByAccountTitle: t('dashboard.expensesByAccountTitle'),
              expensesByAccountSubtitle: t('dashboard.expensesByAccountSubtitle'),
              noFlowData: t('dashboard.noFlowData'),
              noCategoryData: t('dashboard.noCategoryChartData'),
              noAccountExpenseData: t('dashboard.noAccountExpenseChartData'),
            }}
          />
        ) : (
          <section className='grid gap-4 xl:grid-cols-2'>
            <div className={`${financeUi.formCard} h-72`} />
            <div className={`${financeUi.formCard} h-72`} />
            <div className={`${financeUi.formCard} h-72`} />
            <div className={`${financeUi.formCard} h-72`} />
          </section>
        )}

        <section className='grid gap-4 lg:grid-cols-2'>
          <article className='grid grid-cols-1 gap-4'>
            <div className={financeUi.formCard}>
              <h2 className={financeUi.sectionTitle}>{t('dashboard.accountBalances')}</h2>
              <div className='mt-3 space-y-2'>
                {data.accounts.length === 0 ? (
                  <div className={financeUi.emptyState}>{t('dashboard.noAccounts')}</div>
                ) : null}
                {data.accounts.map((item) => (
                  <div key={item.id} className={financeUi.listRow}>
                    <span className='font-medium text-slate-800 dark:text-slate-100'>{item.name}</span>
                    <span className='max-w-full text-right break-all text-emerald-600'>
                      {displayFinancialValue(formatMoney(item.current_balance, { locale, currency: item.currency }), shouldMask)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className={financeUi.formCard}>
              <h2 className={financeUi.sectionTitle}>{t('dashboard.budgetUsage')}</h2>
              <div className='mt-3 space-y-3'>
                {data.budgets.length === 0 ? (
                  <div className={financeUi.emptyState}>{t('dashboard.noBudgets')}</div>
                ) : null}
                {data.budgets.map((item) => (
                  <div
                    key={item.id}
                    className='rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800/30'
                  >
                    <div className='flex flex-wrap items-center justify-between gap-2'>
                      <span className='font-medium text-slate-900 dark:text-slate-100'>{item.category_name}</span>
                      <span
                        className={`max-w-full text-right break-all ${item.is_exceeded ? 'text-rose-600' : 'text-emerald-600'}`}
                      >
                        {displayFinancialValue(formatMoney(item.spent, { locale, currency: item.currency }), shouldMask)} /{' '}
                        {displayFinancialValue(formatMoney(item.limit_amount, { locale, currency: item.currency }), shouldMask)}
                      </span>
                    </div>
                    <div className='mt-2 h-2 rounded-full bg-slate-200 dark:bg-slate-700'>
                      <div
                        className={
                          item.is_exceeded ? 'h-2 rounded-full bg-rose-500' : 'h-2 rounded-full bg-emerald-500'
                        }
                        style={{ width: `${Math.min(item.utilization_percent, 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </article>

          <div className={financeUi.formCard}>
            <h2 className={financeUi.sectionTitle}>{t('dashboard.recentTransactions')}</h2>
            <div className='mt-3 space-y-2'>
              {data.recent_transactions.length === 0 ? (
                <div className={financeUi.emptyState}>{t('dashboard.noRecentTransactions')}</div>
              ) : null}
              {data.recent_transactions.map((item) => (
                <div
                  key={item.id}
                  className='grid min-w-0 gap-3 rounded-xl border border-slate-200 bg-linear-to-r from-white to-slate-50/80 px-3 py-3 text-sm dark:border-slate-700 dark:from-slate-800/60 dark:to-slate-800/35 min-[420px]:grid-cols-[minmax(0,1fr)_auto] min-[420px]:items-center'
                >
                  <div className='min-w-0'>
                    <p className='font-medium text-slate-900 dark:text-slate-100'>
                      {item.description || t('dashboard.noDescription')}
                    </p>
                    <div className='mt-1 flex flex-wrap items-center gap-2'>
                      <p className='text-xs text-slate-500 dark:text-slate-400'>{item.transaction_date}</p>
                      {item.type === 'adjustment' ? t('transactions.adjustment') : item.type === 'transfer' ? (
                        <span className='rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800 dark:bg-sky-900/40 dark:text-sky-200'>
                          {t('transactions.transfer')}
                        </span>
                      ) : (
                        <CategoryBadge
                          category={categories.find((category) => category.id === item.category_id)}
                          fallbackLabel={t('transactions.unknownCategory')}
                        />
                      )}
                    </div>
                  </div>
                  <span
                    className={`max-w-full break-all font-semibold min-[420px]:text-right ${item.type === 'income' || (item.type === 'adjustment' && item.amount > 0) ? 'text-emerald-600' : item.type === 'transfer' ? 'text-sky-600' : 'text-rose-600'}`}
                  >
                    {displayFinancialValue(
                      `${item.type === 'income' || (item.type === 'adjustment' && item.amount > 0) ? '+' : item.type === 'transfer' ? '↔ ' : item.type === 'adjustment' ? '' : '-'}${formatMoney(item.amount, {
                        locale,
                        currency:
                          data.accounts.find((account) => account.id === item.account_id)?.currency ?? defaultCurrency,
                      })}`,
                      shouldMask,
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  currency,
  locale,
  highlight,
}: {
  label: string;
  value: number;
  currency: string;
  locale: string;
  highlight: string;
}) {
  const { shouldMask } = useFinancialPrivacy();

  return (
    <article className={`${financeUi.formCard} min-w-0`}>
      <p className='text-xs uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400'>{label}</p>
      <p className={`mt-2 max-w-full break-all text-xl font-semibold sm:text-2xl ${highlight}`}>
        {displayFinancialValue(formatMoney(value, { locale, currency }), shouldMask)}
      </p>
    </article>
  );
}

function CategoryBadge({ category, fallbackLabel }: { category?: Category; fallbackLabel: string }) {
  return (
    <span
      className='inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200'
      title={category?.name}
    >
      <span className='h-1.5 w-1.5 rounded-full' style={{ backgroundColor: category?.color ?? '#94A3B8' }} />
      {category?.name ?? fallbackLabel}
    </span>
  );
}
