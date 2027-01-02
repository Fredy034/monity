import { NextResponse } from 'next/server';

import { applyRecurringForUser } from '@/lib/finance/recurring';
import { serializeTransactionCsv, TRANSACTION_CSV_HEADERS } from '@/lib/finance/transaction-csv';
import { parseTransactionFilters } from '@/lib/finance/validation';
import { jsonError } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';

const EXPORT_PAGE_SIZE = 500;

export async function GET(request: Request) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;
  const { client, session } = auth.ctx;

  const generation = await applyRecurringForUser(client, session.user.id);
  if (generation.error) return jsonError(500, 'RECURRING_GENERATION_FAILED', generation.error.message);

  const url = new URL(request.url);
  const filters = parseTransactionFilters(url.searchParams);
  if (!filters) return jsonError(400, 'INVALID_FILTER', 'An account, category or date filter is not valid.');
  const { accountId, categoryId, fromDate, toDate } = filters;
  const type = url.searchParams.get('type');
  const search = url.searchParams.get('search')?.trim();
  const minAmount = Number(url.searchParams.get('minAmount'));
  const maxAmount = Number(url.searchParams.get('maxAmount'));
  if (type && !['income', 'expense', 'transfer', 'adjustment'].includes(type)) {
    return jsonError(400, 'INVALID_FILTER', 'The selected transaction type is not valid.');
  }

  const rows: Array<Record<string, unknown>> = [];
  for (let offset = 0; ; offset += EXPORT_PAGE_SIZE) {
    let query = client.database
      .from('transactions')
      .select('id, account_id, category_id, transfer_account_id, transfer_amount, type, amount, description, transaction_date')
      .eq('user_id', session.user.id)
      .order('transaction_date', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + EXPORT_PAGE_SIZE - 1);
    if (accountId) query = query.eq('account_id', accountId);
    if (categoryId) query = query.eq('category_id', categoryId);
    if (type) query = query.eq('type', type);
    if (fromDate) query = query.gte('transaction_date', fromDate);
    if (toDate) query = query.lte('transaction_date', toDate);
    if (search) query = query.ilike('description', `%${search}%`);
    if (Number.isFinite(minAmount) && url.searchParams.has('minAmount')) query = query.gte('amount', minAmount);
    if (Number.isFinite(maxAmount) && url.searchParams.has('maxAmount')) query = query.lte('amount', maxAmount);

    const { data, error } = await query;
    if (error) return jsonError(500, 'TRANSACTIONS_EXPORT_FAILED', 'Could not export the selected transactions.');
    const page = data ?? [];
    rows.push(...page);
    if (page.length < EXPORT_PAGE_SIZE) break;
  }

  const accountIds = [...new Set(rows.flatMap((row) => [row.account_id, row.transfer_account_id].filter(Boolean) as string[]))];
  const categoryIds = [...new Set(rows.map((row) => row.category_id).filter(Boolean) as string[])];
  const [accountsRes, categoriesRes] = await Promise.all([
    accountIds.length
      ? client.database.from('accounts').select('id, name').eq('user_id', session.user.id).in('id', accountIds)
      : Promise.resolve({ data: [], error: null }),
    categoryIds.length
      ? client.database.from('categories').select('id, name').in('id', categoryIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (accountsRes.error || categoriesRes.error) {
    return jsonError(500, 'TRANSACTION_LOOKUP_FAILED', 'Could not prepare account and category names for export.');
  }
  const accountNames = new Map((accountsRes.data ?? []).map((account) => [account.id, account.name]));
  const categoryNames = new Map((categoriesRes.data ?? []).map((category) => [category.id, category.name]));
  const csvRows = rows.map((row) => ({
    date: row.transaction_date,
    type: row.type,
    account: accountNames.get(String(row.account_id)) ?? '',
    category: row.type === 'transfer' ? '' : categoryNames.get(String(row.category_id)) ?? '',
    amount: Number(row.amount).toFixed(2),
    description: row.description ?? '',
    destination_account: row.type === 'transfer' ? accountNames.get(String(row.transfer_account_id)) ?? '' : '',
    destination_amount: row.type === 'transfer' ? Number(row.transfer_amount).toFixed(2) : '',
  }));
  const csv = serializeTransactionCsv(csvRows as Array<Record<(typeof TRANSACTION_CSV_HEADERS)[number], unknown>>);
  const response = new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="monity-transactions.csv"',
      'Cache-Control': 'no-store',
    },
  });
  return withSessionCookies(response, session);
}
