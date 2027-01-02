import { NextResponse } from 'next/server';

import { validateAccountDelete } from '@/lib/finance/delete-validation';
import { parseAccountPayload, parseUuid } from '@/lib/finance/validation';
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

  const parsed = parseAccountPayload(payload);
  if (!parsed.ok) return jsonError(400, 'VALIDATION_ERROR', parsed.message);

  const { data: current, error: currentError } = await client.database
    .from('accounts')
    .select('currency')
    .eq('id', id)
    .eq('user_id', session.user.id)
    .maybeSingle();
  if (currentError) return jsonError(500, 'ACCOUNT_READ_FAILED', currentError.message);
  if (!current) return jsonError(404, 'ACCOUNT_NOT_FOUND', 'Account not found.');
  // The amounts already saved are in this currency, so changing it would falsify them.
  if (current.currency !== parsed.value.currency) {
    return jsonError(409, 'ACCOUNT_CURRENCY_LOCKED', 'The currency of an account cannot be changed.');
  }

  if (!parsed.value.is_active) {
    // Recurring expenses would keep charging an account that no longer shows up in the forms.
    const { count, error: recurringError } = await client.database
      .from('recurring_expenses')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', session.user.id)
      .eq('account_id', id)
      .eq('is_active', true);
    if (recurringError) return jsonError(500, 'ACCOUNT_DEPENDENCY_CHECK_FAILED', recurringError.message);
    if (count) return jsonError(409, 'ACCOUNT_HAS_ACTIVE_RECURRING', 'Pause the recurring expenses of this account first.');
  }

  const { data, error } = await client.database
    .from('accounts')
    .update(parsed.value)
    .eq('id', id)
    .eq('user_id', session.user.id)
    .select('id, name, type, initial_balance, currency, is_active, created_at, updated_at')
    .single();

  if (error || !data) {
    return jsonError(404, 'ACCOUNT_UPDATE_FAILED', error?.message ?? 'Could not update account.');
  }

  return withSessionCookies(
    NextResponse.json({ data: { ...data, initial_balance: Number(data.initial_balance) } }),
    session,
  );
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  const { client, session } = auth.ctx;
  const { id } = await params;
  if (!parseUuid(id)) return jsonError(400, 'INVALID_ID', 'The identifier is not valid.');

  const validation = await validateAccountDelete(client, session.user.id, id);
  if (!validation.ok) {
    return jsonError(validation.status, validation.code, validation.message, validation.nextActions);
  }

  const { error } = await client.database.from('accounts').delete().eq('id', id).eq('user_id', session.user.id);

  if (error) {
    return jsonError(500, 'ACCOUNT_DELETE_FAILED', error.message);
  }

  return withSessionCookies(NextResponse.json({ success: true }), session);
}
