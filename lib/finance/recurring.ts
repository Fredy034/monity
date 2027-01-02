import { createAdminInsForgeClient, type createServerInsForgeClient } from '@/lib/insforge/client';
import type { RecurringFrequency } from './validation';

const DEFAULT_TIME_ZONE = 'UTC';
const DEFAULT_CURRENCY = 'USD';
const FX_PROVIDER = 'frankfurter';
const FX_TIMEOUT_MS = 5000;
const FX_API_BASE_URL = process.env.FX_RATE_API_URL ?? 'https://api.frankfurter.dev';

type ServerInsForgeClient = ReturnType<typeof createServerInsForgeClient>;

export type RecurringExpenseRow = {
  id: string;
  name: string;
  account_id: string;
  category_id: string;
  currency: string;
  frequency: RecurringFrequency;
  start_date: string;
  is_active: boolean;
  timezone: string;
  created_at: string;
  updated_at: string;
};

type ExchangePair = {
  baseCurrency: string;
  quoteCurrency: string;
};

type FxRate = { date?: string; base?: string; quote?: string; rate?: number };

const dateFormatterCache = new Map<string, Intl.DateTimeFormat>();

function normalizeCurrency(value?: string | null) {
  if (!value) return DEFAULT_CURRENCY;
  const normalized = value.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(normalized) ? normalized : DEFAULT_CURRENCY;
}

export function normalizeTimeZone(value?: string | null) {
  if (!value) return DEFAULT_TIME_ZONE;

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date());
    return value;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

function getDateFormatter(timeZone: string) {
  const normalized = normalizeTimeZone(timeZone);
  const cached = dateFormatterCache.get(normalized);
  if (cached) return cached;

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: normalized,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  dateFormatterCache.set(normalized, formatter);
  return formatter;
}

export function formatDateOnlyInTimeZone(date: Date, timeZone: string = DEFAULT_TIME_ZONE) {
  const parts = getDateFormatter(timeZone).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value ?? '1970';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  const day = parts.find((part) => part.type === 'day')?.value ?? '01';

  return `${year}-${month}-${day}`;
}

export function todayDateOnly(timeZone: string = DEFAULT_TIME_ZONE) {
  return formatDateOnlyInTimeZone(new Date(), timeZone);
}

export function currentExecutionTime() {
  return new Date().toISOString();
}

export function monthStart(dateOnly: string) {
  return `${dateOnly.slice(0, 7)}-01`;
}

function daysInMonth(year: number, monthIndexZeroBased: number) {
  return new Date(Date.UTC(year, monthIndexZeroBased + 1, 0)).getUTCDate();
}

function asDateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function addMonths(dateOnly: string, delta: number) {
  const [yearStr, monthStr, dayStr] = dateOnly.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr) - 1;
  const day = Number(dayStr);

  const shiftedMonth = month + delta;
  const nextYear = year + Math.floor(shiftedMonth / 12);
  const nextMonth = ((shiftedMonth % 12) + 12) % 12;
  const nextDay = Math.min(day, daysInMonth(nextYear, nextMonth));

  return asDateOnly(new Date(Date.UTC(nextYear, nextMonth, nextDay)));
}

export function nextMonthlyChargeDate(startDate: string, referenceDate: string) {
  return nextRecurringChargeDate(startDate, referenceDate, 'monthly');
}

export function nextRecurringChargeDate(startDate: string, referenceDate: string, frequency: RecurringFrequency) {
  if (frequency === 'weekly' || frequency === 'biweekly') {
    const stepDays = frequency === 'weekly' ? 7 : 14;
    let candidate = startDate;
    while (candidate <= referenceDate) {
      const date = new Date(`${candidate}T00:00:00.000Z`);
      date.setUTCDate(date.getUTCDate() + stepDays);
      candidate = date.toISOString().slice(0, 10);
    }
    return candidate;
  }

  const monthStep = frequency === 'quarterly' ? 3 : frequency === 'yearly' ? 12 : 1;
  const anchorDay = Number(startDate.slice(8, 10));
  let candidate = startDate;
  while (candidate <= referenceDate) {
    const nextMonth = addMonths(`${candidate.slice(0, 7)}-01`, monthStep);
    const year = Number(nextMonth.slice(0, 4));
    const monthIndex = Number(nextMonth.slice(5, 7)) - 1;
    candidate = `${nextMonth.slice(0, 7)}-${String(Math.min(anchorDay, daysInMonth(year, monthIndex))).padStart(2, '0')}`;
  }
  return candidate;
}

async function fetchRate({ baseCurrency, quoteCurrency }: ExchangePair) {
  const url = new URL('/v2/rates', FX_API_BASE_URL);
  url.searchParams.set('base', baseCurrency);
  url.searchParams.set('quotes', quoteCurrency);

  const response = await fetch(url, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(FX_TIMEOUT_MS),
  });
  const rows = response.ok ? ((await response.json()) as FxRate[]) : [];
  const row = Array.isArray(rows) ? rows.find((item) => item.quote === quoteCurrency) : undefined;

  if (!row || typeof row.rate !== 'number' || !Number.isFinite(row.rate) || row.rate <= 0) {
    throw new Error(`Missing exchange rate for ${baseCurrency} to ${quoteCurrency}.`);
  }

  return { rate: row.rate, rateDate: row.date ?? todayDateOnly('UTC') };
}

