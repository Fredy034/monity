import { NextResponse } from 'next/server';

import { investmentError } from '@/lib/finance/investments';
import { parseInvestmentPayload, parseUuid } from '@/lib/finance/validation';
import { getErrorMessage, jsonError, readJsonBody } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';

/** Corrects an active CDT and its opening movement. A renewed one only changes its rate, its term and how it pays. */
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

  const parsed = parseInvestmentPayload(payload);
  if (!parsed.ok) return jsonError(400, 'VALIDATION_ERROR', parsed.message);

  const { error } = await client.database.rpc('save_investment', { p_id: id, ...parsed.value });
  if (error) {
    const failure = investmentError(error, 'INVESTMENT_UPDATE_FAILED');
    return jsonError(failure.status, failure.code, failure.message);
  }

  return withSessionCookies(NextResponse.json({ data: { id } }), session);
}

/** Deletes a CDT with its movements. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  const { client, session } = auth.ctx;
  const { id } = await params;
  if (!parseUuid(id)) return jsonError(400, 'INVALID_ID', 'The identifier is not valid.');

  const { error } = await client.database.rpc('delete_investment', { p_id: id });
  if (error) {
    const failure = investmentError(error, 'INVESTMENT_DELETE_FAILED');
    return jsonError(failure.status, failure.code, failure.message);
  }

  return withSessionCookies(NextResponse.json({ success: true }), session);
}
