import { NextResponse } from 'next/server';

import { investmentError } from '@/lib/finance/investments';
import { parseInvestmentClosePayload, parseUuid } from '@/lib/finance/validation';
import { getErrorMessage, jsonError, readJsonBody } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';

/** Ends a CDT: its money returns to an account or opens another CDT. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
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

  const parsed = parseInvestmentClosePayload(payload);
  if (!parsed.ok) return jsonError(400, 'VALIDATION_ERROR', parsed.message);

  const { error } = await client.database.rpc(parsed.action, { p_id: id, ...parsed.value });
  if (error) {
    const failure = investmentError(error, 'INVESTMENT_CLOSE_FAILED');
    return jsonError(failure.status, failure.code, failure.message);
  }

  return withSessionCookies(NextResponse.json({ success: true }), session);
}

/** Undoes a collection saved by mistake. To undo a renewal, delete the new CDT. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  const { client, session } = auth.ctx;
  const { id } = await params;
  if (!parseUuid(id)) return jsonError(400, 'INVALID_ID', 'The identifier is not valid.');

  const { error } = await client.database.rpc('reopen_investment', { p_id: id });
  if (error) {
    const failure = investmentError(error, 'INVESTMENT_REOPEN_FAILED');
    return jsonError(failure.status, failure.code, failure.message);
  }

  return withSessionCookies(NextResponse.json({ success: true }), session);
}
