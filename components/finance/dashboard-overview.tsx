'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  CategorySpendingTrendChart,
  DashboardCharts,
  type DashboardChartsPayload,
} from '@/components/finance/dashboard-charts';
import { CategoryBadge } from '@/components/finance/category-badge';
import { FirstSteps } from '@/components/finance/first-steps';
import { PeriodNavigator } from '@/components/finance/period-navigator';
import { SmartInsights } from '@/components/finance/smart-insights';
import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { StyledSelect } from '@/components/finance/styled-select';
import { TransactionForm } from '@/components/finance/transaction-form';
import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast-provider';
import { ApiError, apiJson } from '@/lib/api-client';
import { formatDateOnly, localFinancePeriod } from '@/lib/finance/dates';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import type { DashboardComparisons } from '@/lib/finance/dashboard-analytics';
import { buildDeterministicInsights } from '@/lib/finance/insights';
import type { AiInsightResult } from '@/lib/finance/ai-insights';
import { parseFinancePeriodParams, type FinancePeriod } from '@/lib/finance/period';
import { useDashboardExport } from '@/lib/finance/use-dashboard-export';
import { localizeCategories } from '@/lib/i18n/category-names';
import { useI18n } from '@/lib/i18n/client';
import { useDeviceState } from '@/lib/use-device-state';
import { useLoadEffect } from '@/lib/use-load-effect';

