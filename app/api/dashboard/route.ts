import { NextResponse } from 'next/server';

import { applyRecurringForUser } from '@/lib/finance/recurring';
import { accumulateMonthlyBalance, buildCategoryTrend, buildDashboardComparisons } from '@/lib/finance/dashboard-analytics';
import { investedByCurrency } from '@/lib/finance/investments';
import { loadMonthlyMovements, movementByAccount } from '@/lib/finance/movements';
import { signedAmount, type TransactionType } from '@/lib/finance/validation';
import { parseUuid } from '@/lib/finance/validation';
import { jsonError } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';

const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

function monthStart(year: number, month: number) {
  return new Date(Date.UTC(year, month - 1, 1));
}

function monthEnd(start: Date) {
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
}

function dateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

function yearStart(year: number) {
  return new Date(Date.UTC(year, 0, 1));
}

function yearEnd(year: number) {
  return new Date(Date.UTC(year, 11, 31));
}

function parseYear(value: string | null, fallback: number) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < MIN_YEAR || parsed > MAX_YEAR) return fallback;
  return parsed;
}

function parseMonth(value: string | null, fallback: number) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 12) return fallback;
  return parsed;
}

function monthLabel(monthIndex: number) {
  return String(monthIndex).padStart(2, '0');
}

export async function GET(request: Request) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  const { client, session } = auth.ctx;

  const generation = await applyRecurringForUser(client, session.user.id);
  if (generation.error) {
    return jsonError(500, 'RECURRING_GENERATION_FAILED', generation.error.message);
  }

  const url = new URL(request.url);
  const now = new Date();
  const selectedYear = parseYear(url.searchParams.get('year'), now.getUTCFullYear());
  const selectedMonth = parseMonth(url.searchParams.get('month'), now.getUTCMonth() + 1);
  const selectedAccountId = url.searchParams.get('accountId') || null;
  if (selectedAccountId && !parseUuid(selectedAccountId)) {
    return jsonError(400, 'INVALID_FILTER', 'The selected account is not valid.');
  }
  const requestedCurrency = url.searchParams.get('currency');

  const selectedMonthStart = monthStart(selectedYear, selectedMonth);
  const selectedMonthEnd = monthEnd(selectedMonthStart);
  const selectedYearStart = yearStart(selectedYear);
  const selectedYearEnd = yearEnd(selectedYear);

  let recentQuery = client.database
    .from('transactions')
    .select('id, account_id, category_id, transfer_account_id, transfer_amount, transfer_source_currency, transfer_destination_currency, type, amount, description, transaction_date, investment_id, created_at')
    .eq('user_id', session.user.id)
    .gte('transaction_date', dateOnly(selectedMonthStart))
    .lte('transaction_date', dateOnly(selectedMonthEnd))
    .order('transaction_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(10);
  if (selectedAccountId) recentQuery = recentQuery.or(`account_id.eq.${selectedAccountId},transfer_account_id.eq.${selectedAccountId}`);

  const [accountsRes, categoriesRes, movementsRes, recentRes, budgetsRes, investmentsRes] = await Promise.all([
    client.database
      .from('accounts')
      .select('id, name, type, initial_balance, currency, is_active')
      .eq('user_id', session.user.id),
    client.database
      .from('categories')
      .select('id, name, type, color, icon, is_system')
      .order('is_system', { ascending: false })
      .order('name', { ascending: true }),
    loadMonthlyMovements(client, session.user.id),
    recentQuery,
    client.database
      .from('budgets')
      .select('id, category_id, period_month, limit_amount, currency')
      .eq('user_id', session.user.id)
      .eq('period_month', dateOnly(selectedMonthStart)),
    client.database
      .from('investments')
      .select('account_id, principal, annual_rate, nominal_rate, term_months, payout, status')
      .eq('user_id', session.user.id)
      .eq('status', 'active'),
  ]);

  const firstError =
    accountsRes.error ?? categoriesRes.error ?? movementsRes.error ?? recentRes.error ?? budgetsRes.error ??
    investmentsRes.error;

  if (firstError) {
    return jsonError(500, 'DASHBOARD_READ_FAILED', firstError.message);
  }

  if (selectedAccountId && !(accountsRes.data ?? []).some((account) => account.id === selectedAccountId)) {
    return jsonError(400, 'INVALID_ACCOUNT_SCOPE', 'The selected account does not belong to you.');
  }

  const accountCurrencyById = new Map((accountsRes.data ?? []).map((account) => [account.id, account.currency]));
  const availableCurrencies = [...new Set((accountsRes.data ?? []).map((account) => account.currency))].sort();
  const selectedCurrency = selectedAccountId
    ? accountCurrencyById.get(selectedAccountId) ?? 'USD'
    : requestedCurrency && requestedCurrency !== 'all'
      ? requestedCurrency.toUpperCase()
      : availableCurrencies[0] ?? 'USD';
  if (requestedCurrency && requestedCurrency !== 'all' && availableCurrencies.length > 0 && !availableCurrencies.includes(requestedCurrency.toUpperCase())) {
    return jsonError(400, 'INVALID_CURRENCY_SCOPE', 'The selected currency is not available.');
  }

  const categories = categoriesRes.data ?? [];
  // Monthly totals. Every figure below works with whole months.
  const txs = movementsRes.data ?? [];
  const accountScopeTransactions = selectedAccountId
    ? txs.filter((item) => item.account_id === selectedAccountId || item.transfer_account_id === selectedAccountId)
    : txs;
  const filteredTransactions = accountScopeTransactions.filter(
    (item) => item.type === 'transfer'
      ? item.transfer_source_currency === selectedCurrency || item.transfer_destination_currency === selectedCurrency
      : accountCurrencyById.get(item.account_id) === selectedCurrency,
  );
  const analyticsTransactions = filteredTransactions.map((item) => ({
    categoryId: item.category_id,
    amount: Number(item.amount),
    transactionDate: item.transaction_date,
    type: item.type as 'income' | 'expense' | 'transfer' | 'adjustment',
  }));
  const analyticsCategories = categories.map((item) => ({ id: item.id, name: item.name, color: item.color }));
  const categorySpendingTrend = buildCategoryTrend({
    period: { year: selectedYear, month: selectedMonth },
    transactions: analyticsTransactions,
    categories: analyticsCategories,
  });
  const comparisons = buildDashboardComparisons({
    period: { year: selectedYear, month: selectedMonth },
    transactions: analyticsTransactions,
  });
  const recentTransactions = (recentRes.data ?? []).map((item) => ({
    ...item,
    amount: Number(item.amount),
  }));

  const accountMovement = movementByAccount(txs);
  const categorySpendingCurrentMonth = new Map<string, number>();
  const categorySpendingYear = new Map<string, number>();
  const expenseByAccount = new Map<string, number>();
  const monthlyFlow = Array.from({ length: 12 }, (_, index) => ({
    month_index: index + 1,
    month_key: monthLabel(index + 1),
    income: 0,
    expense: 0,
    net: 0,
    cumulative_balance: 0,
  }));

  const availableYears = new Set<number>([now.getUTCFullYear()]);

  for (const tx of txs) {
    const txDate = new Date(`${tx.transaction_date}T00:00:00.000Z`);
    if (!Number.isNaN(txDate.getTime())) {
      availableYears.add(txDate.getUTCFullYear());
    }
  }

  let monthIncome = 0;
  let monthExpense = 0;
  let openingMovementBeforeSelectedYear = 0;

  for (const tx of filteredTransactions) {
    const amount = Number(tx.amount);
    const signed = tx.type === 'transfer' ? 0 : signedAmount(tx.type as TransactionType, amount);

    const txDate = new Date(`${tx.transaction_date}T00:00:00.000Z`);
    if (Number.isNaN(txDate.getTime())) continue;

    if (txDate < selectedYearStart) {
      if (tx.type === 'transfer') {
        openingMovementBeforeSelectedYear +=
          (!selectedAccountId || tx.account_id === selectedAccountId) && tx.transfer_source_currency === selectedCurrency
            ? -amount
            : 0;
        openingMovementBeforeSelectedYear +=
          tx.transfer_account_id && (!selectedAccountId || tx.transfer_account_id === selectedAccountId) &&
          tx.transfer_destination_currency === selectedCurrency
            ? Number(tx.transfer_amount ?? 0)
            : 0;
      } else {
        openingMovementBeforeSelectedYear += signed;
      }
    }

    if (txDate >= selectedMonthStart && txDate <= selectedMonthEnd) {
      if (tx.type === 'income') {
        monthIncome += amount;
      } else if (tx.type === 'expense') {
        monthExpense += amount;
      }

      if (tx.type === 'expense' && tx.category_id) {
        categorySpendingCurrentMonth.set(
          tx.category_id,
          (categorySpendingCurrentMonth.get(tx.category_id) ?? 0) + amount,
        );
      }
    }

    if (txDate < selectedYearStart || txDate > selectedYearEnd) {
      continue;
    }

    const monthIndex = txDate.getUTCMonth();
    if (tx.type === 'income') {
      monthlyFlow[monthIndex].income += amount;
    } else if (tx.type === 'expense') {
      monthlyFlow[monthIndex].expense += amount;
      if (tx.category_id) categorySpendingYear.set(tx.category_id, (categorySpendingYear.get(tx.category_id) ?? 0) + amount);
      expenseByAccount.set(tx.account_id, (expenseByAccount.get(tx.account_id) ?? 0) + amount);
    }

    if (tx.type !== 'adjustment') monthlyFlow[monthIndex].net += signed;
    if (tx.type === 'transfer') {
      monthlyFlow[monthIndex].cumulative_balance +=
        (!selectedAccountId || tx.account_id === selectedAccountId) && tx.transfer_source_currency === selectedCurrency
          ? -amount
          : 0;
      monthlyFlow[monthIndex].cumulative_balance +=
        tx.transfer_account_id && (!selectedAccountId || tx.transfer_account_id === selectedAccountId) &&
        tx.transfer_destination_currency === selectedCurrency
          ? Number(tx.transfer_amount ?? 0)
          : 0;
    } else {
      monthlyFlow[monthIndex].cumulative_balance += signed;
    }
  }

  const accountBalances = (accountsRes.data ?? []).map((acc) => {
    const movement = accountMovement.get(acc.id) ?? 0;
    const currentBalance = Number(acc.initial_balance) + movement;

    return {
      ...acc,
      initial_balance: Number(acc.initial_balance),
      current_balance: Number(currentBalance.toFixed(2)),
    };
  });

  const totalBalance = accountBalances
    .filter((acc) => (!selectedAccountId || acc.id === selectedAccountId) && acc.currency === selectedCurrency)
    .reduce((sum, acc) => sum + acc.current_balance, 0);

  const selectedAccountIds = new Set(
    accountBalances
      .filter((account) => !selectedAccountId || account.id === selectedAccountId)
      .map((account) => account.id),
  );
  const currencySummaryMap = new Map<string, { total_balance: number; month_income: number; month_expense: number }>();
  for (const account of accountBalances) {
    if (!selectedAccountIds.has(account.id)) continue;
    const summary = currencySummaryMap.get(account.currency) ?? { total_balance: 0, month_income: 0, month_expense: 0 };
    summary.total_balance += account.current_balance;
    currencySummaryMap.set(account.currency, summary);
  }
  for (const tx of accountScopeTransactions) {
    if (tx.type === 'transfer' || tx.type === 'adjustment') continue;
    const txDate = new Date(`${tx.transaction_date}T00:00:00.000Z`);
    if (txDate < selectedMonthStart || txDate > selectedMonthEnd) continue;
    const currency = accountCurrencyById.get(tx.account_id);
    if (!currency) continue;
    const summary = currencySummaryMap.get(currency) ?? { total_balance: 0, month_income: 0, month_expense: 0 };
    if (tx.type === 'income') summary.month_income += Number(tx.amount);
    else summary.month_expense += Number(tx.amount);
    currencySummaryMap.set(currency, summary);
  }
  const invested = investedByCurrency(
    (investmentsRes.data ?? []).map((item) => ({
      ...item,
      principal: Number(item.principal),
      annual_rate: Number(item.annual_rate),
      nominal_rate: item.nominal_rate === null ? null : Number(item.nominal_rate),
      currency: accountCurrencyById.get(item.account_id) ?? 'USD',
    })),
  );
  const currencySummaries = Array.from(currencySummaryMap.entries()).map(([currency, summary]) => ({
    currency,
    total_balance: Number(summary.total_balance.toFixed(2)),
    // Investments do not belong to one account, so they are left out when one is selected.
    invested_amount: selectedAccountId ? 0 : (invested.get(currency)?.invested ?? 0),
    month_income: Number(summary.month_income.toFixed(2)),
    month_expense: Number(summary.month_expense.toFixed(2)),
    month_net: Number((summary.month_income - summary.month_expense).toFixed(2)),
  }));

  const selectedAccounts = accountBalances.filter((item) =>
    (!selectedAccountId || item.id === selectedAccountId) && item.currency === selectedCurrency,
  );

  const selectedAccountsOpeningBalance = selectedAccounts.reduce((sum, item) => sum + item.initial_balance, 0);
  // Each month's cumulative_balance already holds every movement, including income and expenses.
  const accumulatedBalances = accumulateMonthlyBalance(
    selectedAccountsOpeningBalance + openingMovementBeforeSelectedYear,
    monthlyFlow.map((month) => month.cumulative_balance),
  );

  for (const [index, month] of monthlyFlow.entries()) {
    month.income = Number(month.income.toFixed(2));
    month.expense = Number(month.expense.toFixed(2));
    month.net = Number(month.net.toFixed(2));
    month.cumulative_balance = accumulatedBalances[index];
  }

  const spendingByCategory = Array.from(categorySpendingCurrentMonth.entries())
    .map(([categoryId, spent]) => {
      const category = categories.find((item) => item.id === categoryId);
      return {
        category_id: categoryId,
        category_name: category?.name ?? 'Uncategorized',
        color: category?.color ?? '#94A3B8',
        spent: Number(spent.toFixed(2)),
      };
    })
    .sort((a, b) => b.spent - a.spent);

  const budgets = (budgetsRes.data ?? []).map((budget) => {
    if (budget.currency !== selectedCurrency) return null;
    const spent = categorySpendingCurrentMonth.get(budget.category_id) ?? 0;
    const category = categories.find((item) => item.id === budget.category_id);
    const limit = Number(budget.limit_amount);
    const percent = limit > 0 ? (spent / limit) * 100 : 0;

    return {
      ...budget,
      category_name: category?.name ?? 'Unknown category',
      limit_amount: limit,
      spent: Number(spent.toFixed(2)),
      utilization_percent: Number(percent.toFixed(2)),
      is_exceeded: spent > limit,
    };
  }).filter(Boolean);

  const totalYearExpense = Array.from(categorySpendingYear.values()).reduce((sum, value) => sum + value, 0);

  const chartSpendingByCategory = Array.from(categorySpendingYear.entries())
    .map(([categoryId, spent]) => {
      const category = categories.find((item) => item.id === categoryId);
      const percent = totalYearExpense > 0 ? (spent / totalYearExpense) * 100 : 0;

      return {
        category_id: categoryId,
        category_name: category?.name ?? 'Uncategorized',
        color: category?.color ?? '#94A3B8',
        spent: Number(spent.toFixed(2)),
        percent: Number(percent.toFixed(2)),
      };
    })
    .sort((a, b) => b.spent - a.spent);

  const chartExpensesByAccount = Array.from(expenseByAccount.entries())
    .map(([accountId, spent]) => {
      const account = accountBalances.find((item) => item.id === accountId);
      return {
        account_id: accountId,
        account_name: account?.name ?? 'Unknown account',
        spent: Number(spent.toFixed(2)),
      };
    })
    .sort((a, b) => b.spent - a.spent);

  const sortedYears = Array.from(availableYears).sort((a, b) => b - a);

  return withSessionCookies(
    NextResponse.json({
      data: {
        totals: {
          total_balance: Number(totalBalance.toFixed(2)),
          month_income: Number(monthIncome.toFixed(2)),
          month_expense: Number(monthExpense.toFixed(2)),
          month_net: Number((monthIncome - monthExpense).toFixed(2)),
        },
        currency_summaries: currencySummaries,
        selected_currency: selectedCurrency,
        accounts: accountBalances,
        recent_transactions: recentTransactions,
        spending_by_category: spendingByCategory,
        budgets,
        comparisons,
        charts: {
          selected_year: selectedYear,
          selected_month: selectedMonth,
          selected_account_id: selectedAccountId,
          selected_currency: selectedCurrency,
          available_years: sortedYears,
          monthly_cash_flow: monthlyFlow,
          spending_by_category: chartSpendingByCategory,
          expenses_by_account: chartExpensesByAccount,
          category_spending_trend: categorySpendingTrend,
        },
      },
    }),
    session,
  );
}
