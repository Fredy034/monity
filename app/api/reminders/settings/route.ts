import { NextResponse } from 'next/server';

import { DEFAULT_FINANCE_REMINDER_SETTINGS, type FinanceReminderSettings } from '@/lib/finance/reminders';
import { getErrorMessage, jsonError, readJsonBody } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';

function parseSettings(value: unknown): FinanceReminderSettings | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.recurring_enabled !== 'boolean' || typeof row.budget_enabled !== 'boolean') return null;
  if (![1, 3, 7, 14].includes(Number(row.recurring_lead_days))) return null;
  if (!Array.isArray(row.budget_thresholds) || row.budget_thresholds.length > 3) return null;
  const thresholds = [...new Set(row.budget_thresholds.map(Number))].sort((a, b) => a - b);
  if (thresholds.some((item) => ![80, 90, 100].includes(item))) return null;
  return {
    recurring_enabled: row.recurring_enabled,
    recurring_lead_days: Number(row.recurring_lead_days) as FinanceReminderSettings['recurring_lead_days'],
    budget_enabled: row.budget_enabled,
    budget_thresholds: thresholds as FinanceReminderSettings['budget_thresholds'],
  };
}

export async function GET() {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;
  const { client, session } = auth.ctx;
  const { data, error } = await client.database.from('finance_reminder_settings')
    .select('recurring_enabled, recurring_lead_days, budget_enabled, budget_thresholds')
    .eq('user_id', session.user.id).maybeSingle();
  if (error) return jsonError(500, 'REMINDER_SETTINGS_READ_FAILED', error.message);
  return withSessionCookies(NextResponse.json({ data: data ?? DEFAULT_FINANCE_REMINDER_SETTINGS }), session);
}

export async function PUT(request: Request) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;
  const { client, session } = auth.ctx;
  let payload: unknown;
  try { payload = await readJsonBody(request); }
  catch (error) { return jsonError(400, 'BAD_REQUEST', getErrorMessage(error, 'Invalid request body.')); }
  const settings = parseSettings(payload);
  if (!settings) return jsonError(400, 'INVALID_REMINDER_SETTINGS', 'Reminder settings are invalid.');
  const { data, error } = await client.database.from('finance_reminder_settings')
    .upsert([{ user_id: session.user.id, ...settings }], { onConflict: 'user_id' })
    .select('recurring_enabled, recurring_lead_days, budget_enabled, budget_thresholds').single();
  if (error || !data) return jsonError(500, 'REMINDER_SETTINGS_SAVE_FAILED', error?.message ?? 'Could not save reminder settings.');
  return withSessionCookies(NextResponse.json({ data }), session);
}