/** Stores today's rate of each pair. A pair that fails does not stop the others. */
export async function syncExchangeRates(pairs: ExchangePair[]) {
  const unique = new Map<string, ExchangePair>();
  for (const pair of pairs) {
    const baseCurrency = normalizeCurrency(pair.baseCurrency);
    const quoteCurrency = normalizeCurrency(pair.quoteCurrency);
    if (baseCurrency !== quoteCurrency) unique.set(`${baseCurrency}:${quoteCurrency}`, { baseCurrency, quoteCurrency });
  }

  const failed: ExchangePair[] = [];
  await Promise.all(
    [...unique.values()].map(async (pair) => {
      try {
        const { rate, rateDate } = await fetchRate(pair);
        const { error } = await createAdminInsForgeClient().database.from('exchange_rates').upsert(
          [
            {
              base_currency: pair.baseCurrency,
              quote_currency: pair.quoteCurrency,
              rate,
              rate_date: rateDate,
              provider: FX_PROVIDER,
            },
          ],
          { onConflict: 'base_currency,quote_currency,rate_date' },
        );
        if (error) throw new Error(error.message);
      } catch {
        failed.push(pair);
      }
    }),
  );
  return { failed };
}

/** For a change that needs the rate right now, such as creating an expense in another currency. */
export async function ensureExchangeRatesAvailable(pairs: ExchangePair[]) {
  const { failed } = await syncExchangeRates(pairs);
  return { error: failed.length > 0 ? new Error('The exchange rate is not available.') : null };
}

/** Failed pairs without any earlier rate: their charges wait until one exists. */
async function findPairsWithoutRate(pairs: ExchangePair[]) {
  const missing = new Set<string>();
  for (const pair of pairs) {
    const { data, error } = await createAdminInsForgeClient()
      .database.from('exchange_rates')
      .select('rate_date')
      .eq('base_currency', pair.baseCurrency)
      .eq('quote_currency', pair.quoteCurrency)
      .limit(1);
    if (!error && data?.length === 0) missing.add(`${pair.baseCurrency}:${pair.quoteCurrency}`);
  }
  return missing;
}

async function syncRecurringExchangeRates(client: ServerInsForgeClient, options: { userId?: string } = {}) {
  let recurringQuery = client.database.from('recurring_expenses').select('account_id, currency').eq('is_active', true);
  if (options.userId) {
    recurringQuery = recurringQuery.eq('user_id', options.userId);
  }

  const { data: recurringRows, error: recurringError } = await recurringQuery;
  if (recurringError) {
    return { error: new Error(recurringError.message), failed: [], pendingAccounts: [] };
  }

  const accountIds = [...new Set((recurringRows ?? []).map((row) => row.account_id).filter(Boolean))];
  if (accountIds.length === 0) {
    return { error: null, failed: [], pendingAccounts: [] };
  }

  const { data: accountRows, error: accountError } = await client.database
    .from('accounts')
    .select('id, currency')
    .in('id', accountIds);

  if (accountError) {
    return { error: new Error(accountError.message), failed: [], pendingAccounts: [] };
  }

  const accountCurrencyById = new Map((accountRows ?? []).map((row) => [row.id, normalizeCurrency(row.currency)]));
  const pairs: (ExchangePair & { accountId: string })[] = [];

  for (const row of recurringRows ?? []) {
    const quoteCurrency = accountCurrencyById.get(row.account_id);
    if (!quoteCurrency) continue;

    pairs.push({
      baseCurrency: normalizeCurrency(row.currency),
      quoteCurrency,
      accountId: row.account_id,
    });
  }

  // Without a new rate, the database uses the last one it has, or leaves the charge pending.
  const { failed } = await syncExchangeRates(pairs);
  const missing = failed.length > 0 ? await findPairsWithoutRate(failed) : new Set<string>();
  const pendingAccounts = pairs.filter((pair) => missing.has(`${pair.baseCurrency}:${pair.quoteCurrency}`));
  return { error: null, failed, pendingAccounts };
}

export async function applyRecurringForUser(
  client: ServerInsForgeClient,
  userId: string,
  executionTime: string = currentExecutionTime(),
) {
  const sync = await syncRecurringExchangeRates(client, { userId });
  if (sync.error) {
    return { error: sync.error, pendingAccounts: [] };
  }

  const { error } = await client.database.rpc('apply_due_recurring_expenses', {
    p_user_id: userId,
    p_execution_time: executionTime,
  });

  return { error, pendingAccounts: sync.pendingAccounts };
}

export async function applyRecurringForAllUsers(
  client: ServerInsForgeClient,
  executionTime: string = currentExecutionTime(),
) {
  const sync = await syncRecurringExchangeRates(client);
  if (sync.error) {
    return { data: null, error: sync.error, failedRates: 0 };
  }

  const { data, error } = await client.database.rpc('apply_due_recurring_expenses_for_all', {
    p_execution_time: executionTime,
  });

  return { data, error, failedRates: sync.failed.length };
}
