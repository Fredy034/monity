import { NextResponse } from 'next/server';

import { validateTransactionDelete } from '@/lib/finance/delete-validation';
import { parseTransactionPayload, parseUuid } from '@/lib/finance/validation';
import { verifyTransactionReferences } from '@/lib/finance/transaction-references';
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

  const parsed = parseTransactionPayload(payload);
  if (!parsed.ok) return jsonError(400, 'VALIDATION_ERROR', parsed.message);

  const refs = await verifyTransactionReferences(client, session.user.id, parsed.value);
  if (refs.error) return jsonError(500, 'REFERENCE_CHECK_FAILED', refs.error.message);
  if (!refs.accountExists) return jsonError(400, 'INVALID_ACCOUNT', 'The selected account does not belong to you.');
  if (!refs.transferAccountExists) return jsonError(400, 'INVALID_TRANSFER_ACCOUNT', 'The destination account does not belong to you.');
  if (parsed.value.category_id && (!refs.categoryExists || !refs.categoryMatchesType)) {
    return jsonError(400, 'INVALID_CATEGORY', 'The selected category is not available.');
  }
  if (parsed.value.type === 'transfer' && refs.sourceCurrency === refs.destinationCurrency &&
      parsed.value.amount !== parsed.value.transfer_amount) {
    return jsonError(400, 'TRANSFER_AMOUNT_MISMATCH', 'Same-currency transfers must use the same source and destination amount.');
  }

  const { data: current, error: currentError } = await client.database
    .from('transactions')
    .select('investment_id')
    .eq('id', id)
    .eq('user_id', session.user.id)
    .maybeSingle();
  if (currentError) return jsonError(500, 'TRANSACTION_READ_FAILED', currentError.message);
  // It would no longer match its CDT.
  if (current?.investment_id) {
    return jsonError(409, 'TRANSACTION_FROM_INVESTMENT', 'This transaction belongs to an investment.');
  }

  const exchangeRate = parsed.value.type === 'transfer'
    ? Number((parsed.value.transfer_amount! / parsed.value.amount).toFixed(8))
    : null;

  const { data, error } = await client.database
    .from('transactions')
    .update({
      ...parsed.value,
      exchange_rate: exchangeRate,
      transfer_source_currency: parsed.value.type === 'transfer' ? refs.sourceCurrency : null,
      transfer_destination_currency: parsed.value.type === 'transfer' ? refs.destinationCurrency : null,
    })
    .eq('id', id)
    .eq('user_id', session.user.id)
    .select('id, account_id, category_id, transfer_account_id, transfer_amount, exchange_rate, transfer_source_currency, transfer_destination_currency, type, amount, description, transaction_date, created_at, updated_at')
    .single();

  if (error || !data) {
    return jsonError(404, 'TRANSACTION_UPDATE_FAILED', error?.message ?? 'Could not update transaction.');
  }

  return withSessionCookies(NextResponse.json({ data: {
    ...data,
    amount: Number(data.amount),
    transfer_amount: data.transfer_amount === null ? null : Number(data.transfer_amount),
    exchange_rate: data.exchange_rate === null ? null : Number(data.exchange_rate),
  } }), session);
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  const { client, session } = auth.ctx;
  const { id } = await params;
  if (!parseUuid(id)) return jsonError(400, 'INVALID_ID', 'The identifier is not valid.');

  const validation = await validateTransactionDelete(client, session.user.id, id);
  if (!validation.ok) {
    return jsonError(validation.status, validation.code, validation.message, validation.nextActions);
  }

  const { error } = await client.database.from('transactions').delete().eq('id', id).eq('user_id', session.user.id);

  if (error) {
    return jsonError(500, 'TRANSACTION_DELETE_FAILED', error.message);
  }

  return withSessionCookies(NextResponse.json({ success: true }), session);
}
