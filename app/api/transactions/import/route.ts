import { NextResponse } from 'next/server';

import { MAX_DESCRIPTION_LENGTH, parseIsoDate, parseAmount } from '@/lib/finance/validation';
import { categoryNames } from '@/lib/i18n/category-names';
import { readAllRows } from '@/lib/finance/movements';
import { parseTransactionCsv } from '@/lib/finance/transaction-csv';
import { jsonError, readJsonBody } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';

const MAX_IMPORT_ROWS = 500;
const MAX_EXISTING_ROWS_FOR_DUPLICATE_SCAN = 10000;

type ImportRequest = { csv?: unknown; action?: unknown };
type ResolvedRow = {
  line: number;
  payload?: Record<string, unknown>;
  values: Record<string, string>;
  errors: string[];
  duplicate: boolean;
};

function normalizedName(value: string) {
  return value.trim().toLocaleLowerCase('en');
}

function duplicateKey(row: Record<string, unknown>) {
  return [row.account_id, row.transfer_account_id ?? '', row.category_id ?? '', row.type, row.transaction_date,
    Number(row.amount).toFixed(2), row.transfer_amount === null ? '' : Number(row.transfer_amount).toFixed(2),
    String(row.description ?? '').trim().toLocaleLowerCase('en')].join('|');
}

function strictCsvAmount(value: string) {
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(value.trim())) return null;
  return parseAmount(value.trim());
}

