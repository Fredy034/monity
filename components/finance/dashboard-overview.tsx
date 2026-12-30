'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  CategorySpendingTrendChart,
  DashboardCharts,
  type DashboardChartsPayload,
} from '@/components/finance/dashboard-charts';
import { FirstSteps } from '@/components/finance/first-steps';
import { PeriodNavigator } from '@/components/finance/period-navigator';
import { SmartInsights } from '@/components/finance/smart-insights';
import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { StyledSelect } from '@/components/finance/styled-select';
import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast-provider';
import { apiJson, apiRequest } from '@/lib/api-client';
import { formatDateOnly, localDateOnly, localFinancePeriod } from '@/lib/finance/dates';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import type { DashboardComparisons } from '@/lib/finance/dashboard-analytics';
import { buildDeterministicInsights } from '@/lib/finance/insights';
import type { AiInsightResult } from '@/lib/finance/ai-insights';
import { parseFinancePeriodParams, type FinancePeriod } from '@/lib/finance/period';
import { useDashboardExport } from '@/lib/finance/use-dashboard-export';
import { localizeCategories } from '@/lib/i18n/category-names';
import { useI18n } from '@/lib/i18n/client';
import { usePendingAction } from '@/lib/use-pending-action';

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
  is_system: boolean;
};

const QUICK_ADD_STORAGE_KEY = 'monity.dashboard.quickAddOpen';

