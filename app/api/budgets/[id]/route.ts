import { NextResponse } from 'next/server';

import { validateBudgetDelete } from '@/lib/finance/delete-validation';
import { parseBudgetPayload, parseUuid } from '@/lib/finance/validation';
import { getErrorMessage, jsonError, readJsonBody } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  const { client, session } = auth.ctx;
  const { id } = await params;
  if (!parseUuid(id)) return jsonError(400, 'INVALID_ID', 'The identifier is not valid.');

  let payload: unknown;
  try {
    payload = await readJsonBody(request);
  } catch (error) {
    return jsonError(400, 'BAD_REQUEST', getErrorMessage(error, 'Invalid request body.'));
  }

  const parsed = parseBudgetPayload(payload);
  if (!parsed.ok) return jsonError(400, 'VALIDATION_ERROR', parsed.message);

  const { data: accountCurrency } = await client.database
    .from('accounts')
    .select('id')
    .eq('user_id', session.user.id)
    .eq('currency', parsed.value.currency)
    .limit(1)
    .maybeSingle();
  if (!accountCurrency) return jsonError(400, 'INVALID_CURRENCY', 'Budget currency must match one of your accounts.');

  const { data, error } = await client.database
    .from('budgets')
    .update(parsed.value)
    .eq('id', id)
    .eq('user_id', session.user.id)
    .select('id, category_id, period_month, limit_amount, currency, created_at, updated_at')
    .single();

  if (error || !data) {
    return jsonError(404, 'BUDGET_UPDATE_FAILED', error?.message ?? 'Could not update budget.');
  }

  return withSessionCookies(NextResponse.json({ data: { ...data, limit_amount: Number(data.limit_amount) } }), session);
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  const { client, session } = auth.ctx;
  const { id } = await params;
  if (!parseUuid(id)) return jsonError(400, 'INVALID_ID', 'The identifier is not valid.');

  const validation = await validateBudgetDelete(client, session.user.id, id);
  if (!validation.ok) {
    return jsonError(validation.status, validation.code, validation.message, validation.nextActions);
  }

  const { error } = await client.database.from('budgets').delete().eq('id', id).eq('user_id', session.user.id);

  if (error) {
    return jsonError(500, 'BUDGET_DELETE_FAILED', error.message);
  }

  return withSessionCookies(NextResponse.json({ success: true }), session);
}