type DashboardPayload = {
  selected_currency: string;
  currency_summaries: Array<{
    currency: string;
    total_balance: number;
    invested_amount: number;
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
  accounts: Array<{ id: string; name: string; currency: string; current_balance: number; is_active: boolean }>;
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
    investment_id?: string | null;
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

const readQuickAdd = () => window.localStorage.getItem(QUICK_ADD_STORAGE_KEY) === '1';

export function DashboardOverview() {
  const { t, locale, errorText } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { addToast } = useToast();
  const { exportDashboardToPDF } = useDashboardExport();
  const [payloadData, setPayloadData] = useState<DashboardPayload | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);
  const [aiInsightResult, setAiInsightResult] = useState<AiInsightResult | null>(null);
  const [isAiNoticeOpen, setIsAiNoticeOpen] = useState(false);
  const [aiInsightError, setAiInsightError] = useState<string | null>(null);
  const [canRenderCharts, setCanRenderCharts] = useState(false);

  // Only the address that opened the dashboard counts: later links to it keep the chosen month.
  const [searchParams] = useState(useSearchParams());
  const [serverPeriod] = useState<FinancePeriod>(() => localFinancePeriod());
  const readPeriod = useCallback(
    () => parseFinancePeriodParams(new URLSearchParams(searchParams), localFinancePeriod()),
    [searchParams],
  );
  const [selectedPeriod, setSelectedPeriod, hasLoadedPeriodFromUrl] = useDeviceState(serverPeriod, readPeriod);
  const dashboardRequestIdRef = useRef(0);
  const selectedYear = selectedPeriod.year;
  const selectedMonth = selectedPeriod.month;
  const [selectedAccountScope, setSelectedAccountScope] = useState<string>('all');
  const [selectedCurrency, setSelectedCurrency] = useState('');

  const [areChartsOpen, setAreChartsOpen] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen, hasLoadedQuickAddPreference] = useDeviceState(false, readQuickAdd);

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

  useLoadEffect(fetchCategories);
  useLoadEffect(fetchDashboard, hasLoadedPeriodFromUrl);

  // The analysis belongs to one month and account.
  const currentInsightScope = `${selectedYear}-${selectedMonth}-${selectedAccountScope}`;
  const [insightScope, setInsightScope] = useState(currentInsightScope);
  if (insightScope !== currentInsightScope) {
    setInsightScope(currentInsightScope);
    setAiInsightResult(null);
    setAiInsightError(null);
  }

  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => {
      setCanRenderCharts(true);
    });

    return () => cancelAnimationFrame(id);
  }, []);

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

  async function handleGenerateInsights(acceptedNotice = false) {
    setIsGeneratingInsights(true);
    setAiInsightError(null);
    setIsAiNoticeOpen(false);
    try {
      const payload = await apiJson<{ data: AiInsightResult }>('/api/insights', {
        method: 'POST',
        body: {
          year: selectedYear,
          month: selectedMonth,
          currency: defaultCurrency,
          ...(selectedAccountScope !== 'all' ? { accountId: selectedAccountScope } : {}),
          ...(acceptedNotice ? { acceptedNotice } : {}),
        },
      });
      setAiInsightResult(payload.data);
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === 'AI_NOTICE_REQUIRED') {
        setIsAiNoticeOpen(true);
        return;
      }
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

  // Side by side only when both lists have a similar height, so neither card is left mostly blank.
  // The empty budgets message is as tall as two rows.
  const areListsSimilar = Math.abs(data.accounts.length - Math.max(data.budgets.length, 2)) <= 2;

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
            <TransactionForm
              className='mt-4 border-t border-line pt-4'
              accounts={data.accounts}
              categories={categories}
              onSaved={fetchDashboard}
            />
          ) : null}
        </section>

        {data.currency_summaries.map((summary) => (
          <section key={summary.currency} aria-label={summary.currency}>
            {data.currency_summaries.length > 1 ? (
              <h2 className={`${financeUi.sectionTitle} mb-2`}>{summary.currency}</h2>
            ) : null}
            <div className='grid gap-4 lg:grid-cols-2'>
              <SummaryPanel
                currency={summary.currency}
                main={
                  summary.invested_amount > 0
                    ? {
                        label: t('investments.netWorth'),
                        value: summary.total_balance + summary.invested_amount,
                        tone: balanceTone(summary.total_balance + summary.invested_amount),
                      }
                    : {
                        label: t('dashboard.totalBalance'),
                        value: summary.total_balance,
                        tone: balanceTone(summary.total_balance),
                      }
                }
                details={
                  summary.invested_amount > 0
                    ? [
                        {
                          label: t('investments.available'),
                          value: summary.total_balance,
                          tone: balanceTone(summary.total_balance),
                        },
                        { label: t('investments.invested'), value: summary.invested_amount, tone: 'text-content' },
                      ]
                    : []
                }
              />
              <SummaryPanel
                currency={summary.currency}
                main={{
                  label: t('dashboard.netMonth'),
                  value: summary.month_net,
                  tone: summary.month_net < 0 ? 'text-negative' : 'text-positive',
                }}
                details={[
                  { label: t('dashboard.incomeMonth'), value: summary.month_income, tone: 'text-positive' },
                  { label: t('dashboard.expenseMonth'), value: summary.month_expense, tone: 'text-negative' },
                ]}
              />
            </div>
          </section>
        ))}

        <section className={`grid gap-4 ${areListsSimilar ? 'lg:grid-cols-2' : ''}`}>
          <div className={`${financeUi.formCard} @container min-w-0`}>
            <h2 className={financeUi.sectionTitle}>{t('dashboard.accountBalances')}</h2>
            <ul className='mt-2 grid gap-x-10 @2xl:grid-cols-2'>
              {data.accounts.map((item) => (
                <li
                  key={item.id}
                  className='flex min-w-0 items-baseline justify-between gap-4 border-b border-line py-3 text-sm'
                >
                  <span className='min-w-0 font-medium wrap-anywhere text-content'>{item.name}</span>
                  <span
                    className={`text-right font-semibold wrap-anywhere tabular-nums ${balanceTone(item.current_balance)}`}
                  >
                    {displayFinancialValue(
                      formatMoney(item.current_balance, { locale, currency: item.currency }),
                      shouldMask,
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${financeUi.formCard} @container flex min-w-0 flex-col`}>
            <h2 className={financeUi.sectionTitle}>{t('dashboard.budgetUsage')}</h2>
            {data.budgets.length === 0 ? (
              <p className={`${financeUi.emptyState} mt-3 grid flex-1 place-items-center`}>
                {t('dashboard.noBudgets')}
              </p>
            ) : (
              <ul className='mt-2 grid gap-x-10 @2xl:grid-cols-2'>
                {data.budgets.map((item) => (
                  <li key={item.id} className='min-w-0 border-b border-line py-3 text-sm'>
                    <div className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
                      <span className='min-w-0 font-medium wrap-anywhere text-content'>{item.category_name}</span>
                      <span
                        className={`max-w-full wrap-anywhere tabular-nums ${item.is_exceeded ? 'font-semibold text-negative' : 'text-content-muted'}`}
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
                    <div className='mt-2 h-1.5 rounded-full bg-line'>
                      <div
                        className={`h-full rounded-full ${item.is_exceeded ? 'bg-(--chart-expense)' : 'bg-(--chart-balance)'}`}
                        style={{ width: `${Math.min(item.utilization_percent, 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className={`${financeUi.formCard} @container`}>
          <h2 className={financeUi.sectionTitle}>{t('dashboard.recentTransactions')}</h2>
          {data.recent_transactions.length === 0 ? (
            <p className={`${financeUi.emptyState} mt-3`}>{t('dashboard.noRecentTransactions')}</p>
          ) : (
            <ul className='mt-2 divide-y divide-line'>
              {data.recent_transactions.map((item) => (
                <li
                  key={item.id}
                  className='grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 text-sm @2xl:grid-cols-[minmax(0,1fr)_12rem_7rem_11rem]'
                >
                  <p className='line-clamp-2 min-w-0 font-medium wrap-anywhere text-content @2xl:line-clamp-1'>
                    {item.description || t('dashboard.noDescription')}
                  </p>
                  <div className='col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-2 @2xl:contents'>
                    <p className='text-xs whitespace-nowrap text-content-subtle @2xl:col-start-3 @2xl:row-start-1'>
                      {formatDateOnly(item.transaction_date, locale)}
                    </p>
                    <div className='min-w-0 @2xl:col-start-2 @2xl:row-start-1'>
                      {item.type === 'adjustment' ? (
                        <span className='rounded-full border border-line bg-surface-muted px-2 py-0.5 text-xs font-medium text-content-muted'>
                          {t(item.investment_id ? 'transactions.investment' : 'transactions.adjustment')}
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
                    className={`col-start-2 row-start-1 max-w-40 text-right font-semibold wrap-anywhere tabular-nums @2xl:col-start-4 @2xl:max-w-none ${item.type === 'income' || (item.type === 'adjustment' && item.amount > 0) ? 'text-positive' : item.type === 'transfer' ? 'text-transfer' : 'text-negative'}`}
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
                </li>
              ))}
            </ul>
          )}
        </section>

        <SmartInsights
          insights={deterministicInsights}
          onGenerate={() => void handleGenerateInsights()}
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
            aiNotice: t('dashboard.aiNoticeShort'),
            aiLimits: t('dashboard.aiLimits'),
            retry: t('common.retry'),
          }}
        />

        {isAiNoticeOpen && (
          <Dialog
            title={t('dashboard.aiNoticeTitle')}
            closeLabel={t('common.cancel')}
            onClose={() => setIsAiNoticeOpen(false)}
          >
            <p className='text-sm leading-6 text-content-muted'>{t('dashboard.aiNoticeText')}</p>
            <p className='mt-3 text-sm leading-6 text-content-muted'>{t('dashboard.aiLimits')}</p>
            <Button
              data-autofocus
              variant='primary'
              className='mt-5 w-full'
              onClick={() => void handleGenerateInsights(true)}
            >
              {t('dashboard.aiNoticeAccept')}
            </Button>
          </Dialog>
        )}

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

const balanceTone = (value: number) => (value < 0 ? 'text-negative' : 'text-content');

type SummaryFigure = { label: string; value: number; tone: string };

/** One main total with the figures that make it up. */
function SummaryPanel({
  currency,
  main,
  details,
}: {
  currency: string;
  main: SummaryFigure;
  details: SummaryFigure[];
}) {
  const { locale } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  // A plain space lets a long amount wrap before the currency instead of inside it.
  const money = (value: number) =>
    displayFinancialValue(formatMoney(value, { locale, currency }).replaceAll('\u00a0', ' '), shouldMask);

  return (
    <article className={`${financeUi.formCard} flex min-w-0 flex-col justify-center`}>
      <p className='text-sm text-content-muted'>{main.label}</p>
      <p className={`mt-1 text-2xl font-semibold wrap-anywhere tabular-nums sm:text-3xl ${main.tone}`}>
        {money(main.value)}
      </p>
      {details.length > 0 ? (
        <dl className='mt-4 grid grid-cols-2 gap-4 border-t border-line pt-3'>
          {details.map((item) => (
            <div key={item.label} className='min-w-0'>
              <dt className='text-sm text-content-muted'>{item.label}</dt>
              <dd className={`mt-0.5 text-sm font-semibold wrap-anywhere tabular-nums sm:text-base ${item.tone}`}>
                {money(item.value)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </article>
  );
}
