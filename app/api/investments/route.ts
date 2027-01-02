import { NextResponse } from 'next/server';

import { investmentError } from '@/lib/finance/investments';
import { readAllRows } from '@/lib/finance/movements';
import { parseInvestmentPayload } from '@/lib/finance/validation';
import { getErrorMessage, jsonError, readJsonBody } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';

export async function GET() {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  const { client, session } = auth.ctx;
  const [investments, accounts, payouts] = await Promise.all([
    readAllRows((from, to) =>
      client.database
        .from('investments')
        .select(
          'id, account_id, principal, contributed, annual_rate, nominal_rate, start_date, term_months, maturity_date, is_deducted, payout, status, final_amount, closed_on, renewed_from_id',
        )
        .eq('user_id', session.user.id)
        .order('maturity_date')
        .order('id')
        .range(from, to),
    ),
    client.database.from('accounts').select('id, name, currency').eq('user_id', session.user.id),
    readAllRows((from, to) =>
      client.database
        .from('transactions')
        .select('id, investment_id, amount')
        .eq('user_id', session.user.id)
        .not('payout_number', 'is', null)
        .order('id')
        .range(from, to),
    ),
  ]);
  const error = investments.error ?? accounts.error ?? payouts.error;
  if (error) return jsonError(500, 'INVESTMENTS_READ_FAILED', error.message);

  const accountById = new Map((accounts.data ?? []).map((item) => [item.id, item]));
  const paidById = new Map<string, { count: number; total: number }>();
  for (const item of payouts.data ?? []) {
    const paid = paidById.get(item.investment_id) ?? { count: 0, total: 0 };
    paidById.set(item.investment_id, { count: paid.count + 1, total: paid.total + Number(item.amount) });
  }
  const data = (investments.data ?? []).map((item) => ({
    ...item,
    account_name: accountById.get(item.account_id)?.name ?? '',
    currency: accountById.get(item.account_id)?.currency ?? 'USD',
    principal: Number(item.principal),
    contributed: Number(item.contributed),
    annual_rate: Number(item.annual_rate),
    nominal_rate: item.nominal_rate === null ? null : Number(item.nominal_rate),
    payouts_count: paidById.get(item.id)?.count ?? 0,
    payouts_total: Number((paidById.get(item.id)?.total ?? 0).toFixed(2)),
    final_amount: item.final_amount === null ? null : Number(item.final_amount),
  }));

  return withSessionCookies(NextResponse.json({ data }), session);
}

export async function POST(request: Request) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  const { client, session } = auth.ctx;

  let payload: unknown;
  try {
    payload = await readJsonBody(request);
  } catch (error) {
    return jsonError(400, 'BAD_REQUEST', getErrorMessage(error, 'Invalid request body.'));
  }

  const parsed = parseInvestmentPayload(payload);
  if (!parsed.ok) return jsonError(400, 'VALIDATION_ERROR', parsed.message);

  const { data, error } = await client.database.rpc('save_investment', { p_id: null, ...parsed.value });
  if (error) {
    const failure = investmentError(error, 'INVESTMENT_CREATE_FAILED');
    return jsonError(failure.status, failure.code, failure.message);
  }

  return withSessionCookies(NextResponse.json({ data: { id: data } }, { status: 201 }), session);
}