export async function POST(request: Request) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;
  const { client, session } = auth.ctx;

  let body: ImportRequest;
  try {
    body = await readJsonBody<ImportRequest>(request);
  } catch {
    return jsonError(400, 'INVALID_CSV_IMPORT', 'Upload a CSV file that uses the Monity template.');
  }
  if (typeof body.csv !== 'string' || body.csv.length > 1_000_000) {
    return jsonError(400, 'INVALID_CSV_IMPORT', 'The CSV file is missing or exceeds the size limit.');
  }
  const action = body.action === 'commit' ? 'commit' : 'preview';
  const parsed = parseTransactionCsv(body.csv);
  if (!parsed.ok) return jsonError(400, 'INVALID_CSV_FORMAT', `CSV format error: ${parsed.error}.`);
  if (parsed.rows.length === 0) return jsonError(400, 'EMPTY_CSV_IMPORT', 'The CSV template contains no transaction rows.');
  if (parsed.rows.length > MAX_IMPORT_ROWS) {
    return jsonError(400, 'CSV_ROW_LIMIT_EXCEEDED', `Import no more than ${MAX_IMPORT_ROWS} rows at a time.`);
  }

  const [accountsRes, categoriesRes] = await Promise.all([
    client.database.from('accounts').select('id, name, currency').eq('user_id', session.user.id),
    client.database
      .from('categories')
      .select('id, name, type, is_system')
      .or(`user_id.eq.${session.user.id},user_id.is.null`),
  ]);
  if (accountsRes.error || categoriesRes.error) {
    return jsonError(500, 'CSV_LOOKUP_FAILED', 'Could not load accounts and categories for this import.');
  }
  const accounts = accountsRes.data ?? [];
  const categories = categoriesRes.data ?? [];
  const accountsByName = new Map<string, typeof accounts>();
  for (const account of accounts) {
    const key = normalizedName(account.name);
    accountsByName.set(key, [...(accountsByName.get(key) ?? []), account]);
  }
  const categoriesByTypeAndName = new Map<string, typeof categories>();
  for (const category of categories) {
    const key = `${category.type}:${normalizedName(category.name)}`;
    categoriesByTypeAndName.set(key, [...(categoriesByTypeAndName.get(key) ?? []), category]);
  }
  // Built-in categories also answer to their Spanish name, unless a personal category already uses it.
  for (const category of categories) {
    for (const name of categoryNames(category)) {
      const key = `${category.type}:${normalizedName(name)}`;
      if (!categoriesByTypeAndName.has(key)) categoriesByTypeAndName.set(key, [category]);
    }
  }

  const resolved: ResolvedRow[] = parsed.rows.map((row) => {
    const errors: string[] = [];
    const type = row.type.trim();
    if (row.columnCount !== 8) errors.push('invalid_column_count');
    if (!['income', 'expense', 'transfer', 'adjustment'].includes(type)) errors.push('invalid_type');
    const date = parseIsoDate(row.date.trim());
    if (!date) errors.push('invalid_date');
    const amount = strictCsvAmount(row.amount);
    if (amount === null || amount === 0 || (type !== 'adjustment' && amount < 0)) errors.push('invalid_amount');
    if (row.description.trim().length > MAX_DESCRIPTION_LENGTH) errors.push('description_too_long');
    if (type === 'adjustment' && !row.description.trim()) errors.push('missing_adjustment_reason');
    if (type === 'adjustment' && (row.category.trim() || row.destinationAccount.trim() || row.destinationAmount.trim())) {
      errors.push('unexpected_transfer_fields');
    }

    const sourceMatches = accountsByName.get(normalizedName(row.account)) ?? [];
    if (sourceMatches.length !== 1) errors.push(sourceMatches.length ? 'ambiguous_account' : 'unknown_account');
    const source = sourceMatches[0];

    let categoryId: string | null = null;
    if (type === 'income' || type === 'expense') {
      const categoryMatches = categoriesByTypeAndName.get(`${type}:${normalizedName(row.category)}`) ?? [];
      if (categoryMatches.length !== 1) errors.push(categoryMatches.length ? 'ambiguous_category' : 'unknown_category');
      categoryId = categoryMatches[0]?.id ?? null;
      if (row.destinationAccount.trim() || row.destinationAmount.trim()) errors.push('unexpected_transfer_fields');
    } else if (type === 'transfer' && row.category.trim()) {
      errors.push('transfer_category_not_allowed');
    }

    let destination: (typeof accounts)[number] | null = null;
    let receivedAmount: number | null = null;
    if (type === 'transfer') {
      const destinationMatches = accountsByName.get(normalizedName(row.destinationAccount)) ?? [];
      if (destinationMatches.length !== 1) errors.push(destinationMatches.length ? 'ambiguous_destination_account' : 'unknown_destination_account');
      destination = destinationMatches[0] ?? null;
      if (source && destination && source.id === destination.id) errors.push('same_transfer_account');
      receivedAmount = strictCsvAmount(row.destinationAmount);
      if (receivedAmount === null || receivedAmount <= 0) errors.push('invalid_destination_amount');
      if (source && destination && source.currency === destination.currency && receivedAmount !== amount) {
        errors.push('same_currency_amount_mismatch');
      }
    }

    const payload = errors.length === 0 && source && date && amount !== null
      ? {
          account_id: source.id,
          category_id: categoryId,
          type,
          amount,
          transfer_account_id: type === 'transfer' ? destination?.id ?? null : null,
          transfer_amount: type === 'transfer' ? receivedAmount : null,
          exchange_rate: type === 'transfer' && receivedAmount !== null ? Number((receivedAmount / amount).toFixed(8)) : null,
          transfer_source_currency: type === 'transfer' ? source.currency : null,
          transfer_destination_currency: type === 'transfer' ? destination?.currency ?? null : null,
          description: row.description.trim() || null,
          transaction_date: date,
        }
      : undefined;
    return {
      line: row.line,
      payload,
      errors,
      duplicate: false,
      values: {
        date: row.date,
        type: row.type,
        account: row.account,
        category: row.category,
        amount: row.amount,
        description: row.description,
        destination_account: row.destinationAccount,
        destination_amount: row.destinationAmount,
      },
    };
  });

  const validRows = resolved.filter((row) => row.payload);
  const duplicateKeys = new Set<string>();
  const startDate = validRows.map((row) => String(row.payload?.transaction_date)).sort()[0];
  const endDate = validRows.map((row) => String(row.payload?.transaction_date)).sort().at(-1);
  let existingTransactions: Array<Record<string, unknown>> = [];
  if (startDate && endDate) {
    const { data, error } = await readAllRows<Record<string, unknown>>((from, to) =>
      client.database
        .from('transactions')
        .select('account_id, category_id, transfer_account_id, transfer_amount, type, amount, description, transaction_date')
        .eq('user_id', session.user.id)
        .gte('transaction_date', startDate)
        .lte('transaction_date', endDate)
        .order('id')
        .range(from, to),
    );
    if (error) return jsonError(500, 'CSV_DUPLICATE_SCAN_FAILED', 'Could not check for duplicate transactions.');
    existingTransactions = data ?? [];
    if (existingTransactions.length > MAX_EXISTING_ROWS_FOR_DUPLICATE_SCAN) {
      return jsonError(400, 'CSV_DUPLICATE_SCAN_TOO_LARGE', 'Narrow the date range and import a smaller file.');
    }
    existingTransactions.forEach((row) => duplicateKeys.add(duplicateKey(row)));
  }

  for (const row of resolved) {
    if (!row.payload) continue;
    const key = duplicateKey(row.payload);
    if (duplicateKeys.has(key)) {
      row.duplicate = true;
      row.payload = undefined;
    } else {
      duplicateKeys.add(key);
    }
  }

  const accepted = resolved.filter((row) => row.payload && !row.duplicate);
  if (action === 'commit') {
    if (resolved.some((row) => row.errors.length > 0)) {
      return jsonError(400, 'CSV_HAS_INVALID_ROWS', 'Correct every invalid row before importing the file.');
    }
    if (accepted.length === 0) {
      return jsonError(400, 'CSV_NO_NEW_ROWS', 'This file contains no new transactions to import.');
    }
    const { error } = await client.database
      .from('transactions')
      .insert(accepted.map((row) => ({ user_id: session.user.id, ...row.payload })));
    if (error) return jsonError(500, 'CSV_IMPORT_FAILED', 'No transactions were imported. Please review the file and try again.');
  }

  return withSessionCookies(
    NextResponse.json({
      data: {
        action,
        total: resolved.length,
        valid: resolved.filter((row) => row.payload || row.duplicate).length,
        invalid: resolved.filter((row) => row.errors.length > 0).length,
        duplicates: resolved.filter((row) => row.duplicate).length,
        imported: action === 'commit' ? accepted.length : 0,
        rows: resolved.map(({ line, values, errors, duplicate }) => ({ line, values, errors, duplicate })),
      },
    }),
    session,
  );
}
