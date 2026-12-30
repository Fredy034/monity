import { signedAmount, type TransactionType } from './validation.ts';

type FinanceClient = ReturnType<(typeof import('@/lib/insforge/client'))['createServerInsForgeClient']>;

/** The total of one month for the same account, category and type. transaction_date is the first day of the month. */
export type MonthlyMovement = {
  transaction_date: string;
  account_id: string;
  category_id: string | null;
  type: TransactionType;
  amount: number;
  transfer_account_id: string | null;
  transfer_amount: number | null;
  transfer_source_currency: string | null;
  transfer_destination_currency: string | null;
};

type MovementRow = Omit<MonthlyMovement, 'amount' | 'transfer_amount'> & {
  amount: number | string;
  transfer_amount: number | string | null;
};

const ROWS_PER_REQUEST = 1000;
/** PostgREST answers with this code when a function does not exist. */
const FUNCTION_NOT_FOUND = 'PGRST202';

type PageResult<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/**
 * Reads every row. Supabase cuts each response, by default at 1,000 rows, without an error.
 * The query needs a stable order. It continues from the rows received, so a lower limit also works.
 */
export async function readAllRows<T>(readPage: (from: number, to: number) => PageResult<T>) {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await readPage(rows.length, rows.length + ROWS_PER_REQUEST - 1);
    if (error) return { data: null, error };
    if (!data?.length) return { data: rows, error: null };
    rows.push(...data);
  }
}

/** Groups rows as migration 009 does. */
export function groupByMonth(rows: MovementRow[]): MonthlyMovement[] {
  const groups = new Map<string, MonthlyMovement>();
  for (const row of rows) {
    const month = `${row.transaction_date.slice(0, 7)}-01`;
    const key = [
      month,
      row.account_id,
      row.category_id,
      row.type,
      row.transfer_account_id,
      row.transfer_source_currency,
      row.transfer_destination_currency,
    ].join('|');
    const group = groups.get(key);
    if (group) {
      group.amount += Number(row.amount);
      if (row.transfer_amount !== null)
        group.transfer_amount = (group.transfer_amount ?? 0) + Number(row.transfer_amount);
    } else {
      groups.set(key, {
        ...row,
        transaction_date: month,
        amount: Number(row.amount),
        transfer_amount: row.transfer_amount === null ? null : Number(row.transfer_amount),
      });
    }
  }
  return [...groups.values()];
}

/**
 * Totals of every movement of the person. Without migration 009 it reads the rows in pages,
 * which is slower but gives the same result, so the app can be published before the migration.
 */
export async function loadMonthlyMovements(client: FinanceClient, userId: string) {
  const grouped = await client.database.rpc('finance_monthly_movements');
  if (!grouped.error) return { data: groupByMonth((grouped.data ?? []) as MovementRow[]), error: null };
  if (grouped.error.code !== FUNCTION_NOT_FOUND) return { data: null, error: grouped.error };

  const { data, error } = await readAllRows<MovementRow>((from, to) =>
    client.database
      .from('transactions')
      .select(
        'transaction_date, account_id, category_id, type, amount, transfer_account_id, transfer_amount, transfer_source_currency, transfer_destination_currency',
      )
      .eq('user_id', userId)
      .order('id')
      .range(from, to),
  );
  return data ? { data: groupByMonth(data), error: null } : { data: null, error };
}

/** What each account gained or lost, transfers included. */
export function movementByAccount(movements: MonthlyMovement[]) {
  const totals = new Map<string, number>();
  const add = (accountId: string, amount: number) => totals.set(accountId, (totals.get(accountId) ?? 0) + amount);
  for (const movement of movements) {
    if (movement.type === 'transfer') {
      add(movement.account_id, -movement.amount);
      if (movement.transfer_account_id) add(movement.transfer_account_id, movement.transfer_amount ?? 0);
    } else {
      add(movement.account_id, signedAmount(movement.type, movement.amount));
    }
  }
  return totals;
}

/** Expenses of a month in one category, counting only the accounts that use the currency. */
export function categorySpending(
  movements: MonthlyMovement[],
  accounts: Array<{ id: string; currency: string }>,
  target: { categoryId: string; month: string; currency: string },
) {
  const accountIds = new Set(accounts.filter((item) => item.currency === target.currency).map((item) => item.id));
  const total = movements
    .filter(
      (item) =>
        item.type === 'expense' &&
        item.category_id === target.categoryId &&
        item.transaction_date === target.month &&
        accountIds.has(item.account_id),
    )
    .reduce((sum, item) => sum + item.amount, 0);
  return Number(total.toFixed(2));
}
