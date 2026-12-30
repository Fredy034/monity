import { NextResponse } from 'next/server';

import { crossedBudgetThresholds, DEFAULT_FINANCE_REMINDER_SETTINGS, daysBetweenDateOnly } from '@/lib/finance/reminders';
import { nextRecurringChargeDate, todayDateOnly } from '@/lib/finance/recurring';
import { jsonError } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';

export async function GET() {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;
  const { client, session } = auth.ctx;
  const userId = session.user.id;
  const [settingsRes, recurringRes, historyRes, occurrenceRes, budgetRes, transactionsRes, accountRes, categoryRes, dismissRes] = await Promise.all([
    client.database.from('finance_reminder_settings').select('recurring_enabled, recurring_lead_days, budget_enabled, budget_thresholds').eq('user_id', userId).maybeSingle(),
    client.database.from('recurring_expenses').select('id, name, account_id, category_id, currency, frequency, frequency_effective_from, start_date, is_active, timezone').eq('user_id', userId).eq('is_active', true),
    client.database.from('recurring_expense_amounts').select('recurring_expense_id, amount, effective_from, created_at').eq('user_id', userId).order('effective_from', { ascending: false }).order('created_at', { ascending: false }),
    client.database.from('recurring_expense_occurrences').select('recurring_expense_id, scheduled_date').eq('user_id', userId).order('scheduled_date', { ascending: false }),
    client.database.from('budgets').select('category_id, period_month, limit_amount, currency').eq('user_id', userId),
    client.database.from('transactions').select('category_id, account_id, amount, type, transaction_date').eq('user_id', userId).eq('type', 'expense').gte('transaction_date', `${todayDateOnly('UTC').slice(0, 7)}-01`).lte('transaction_date', todayDateOnly('UTC')),
    client.database.from('accounts').select('id, currency').eq('user_id', userId),
    client.database.from('categories').select('id, name, is_system').or(`user_id.eq.${userId},user_id.is.null`),
    client.database.from('finance_reminder_dismissals').select('reminder_key').eq('user_id', userId),
  ]);
  const error = settingsRes.error ?? recurringRes.error ?? historyRes.error ?? occurrenceRes.error ?? budgetRes.error ?? transactionsRes.error ?? accountRes.error ?? categoryRes.error ?? dismissRes.error;
  if (error) return jsonError(500, 'REMINDERS_READ_FAILED', error.message);
  const settings = settingsRes.data ?? DEFAULT_FINANCE_REMINDER_SETTINGS;
  const accountCurrencies = new Map((accountRes.data ?? []).map((item) => [item.id, item.currency]));
  const categoryById = new Map((categoryRes.data ?? []).map((item) => [item.id, item]));
  const dismissed = new Set((dismissRes.data ?? []).map((item) => item.reminder_key));
  const reminders: Array<Record<string, unknown>> = [];
  const today = todayDateOnly('UTC');
  const occurrencesByRecurring = new Map<string, string>();
  for (const occurrence of occurrenceRes.data ?? []) if (!occurrencesByRecurring.has(occurrence.recurring_expense_id)) occurrencesByRecurring.set(occurrence.recurring_expense_id, occurrence.scheduled_date);
  const historyByRecurring = new Map<string, Array<{ amount: number | string; effective_from: string }>>();
  for (const row of historyRes.data ?? []) historyByRecurring.set(row.recurring_expense_id, [...(historyByRecurring.get(row.recurring_expense_id) ?? []), row]);
  if (settings.recurring_enabled) for (const item of recurringRes.data ?? []) {
    const localToday = todayDateOnly(item.timezone);
    const last = occurrencesByRecurring.get(item.id);
    const previousDay = new Date(`${localToday}T00:00:00.000Z`);
    previousDay.setUTCDate(previousDay.getUTCDate() - 1);
    const yesterday = previousDay.toISOString().slice(0, 10);
    const effectivePreviousDay = new Date(`${item.frequency_effective_from}T00:00:00.000Z`);
    effectivePreviousDay.setUTCDate(effectivePreviousDay.getUTCDate() - 1);
    const reference = [last ?? yesterday, yesterday, effectivePreviousDay.toISOString().slice(0, 10)].sort().at(-1) ?? yesterday;
    const dueDate = nextRecurringChargeDate(item.start_date, reference, item.frequency);
    const daysUntil = daysBetweenDateOnly(localToday, dueDate);
    if (daysUntil === null || daysUntil < 0 || daysUntil > settings.recurring_lead_days || dueDate < item.frequency_effective_from) continue;
    const amount = (historyByRecurring.get(item.id) ?? []).find((row) => row.effective_from <= dueDate)?.amount;
    if (amount === undefined) continue;
    const key = `recurring:${item.id}:${dueDate}`;
    if (!dismissed.has(key)) reminders.push({ key, kind: 'recurring', date: dueDate, name: item.name, currency: item.currency, amount: Number(amount) });
  }
  if (settings.budget_enabled) {
    const currentMonth = `${today.slice(0, 7)}-01`;
    const spentByCategoryCurrency = new Map<string, number>();
    for (const transaction of transactionsRes.data ?? []) {
      const currency = accountCurrencies.get(transaction.account_id);
      if (!currency || transaction.transaction_date < currentMonth) continue;
      const key = `${transaction.category_id}:${currency}`;
      spentByCategoryCurrency.set(key, (spentByCategoryCurrency.get(key) ?? 0) + Number(transaction.amount));
    }
    for (const budget of budgetRes.data ?? []) {
      if (budget.period_month !== currentMonth) continue;
      const amount = Number(budget.limit_amount);
      const spent = spentByCategoryCurrency.get(`${budget.category_id}:${budget.currency}`) ?? 0;
      // Only the highest threshold: reaching 100% also means that 80% was passed.
      const threshold = crossedBudgetThresholds(spent, amount, settings.budget_thresholds).at(-1);
      if (threshold === undefined) continue;
      const key = `budget:${budget.category_id}:${budget.period_month}:${budget.currency}:${threshold}`;
      const category = categoryById.get(budget.category_id);
      if (!dismissed.has(key)) reminders.push({ key, kind: 'budget', date: currentMonth, name: category?.name ?? '', is_system: Boolean(category?.is_system), currency: budget.currency, amount: spent, percent: Math.floor((spent / amount) * 100) });
    }
  }
  reminders.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return withSessionCookies(NextResponse.json({ data: reminders, settings }), session);
}
