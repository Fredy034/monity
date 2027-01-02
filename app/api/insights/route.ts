import OpenAI from 'openai';
import { NextResponse } from 'next/server';

import { buildDashboardComparisons } from '@/lib/finance/dashboard-analytics';
import {
  AI_PROVIDER_POLICY,
  buildAiInsightPayload,
  consumeAiInsightQuota,
  containsProhibitedAiFields,
  parseAiInsightResponse,
} from '@/lib/finance/ai-insights';
import { financePeriodDateRange, normalizeFinancePeriod, shiftFinancePeriod } from '@/lib/finance/period';
import { loadMonthlyMovements } from '@/lib/finance/movements';
import { parseUuid } from '@/lib/finance/validation';
import { jsonError, readJsonBody } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';
import { AI_NOTICE_VERSION, hasAccepted, recordAcceptance } from '@/lib/legal/acceptance';

type InsightRequest = { year?: unknown; month?: unknown; accountId?: unknown; currency?: unknown; acceptedNotice?: unknown };

export async function POST(request: Request) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  let body: InsightRequest;
  try {
    body = await readJsonBody<InsightRequest>(request);
  } catch {
    return jsonError(400, 'INVALID_INSIGHT_REQUEST', 'The analysis request is not valid.');
  }

  const fallback = { year: 0, month: 0 };
  const period = normalizeFinancePeriod({ year: Number(body.year), month: Number(body.month) }, fallback);
  if (period.year !== Number(body.year) || period.month !== Number(body.month)) {
    return jsonError(400, 'INVALID_INSIGHT_PERIOD', 'Select a valid month and year.');
  }
  const accountId = parseUuid(body.accountId);
  if (body.accountId !== undefined && !accountId) {
    return jsonError(400, 'INVALID_ACCOUNT_SCOPE', 'The selected account is not valid.');
  }
  const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(currency)) {
    return jsonError(400, 'INVALID_CURRENCY_SCOPE', 'Select a valid currency for the analysis.');
  }

  const { client, session } = auth.ctx;
  const currentRange = financePeriodDateRange(period);
  const comparisonRange = financePeriodDateRange(shiftFinancePeriod(period, -2));

  const [accountsRes, movementsRes, budgetsRes] = await Promise.all([
    client.database.from('accounts').select('id, currency').eq('user_id', session.user.id),
    loadMonthlyMovements(client, session.user.id),
    client.database
      .from('budgets')
      .select('category_id, limit_amount, currency')
      .eq('user_id', session.user.id)
      .eq('period_month', currentRange.fromDate)
      .eq('currency', currency),
  ]);
  const firstError = accountsRes.error ?? movementsRes.error ?? budgetsRes.error;
  if (firstError) return jsonError(500, 'INSIGHT_AGGREGATION_FAILED', 'Could not prepare financial aggregates.');

  const accounts = accountsRes.data ?? [];
  if (accountId && !accounts.some((account) => account.id === accountId && account.currency === currency)) {
    return jsonError(400, 'INVALID_ACCOUNT_SCOPE', 'The selected account does not belong to you.');
  }
  if (!accountId && !accounts.some((account) => account.currency === currency)) {
    return jsonError(400, 'INVALID_CURRENCY_SCOPE', 'The selected currency is not available.');
  }

  const transactions = (movementsRes.data ?? [])
    .filter((transaction) =>
      transaction.transaction_date >= comparisonRange.fromDate &&
      transaction.transaction_date <= currentRange.toDate &&
      (!accountId || transaction.account_id === accountId) &&
      accounts.find((account) => account.id === transaction.account_id)?.currency === currency,
    )
    .map((transaction) => ({
      categoryId: transaction.category_id,
      amount: Number(transaction.amount),
      transactionDate: transaction.transaction_date,
      type: transaction.type as 'income' | 'expense' | 'transfer' | 'adjustment',
    }));
  const currentTransactions = transactions.filter((transaction) =>
    transaction.transactionDate.startsWith(`${period.year}-${String(period.month).padStart(2, '0')}`),
  );
  const comparisons = buildDashboardComparisons({ period, transactions });
  const income = currentTransactions
    .filter((transaction) => transaction.type === 'income')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const expenseTransactions = currentTransactions.filter((transaction) => transaction.type === 'expense');
  const expense = expenseTransactions.reduce((sum, transaction) => sum + transaction.amount, 0);
  const spendingByCategory = new Map<string, number>();
  for (const transaction of expenseTransactions) {
    if (!transaction.categoryId) continue;
    spendingByCategory.set(transaction.categoryId, (spendingByCategory.get(transaction.categoryId) ?? 0) + transaction.amount);
  }
  const categories = Array.from(spendingByCategory.entries()).map(([categoryId, spent]) => ({
    categoryId,
    categoryName: '',
    spent,
    previousMonth: comparisons.categoryPreviousMonth[categoryId] ?? 0,
    recentAverage: comparisons.categoryRecentAverage[categoryId] ?? 0,
  }));
  const budgets = (budgetsRes.data ?? []).map((budget) => {
    const limit = Number(budget.limit_amount);
    const spent = spendingByCategory.get(budget.category_id) ?? 0;
    return {
      categoryId: budget.category_id,
      categoryName: '',
      limit,
      spent,
      utilizationPercent: limit > 0 ? (spent / limit) * 100 : 0,
    };
  });
  const payload = buildAiInsightPayload({
    period,
    currency,
    totals: { income, expense, net: income - expense },
    categories,
    budgets,
  });
  if (containsProhibitedAiFields(payload)) {
    return jsonError(500, 'INSIGHT_PRIVACY_GUARD_FAILED', 'Could not safely prepare the analysis.');
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return jsonError(503, 'AI_NOT_CONFIGURED', 'Deeper analysis is not configured yet.');

  // Nothing leaves Monity until the person has read that a third party receives it.
  if (body.acceptedNotice === true) {
    const { error } = await recordAcceptance(client, session.user.id, 'ai_analysis', AI_NOTICE_VERSION);
    if (error) console.error('Could not save the acceptance of the AI notice:', error.code);
  } else {
    const { accepted } = await hasAccepted(client, session.user.id, 'ai_analysis', AI_NOTICE_VERSION);
    if (!accepted) return jsonError(403, 'AI_NOTICE_REQUIRED', 'Accept the notice about the AI analysis first.');
  }

  const quota = await consumeAiInsightQuota(client, session.user.id);
  if (quota.error) {
    return jsonError(503, 'AI_QUOTA_UNAVAILABLE', 'Could not verify the AI analysis quota.');
  }

  if (!quota.allowed) {
    const retryAfterSeconds = quota.resetAt
      ? Math.max(1, Math.ceil((new Date(quota.resetAt).getTime() - Date.now()) / 1000))
      : 3600;
    return NextResponse.json(
      {
        error: 'AI_QUOTA_EXCEEDED',
        message: 'AI analysis limit reached. Try again after the current hourly window.',
        statusCode: 429,
        resetAt: quota.resetAt,
      },
      { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } },
    );
  }

  try {
    const openai = new OpenAI({ baseURL: 'https://openrouter.ai/api/v1', apiKey });
    const completion = await openai.chat.completions.create({
      model: process.env.OPENROUTER_CHAT_MODEL ?? 'openai/gpt-4o',
      ...AI_PROVIDER_POLICY,
      messages: [
        {
          role: 'system',
          content:
            'You provide concise educational personal-finance guidance from anonymous aggregates. Do not claim to be a professional adviser, invent facts, or request identity or transaction details. Return JSON with summary and up to three observations; each observation must contain title, explanation, and action.',
        },
        { role: 'user', content: JSON.stringify(payload) },
      ],
      response_format: { type: 'json_object' },
      max_completion_tokens: 700,
    });
    const content = completion.choices[0]?.message?.content;
    if (!content) throw new Error('Empty AI response');
    const result = parseAiInsightResponse(JSON.parse(content));
    return withSessionCookies(NextResponse.json({ data: result }), session);
  } catch {
    return jsonError(502, 'AI_ANALYSIS_FAILED', 'The deeper analysis is temporarily unavailable.');
  }
}