export function DashboardOverview() {
  const { t, locale, errorText } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { addToast } = useToast();
  const { exportDashboardToPDF } = useDashboardExport();
  const [payloadData, setPayloadData] = useState<DashboardPayload | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);
  const [aiInsightResult, setAiInsightResult] = useState<AiInsightResult | null>(null);
  const [aiInsightError, setAiInsightError] = useState<string | null>(null);
  const [canRenderCharts, setCanRenderCharts] = useState(false);

  const [selectedPeriod, setSelectedPeriod] = useState<FinancePeriod>(() => localFinancePeriod());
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
  const [transactionDate, setTransactionDate] = useState(() => localDateOnly());
  const { isPending: isSubmitting, run: runSubmit } = usePendingAction();
  const [areChartsOpen, setAreChartsOpen] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [hasLoadedQuickAddPreference, setHasLoadedQuickAddPreference] = useState(false);

  const filteredCategories = useMemo(() => categories.filter((item) => item.type === txType), [categories, txType]);
  // The dashboard route sends stored names. The category list has them in the active language.
  const data = useMemo(() => {
    if (!payloadData) return null;
    const names = new Map(categories.map((category) => [category.id, category.name]));
    const withName = <T extends { category_id: string; category_name: string }>(item: T): T => ({
      ...item,
      category_name: names.get(item.category_id) ?? item.category_name,
    });
    return {
      ...payloadData,
      spending_by_category: payloadData.spending_by_category.map(withName),
      budgets: payloadData.budgets.map(withName),
      charts: {
        ...payloadData.charts,
        spending_by_category: payloadData.charts.spending_by_category.map(withName),
        category_spending_trend: {
          ...payloadData.charts.category_spending_trend,
          series: payloadData.charts.category_spending_trend.series.map((series) => ({
            ...series,
            categoryName: names.get(series.categoryId) ?? series.categoryName,
          })),
        },
      },
    };
  }, [categories, payloadData]);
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

    setIsRefreshing(true);
    try {
      const payload = await apiJson<{ data: DashboardPayload }>(`/api/dashboard?${query.toString()}`);
      if (requestId !== dashboardRequestIdRef.current) return;
      setPayloadData(payload.data);
      setLoadError(null);
    } catch (reason) {
      if (requestId !== dashboardRequestIdRef.current) return;
      setLoadError(errorText(reason, t('dashboard.loadFailed')));
    } finally {
      if (requestId === dashboardRequestIdRef.current) setIsRefreshing(false);
    }
  }, [errorText, selectedAccountScope, selectedCurrency, selectedMonth, selectedYear, t]);

  useEffect(() => {
    setSelectedPeriod(parseFinancePeriodParams(new URLSearchParams(window.location.search), localFinancePeriod()));
    setHasLoadedPeriodFromUrl(true);
  }, []);

  useEffect(() => {
    if (!hasLoadedPeriodFromUrl) return;
    const params = new URLSearchParams(window.location.search);
    params.set('year', String(selectedYear));
    params.set('month', String(selectedMonth));
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, [hasLoadedPeriodFromUrl, selectedMonth, selectedYear]);

  const fetchCategories = useCallback(async () => {
    try {
      const payload = await apiJson<{ data?: Category[] }>('/api/categories');
      setCategories(localizeCategories(payload.data ?? [], t));
    } catch (reason) {
      addToast({
        title: t('dashboard.loadCategoriesErrorTitle'),
        description: errorText(reason, t('dashboard.loadCategoriesFailed')),
        variant: 'error',
      });
    }
  }, [addToast, errorText, t]);

  useEffect(() => {
    void fetchCategories();
  }, [fetchCategories]);

  useEffect(() => {
    if (!hasLoadedPeriodFromUrl) return;
    void fetchDashboard();
  }, [fetchDashboard, hasLoadedPeriodFromUrl]);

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
    setFormError(null);

    const selectedAccount = quickAddAccountId || data?.accounts[0]?.id;
    const selectedCategory = categoryId || filteredCategories[0]?.id;

    if (!selectedAccount || !selectedCategory) {
      setFormError(t('dashboard.missingDetails'));
      return;
    }

    await runSubmit(async () => {
      try {
        await apiRequest('/api/transactions', {
          method: 'POST',
          body: {
            type: txType,
            accountId: selectedAccount,
            categoryId: selectedCategory,
            amount: Number(amount),
            description,
            transactionDate,
          },
        });
      } catch (reason) {
        setFormError(errorText(reason, t('dashboard.addFailed')));
        return;
      }

      setAmount('0');
      setDescription('');
      addToast({ title: t('dashboard.added'), description: t('dashboard.addedDescription') });
      await fetchDashboard();
    });
  }

  async function handleExport() {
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
      const payload = await apiJson<{ data: AiInsightResult }>('/api/insights', {
        method: 'POST',
        body: {
          year: selectedYear,
          month: selectedMonth,
          currency: defaultCurrency,
          ...(selectedAccountScope !== 'all' ? { accountId: selectedAccountScope } : {}),
        },
      });
      setAiInsightResult(payload.data);
    } catch (reason) {
      setAiInsightError(errorText(reason, t('dashboard.aiAnalysisFailed')));
    } finally {
      setIsGeneratingInsights(false);
    }
  }

  const loadErrorBanner = loadError ? (
    <div role='alert' className={`${financeUi.errorBanner} flex flex-wrap items-center justify-between gap-3`}>
      <p>{loadError}</p>
      <button
        type='button'
        className={financeUi.secondaryButton}
        onClick={() => void fetchDashboard()}
        disabled={isRefreshing}
      >
        {t('common.retry')}
      </button>
    </div>
  ) : null;

  if (!data && loadErrorBanner) return loadErrorBanner;
  if (!data)
    return (
      <div className={financeUi.loadingWrap}>
        <span className={financeUi.spinner} />
        <span>{t('dashboard.loading')}</span>
      </div>
    );

  if (data.accounts.length === 0) return <FirstSteps />;

  return (
    <div className='space-y-6'>
      {loadErrorBanner}
      <div
        className={`space-y-6 transition-opacity ${isRefreshing || loadError ? 'opacity-60' : ''}`}
        aria-busy={isRefreshing}
      >
        <section className={financeUi.formCard}>
          <div className='flex flex-wrap items-end gap-3'>
            <div className='w-full sm:w-auto'>
              <p className='mb-2 text-sm font-medium text-content-muted'>{t('dashboard.period')}</p>
              <PeriodNavigator
                value={selectedPeriod}
                availableYears={data.charts.available_years}
                locale={locale}
                onChange={setSelectedPeriod}
              />
            </div>
            <Field className='min-w-40 flex-[1.4]' label={t('dashboard.accountScope')}>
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
            </Field>
            <Field className='min-w-24 flex-1' label={t('dashboard.currencyScope')}>
              <StyledSelect
                value={defaultCurrency}
                onChange={(event) => setSelectedCurrency(event.target.value)}
                disabled={selectedAccountScope !== 'all'}
              >
                {[...new Set(data.accounts.map((account) => account.currency))].sort().map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </StyledSelect>
            </Field>
            <div className='flex w-full flex-col gap-2 sm:flex-row xl:w-auto'>
              <Button
                variant='primary'
                aria-expanded={isQuickAddOpen}
                onClick={() => setIsQuickAddOpen((value) => !value)}
              >
                {isQuickAddOpen ? t('dashboard.hideQuickAdd') : t('dashboard.showQuickAdd')}
              </Button>
              <Button onClick={handleExport} disabled={isExporting}>
                {isExporting ? t('dashboard.exporting') : t('dashboard.exportPDF')}
              </Button>
            </div>
          </div>

          {isQuickAddOpen ? (
            <form
              className='mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2 xl:grid-cols-6'
              onSubmit={onAddTransaction}
            >
              <Field label={t('dashboard.type')}>
                <StyledSelect
                  value={txType}
                  onChange={(event) => {
                    setTxType(event.target.value as 'income' | 'expense');
                    setCategoryId('');
                  }}
                >
                  <option value='expense'>{t('dashboard.expense')}</option>
                  <option value='income'>{t('dashboard.income')}</option>
                </StyledSelect>
              </Field>
              <Field label={t('dashboard.account')}>
                <StyledSelect value={quickAddAccountId} onChange={(event) => setQuickAddAccountId(event.target.value)}>
                  {data.accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </StyledSelect>
              </Field>
              <Field label={t('dashboard.category')}>
                <StyledSelect value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
                  {filteredCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </StyledSelect>
              </Field>
              <Field label={t('dashboard.amount')}>
                <input
                  type='number'
                  step='0.01'
                  min='0.01'
                  className={financeUi.input}
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  onFocus={() => {
                    if (amount === '0') setAmount('');
                  }}
                  required
                />
              </Field>
              <Field label={t('dashboard.date')}>
                <input
                  type='date'
                  className={financeUi.input}
                  value={transactionDate}
                  onChange={(event) => setTransactionDate(event.target.value)}
                  required
                />
              </Field>
              <div className='order-last flex items-end xl:order-none'>
                <button type='submit' className={`${financeUi.primaryButton} w-full`} disabled={isSubmitting}>
                  {isSubmitting ? t('dashboard.saving') : t('dashboard.add')}
                </button>
              </div>
              <Field className='sm:col-span-2 xl:col-span-6' label={t('dashboard.description')}>
                <input
                  className={financeUi.input}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={t('dashboard.descriptionPlaceholder')}
                />
              </Field>
              {formError ? (
                <p role='alert' className={`${financeUi.errorBanner} sm:col-span-2 xl:col-span-6`}>
                  {formError}
                </p>
              ) : null}
            </form>
          ) : null}
        </section>

        {data.currency_summaries.map((summary) => (
          <section key={summary.currency} aria-label={summary.currency}>
            {data.currency_summaries.length > 1 ? (
              <h2 className={`${financeUi.sectionTitle} mb-2`}>{summary.currency}</h2>
            ) : null}
            <div className='grid grid-cols-2 gap-3 xl:grid-cols-4'>
              <StatCard
                label={t('dashboard.totalBalance')}
                value={summary.total_balance}
                currency={summary.currency}
                locale={locale}
                tone={summary.total_balance < 0 ? 'text-negative' : 'text-content'}
                isMain
              />
              <StatCard
                label={t('dashboard.netMonth')}
                value={summary.month_net}
                currency={summary.currency}
                locale={locale}
                tone={summary.month_net < 0 ? 'text-negative' : 'text-positive'}
                isMain
              />
              <StatCard
                label={t('dashboard.incomeMonth')}
                value={summary.month_income}
                currency={summary.currency}
                locale={locale}
                tone='text-positive'
              />
              <StatCard
                label={t('dashboard.expenseMonth')}
                value={summary.month_expense}
                currency={summary.currency}
                locale={locale}
                tone='text-negative'
              />
            </div>
          </section>
        ))}

        <section className='grid gap-4 lg:grid-cols-2'>
          <div className='grid grid-cols-1 content-start gap-4'>
            <div className={financeUi.formCard}>
              <h2 className={financeUi.sectionTitle}>{t('dashboard.budgetUsage')}</h2>
              <div className='mt-3 space-y-3'>
                {data.budgets.length === 0 ? (
                  <div className={financeUi.emptyState}>{t('dashboard.noBudgets')}</div>
                ) : null}
                {data.budgets.map((item) => (
                  <div key={item.id} className='rounded-xl border border-line bg-surface-muted p-3 text-sm'>
                    <div className='flex flex-wrap items-center justify-between gap-2'>
                      <span className='font-medium text-content'>{item.category_name}</span>
                      <span
                        className={`max-w-full text-right break-all ${item.is_exceeded ? 'font-semibold text-negative' : 'text-content-muted'}`}
                      >
                        {displayFinancialValue(
                          formatMoney(item.spent, { locale, currency: item.currency }),
                          shouldMask,
                        )}{' '}
                        /{' '}
                        {displayFinancialValue(
                          formatMoney(item.limit_amount, { locale, currency: item.currency }),
                          shouldMask,
                        )}
                      </span>
                    </div>
                    <div className='mt-2 h-2 rounded-full bg-line'>
                      <div
                        className={
                          item.is_exceeded
                            ? 'h-2 rounded-full bg-(--chart-expense)'
                            : 'h-2 rounded-full bg-(--chart-balance)'
                        }
                        style={{ width: `${Math.min(item.utilization_percent, 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className={financeUi.formCard}>
              <h2 className={financeUi.sectionTitle}>{t('dashboard.accountBalances')}</h2>
              <div className='mt-3 space-y-2'>
                {data.accounts.length === 0 ? (
                  <div className={financeUi.emptyState}>{t('dashboard.noAccounts')}</div>
                ) : null}
                {data.accounts.map((item) => (
                  <div key={item.id} className={financeUi.listRow}>
                    <span className='font-medium text-content'>{item.name}</span>
                    <span
                      className={`max-w-full text-right font-medium wrap-anywhere ${item.current_balance < 0 ? 'text-negative' : ''}`}
                    >
                      {displayFinancialValue(
                        formatMoney(item.current_balance, { locale, currency: item.currency }),
                        shouldMask,
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className={financeUi.formCard}>
            <h2 className={financeUi.sectionTitle}>{t('dashboard.recentTransactions')}</h2>
            <div className='mt-3 space-y-2'>
              {data.recent_transactions.length === 0 ? (
                <div className={financeUi.emptyState}>{t('dashboard.noRecentTransactions')}</div>
              ) : null}
              {data.recent_transactions.map((item) => (
                <div
                  key={item.id}
                  className='grid min-w-0 gap-3 rounded-xl border border-line bg-surface-muted px-3 py-3 text-sm min-[420px]:grid-cols-[minmax(0,1fr)_auto] min-[420px]:items-center'
                >
                  <div className='min-w-0'>
                    <p className='font-medium text-content'>{item.description || t('dashboard.noDescription')}</p>
                    <div className='mt-1 flex flex-wrap items-center gap-2'>
                      <p className='text-xs text-content-subtle'>{formatDateOnly(item.transaction_date, locale)}</p>
                      {item.type === 'adjustment' ? (
                        <span className='rounded-full border border-line bg-surface-muted px-2 py-0.5 text-xs font-medium text-content-muted'>
                          {t('transactions.adjustment')}
                        </span>
                      ) : item.type === 'transfer' ? (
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
                    className={`max-w-full break-all font-semibold min-[420px]:text-right ${item.type === 'income' || (item.type === 'adjustment' && item.amount > 0) ? 'text-positive' : item.type === 'transfer' ? 'text-transfer' : 'text-negative'}`}
                  >
                    {displayFinancialValue(
                      `${item.type === 'income' || (item.type === 'adjustment' && item.amount > 0) ? '+' : item.type === 'transfer' ? '↔ ' : item.type === 'adjustment' ? '' : '-'}${formatMoney(
                        item.amount,
                        {
                          locale,
                          currency:
                            data.accounts.find((account) => account.id === item.account_id)?.currency ??
                            defaultCurrency,
                        },
                      )}`,
                      shouldMask,
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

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

        <Button
          className='w-full md:hidden'
          aria-expanded={areChartsOpen}
          onClick={() => setAreChartsOpen((value) => !value)}
        >
          {areChartsOpen ? t('dashboard.hideCharts') : t('dashboard.showCharts')}
        </Button>
        <div className={`${areChartsOpen ? '' : 'hidden'} space-y-4 md:block`}>
          <CategorySpendingTrendChart
            trend={data.charts.category_spending_trend}
            locale={locale}
            currency={defaultCurrency}
            title={t('dashboard.categoryTrendTitle')}
            subtitle={t('dashboard.categoryTrendSubtitle')}
            emptyText={t('dashboard.noCategoryTrendData')}
          />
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
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  currency,
  locale,
  tone,
  isMain = false,
}: {
  label: string;
  value: number;
  currency: string;
  locale: string;
  tone: string;
  /** Takes the full width on a phone. */
  isMain?: boolean;
}) {
  const { shouldMask } = useFinancialPrivacy();

  return (
    <article
      className={`min-w-0 rounded-xl border border-line bg-surface p-3 shadow-sm sm:p-4 ${isMain ? 'col-span-2 sm:col-span-1' : ''}`}
    >
      <p className='text-sm text-content-muted'>{label}</p>
      <p className={`mt-1 font-semibold wrap-anywhere sm:text-xl ${isMain ? 'text-2xl' : 'text-sm'} ${tone}`}>
        {/* A plain space lets a long amount wrap before the currency instead of inside it. */}
        {displayFinancialValue(formatMoney(value, { locale, currency }).replaceAll('\u00a0', ' '), shouldMask)}
      </p>
    </article>
  );
}

function CategoryBadge({ category, fallbackLabel }: { category?: Category; fallbackLabel: string }) {
  return (
    <span
      className='inline-flex items-center gap-1 rounded-full border border-line bg-surface-muted px-2 py-0.5 text-xs font-medium text-content-muted'
      title={category?.name}
    >
      <span className='h-1.5 w-1.5 rounded-full' style={{ backgroundColor: category?.color ?? '#94A3B8' }} />
      {category?.name ?? fallbackLabel}
    </span>
  );
}
