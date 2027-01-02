export type AccountType = 'bank' | 'cash' | 'credit_card' | 'debit_card';
export type TransactionType = 'income' | 'expense' | 'transfer' | 'adjustment';
export type RecurringFrequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';

const ACCOUNT_TYPES: AccountType[] = ['bank', 'cash', 'credit_card', 'debit_card'];
const TRANSACTION_TYPES: TransactionType[] = ['income', 'expense', 'transfer', 'adjustment'];
const CATEGORY_TYPES: Array<'income' | 'expense'> = ['income', 'expense'];
const RECURRING_FREQUENCIES: RecurringFrequency[] = ['weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** The same limits as the forms. Migration 012 keeps wider ones in the database. */
export const MAX_NAME_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 500;

const NAME_TOO_LONG = { ok: false as const, message: 'The name is too long.' };

export function parseUuid(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const value = input.trim();
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value : null;
}

export function parseCurrency(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const value = input.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(value)) return null;
  return value;
}

export function parseTimeZone(input: unknown): string | null {
  if (typeof input !== 'string') return null;

  const value = input.trim();
  if (!value) return null;

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date());
    return value;
  } catch {
    return null;
  }
}

export function parseAmount(input: unknown): number | null {
  const value = typeof input === 'number' ? input : typeof input === 'string' ? Number(input) : NaN;
  if (!Number.isFinite(value)) return null;
  return Number(value.toFixed(2));
}

export function parseIsoDate(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const value = input.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  if (date.toISOString().slice(0, 10) !== value) return null;
  return value;
}

export function parseMonthStart(input: unknown): string | null {
  const date = parseIsoDate(input);
  if (!date) return null;
  return date.endsWith('-01') ? date : null;
}

export function parseAccountPayload(input: unknown) {
  if (!isObject(input)) return { ok: false as const, message: 'Invalid payload.' };

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const type = typeof input.type === 'string' ? input.type.trim() : '';
  const initialBalance = parseAmount(input.initialBalance ?? 0);
  const currency = parseCurrency(input.currency ?? 'USD');
  const isActive = typeof input.isActive === 'boolean' ? input.isActive : true;

  if (!name) return { ok: false as const, message: 'Account name is required.' };
  if (name.length > MAX_NAME_LENGTH) return NAME_TOO_LONG;
  if (!ACCOUNT_TYPES.includes(type as AccountType)) {
    return { ok: false as const, message: 'Invalid account type.' };
  }
  if (initialBalance === null) return { ok: false as const, message: 'Invalid initial balance.' };
  if (!currency) return { ok: false as const, message: 'Invalid currency.' };

  return {
    ok: true as const,
    value: {
      name,
      type: type as AccountType,
      initial_balance: initialBalance,
      currency,
      is_active: isActive,
    },
  };
}

export function parseCategoryPayload(input: unknown) {
  if (!isObject(input)) return { ok: false as const, message: 'Invalid payload.' };

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const type = typeof input.type === 'string' ? input.type.trim() : '';
  const color = typeof input.color === 'string' ? input.color.trim() : null;
  const icon = typeof input.icon === 'string' ? input.icon.trim() : null;

  if (!name) return { ok: false as const, message: 'Category name is required.' };
  if (name.length > MAX_NAME_LENGTH) return NAME_TOO_LONG;
  if ((color?.length ?? 0) > 40 || (icon?.length ?? 0) > 40) return { ok: false as const, message: 'Invalid payload.' };
  if (!CATEGORY_TYPES.includes(type as 'income' | 'expense')) {
    return { ok: false as const, message: 'Invalid category type.' };
  }

  return {
    ok: true as const,
    value: {
      name,
      type: type as TransactionType,
      color: color || null,
      icon: icon || null,
    },
  };
}

export function parseTransactionPayload(input: unknown) {
  if (!isObject(input)) return { ok: false as const, message: 'Invalid payload.' };

  const accountId = parseUuid(input.accountId) ?? '';
  const categoryId = parseUuid(input.categoryId) ?? '';
  const transferAccountId = parseUuid(input.transferAccountId) ?? '';
  const transferAmount = input.transferAmount === undefined ? null : parseAmount(input.transferAmount);
  const type = typeof input.type === 'string' ? input.type.trim() : '';
  const amount = parseAmount(input.amount);
  const description = typeof input.description === 'string' ? input.description.trim() : null;
  const transactionDate = parseIsoDate(input.transactionDate);

  // An unknown value must not be taken for an empty one.
  if ((input.categoryId && !categoryId) || (input.transferAccountId && !transferAccountId)) {
    return { ok: false as const, message: 'Invalid payload.' };
  }
  if (!accountId) return { ok: false as const, message: 'Associated account is required.' };
  if (!TRANSACTION_TYPES.includes(type as TransactionType)) {
    return { ok: false as const, message: 'Invalid transaction type.' };
  }
  if (amount === null || amount === 0 || (type !== 'adjustment' && amount < 0)) {
    return { ok: false as const, message: 'Invalid transaction amount.' };
  }
  if ((description?.length ?? 0) > MAX_DESCRIPTION_LENGTH) {
    return { ok: false as const, message: 'The description is too long.' };
  }
  if (!transactionDate) return { ok: false as const, message: 'Invalid transaction date.' };
  if (type === 'transfer') {
    if (categoryId) return { ok: false as const, message: 'Transfers cannot have a category.' };
    if (!transferAccountId || transferAccountId === accountId) {
      return { ok: false as const, message: 'Choose a different destination account.' };
    }
    if (transferAmount === null || transferAmount <= 0) {
      return { ok: false as const, message: 'Destination amount must be greater than 0.' };
    }
  } else if (type === 'adjustment') {
    if (categoryId || transferAccountId || transferAmount !== null || !description) {
      return { ok: false as const, message: 'A balance adjustment requires a reason and no category or transfer fields.' };
    }
  } else {
    if (!categoryId) return { ok: false as const, message: 'Associated category is required.' };
    if (transferAccountId || transferAmount !== null) {
      return { ok: false as const, message: 'Income and expenses cannot include transfer fields.' };
    }
  }

  return {
    ok: true as const,
    value: {
      account_id: accountId,
      category_id: categoryId || null,
      type: type as TransactionType,
      amount,
      transfer_account_id: type === 'transfer' ? transferAccountId : null,
      transfer_amount: type === 'transfer' ? transferAmount : null,
      description: description || null,
      transaction_date: transactionDate,
    },
  };
}

export function parseBudgetPayload(input: unknown) {
  if (!isObject(input)) return { ok: false as const, message: 'Invalid payload.' };

  const categoryId = parseUuid(input.categoryId) ?? '';
  const periodMonth = parseMonthStart(input.periodMonth);
  const limitAmount = parseAmount(input.limitAmount);
  const currency = parseCurrency(input.currency);

  if (!categoryId) return { ok: false as const, message: 'Category is required.' };
  if (!currency) return { ok: false as const, message: 'A valid budget currency is required.' };
  if (!periodMonth) return { ok: false as const, message: 'periodMonth must be the first day of month (YYYY-MM-01).' };
  if (limitAmount === null || limitAmount <= 0) {
    return { ok: false as const, message: 'Budget limit must be greater than 0.' };
  }

  return {
    ok: true as const,
    value: {
      category_id: categoryId,
      period_month: periodMonth,
      limit_amount: limitAmount,
      currency,
    },
  };
}

export function parseRecurringExpensePayload(input: unknown) {
  if (!isObject(input)) return { ok: false as const, message: 'Invalid payload.' };

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const accountId = parseUuid(input.accountId) ?? '';
  const categoryId = parseUuid(input.categoryId) ?? '';
  const amount = parseAmount(input.amount);
  const currency = parseCurrency(input.currency ?? 'USD');
  const frequency = typeof input.frequency === 'string' ? input.frequency.trim() : 'monthly';
  const startDate = parseIsoDate(input.startDate);
  const isActive = typeof input.isActive === 'boolean' ? input.isActive : true;
  const timezone = parseTimeZone(input.timeZone ?? 'UTC');

  if (!name) return { ok: false as const, message: 'Recurring expense name is required.' };
  if (name.length > MAX_NAME_LENGTH) return NAME_TOO_LONG;
  if (!accountId) return { ok: false as const, message: 'Associated account is required.' };
  if (!categoryId) return { ok: false as const, message: 'Associated category is required.' };
  if (amount === null || amount <= 0) return { ok: false as const, message: 'Amount must be greater than 0.' };
  if (!currency) return { ok: false as const, message: 'Invalid recurring currency.' };
  if (!RECURRING_FREQUENCIES.includes(frequency as RecurringFrequency)) {
    return { ok: false as const, message: 'Invalid recurring frequency.' };
  }
  if (!startDate) return { ok: false as const, message: 'Invalid start date.' };
  if (!timezone) return { ok: false as const, message: 'Invalid recurring timezone.' };

  return {
    ok: true as const,
    value: {
      name,
      account_id: accountId,
      category_id: categoryId,
      amount,
      currency,
      frequency: frequency as RecurringFrequency,
      start_date: startDate,
      is_active: isActive,
      timezone,
    },
  };
}

export function parseRecurringExpenseUpdatePayload(input: unknown) {
  if (!isObject(input)) return { ok: false as const, message: 'Invalid payload.' };

  const next: {
    name?: string;
    account_id?: string;
    category_id?: string;
    currency?: string;
    frequency?: RecurringFrequency;
    start_date?: string;
    is_active?: boolean;
    timezone?: string;
    amount?: number;
    amount_effective_from?: string;
  } = {};

  if ('name' in input) {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name) return { ok: false as const, message: 'Recurring expense name is required.' };
    if (name.length > MAX_NAME_LENGTH) return NAME_TOO_LONG;
    next.name = name;
  }

  if ('accountId' in input) {
    const accountId = parseUuid(input.accountId) ?? '';
    if (!accountId) return { ok: false as const, message: 'Associated account is required.' };
    next.account_id = accountId;
  }

  if ('categoryId' in input) {
    const categoryId = parseUuid(input.categoryId) ?? '';
    if (!categoryId) return { ok: false as const, message: 'Associated category is required.' };
    next.category_id = categoryId;
  }

  if ('currency' in input) {
    const currency = parseCurrency(input.currency);
    if (!currency) return { ok: false as const, message: 'Invalid recurring currency.' };
    next.currency = currency;
  }

  if ('frequency' in input) {
    const frequency = typeof input.frequency === 'string' ? input.frequency.trim() : '';
    if (!RECURRING_FREQUENCIES.includes(frequency as RecurringFrequency)) {
      return { ok: false as const, message: 'Invalid recurring frequency.' };
    }
    next.frequency = frequency as RecurringFrequency;
  }

  if ('startDate' in input) {
    const startDate = parseIsoDate(input.startDate);
    if (!startDate) return { ok: false as const, message: 'Invalid start date.' };
    next.start_date = startDate;
  }

  if ('isActive' in input) {
    if (typeof input.isActive !== 'boolean') {
      return { ok: false as const, message: 'Invalid active status.' };
    }
    next.is_active = input.isActive;
  }

  if ('timeZone' in input) {
    const timezone = parseTimeZone(input.timeZone);
    if (!timezone) return { ok: false as const, message: 'Invalid recurring timezone.' };
    next.timezone = timezone;
  }

  if ('amount' in input) {
    const amount = parseAmount(input.amount);
    if (amount === null || amount <= 0) {
      return { ok: false as const, message: 'Amount must be greater than 0.' };
    }

    const amountEffectiveFrom =
      input.amountEffectiveFrom === undefined
        ? new Date().toISOString().slice(0, 10)
        : parseIsoDate(input.amountEffectiveFrom);

    if (!amountEffectiveFrom) {
      return { ok: false as const, message: 'Invalid amount effective date.' };
    }

    next.amount = amount;
    next.amount_effective_from = amountEffectiveFrom;
  }

  if (Object.keys(next).length === 0) {
    return { ok: false as const, message: 'At least one field is required for update.' };
  }

  return { ok: true as const, value: next };
}

/** Filters that reach the database as an identifier or a date. Null when one is not valid. */
export function parseTransactionFilters(params: URLSearchParams) {
  const read = (key: string, parse: (input: unknown) => string | null) => {
    const raw = params.get(key);
    return raw ? { value: parse(raw), ok: parse(raw) !== null } : { value: null, ok: true };
  };
  const accountId = read('accountId', parseUuid);
  const categoryId = read('categoryId', parseUuid);
  const fromDate = read('fromDate', parseIsoDate);
  const toDate = read('toDate', parseIsoDate);
  if (![accountId, categoryId, fromDate, toDate].every((item) => item.ok)) return null;
  return { accountId: accountId.value, categoryId: categoryId.value, fromDate: fromDate.value, toDate: toDate.value };
}

export function signedAmount(type: TransactionType, amount: number): number {
  return type === 'transfer' ? 0 : type === 'expense' ? -amount : amount;
}

/** NUMERIC(14, 2) in the database holds up to twelve digits before the decimals. */
const MAX_AMOUNT = 999_999_999_999.99;

function parseTerms(input: Record<string, unknown>) {
  // An empty field is not a rate of zero.
  const rate = input.annualRate === '' || input.annualRate === null ? NaN : Number(input.annualRate);
  const term = Number(input.termMonths);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return { ok: false as const, message: 'The rate must be between 0 and 100.' };
  }
  if (!Number.isInteger(term) || term < 1 || term > 120) return { ok: false as const, message: 'Invalid term.' };
  const hasNominal = input.nominalRate !== undefined && input.nominalRate !== null && input.nominalRate !== '';
  const nominal = hasNominal ? Number(input.nominalRate) : null;
  if (nominal !== null && !(nominal >= 0 && nominal <= 100)) {
    return { ok: false as const, message: 'The rate must be between 0 and 100.' };
  }
  const payout = input.payout ?? 'maturity';
  if (payout !== 'maturity' && payout !== 'monthly') return { ok: false as const, message: 'Invalid payload.' };
  return {
    ok: true as const,
    value: {
      p_annual_rate: Number(rate.toFixed(3)),
      p_nominal_rate: nominal === null ? null : Number(nominal.toFixed(3)),
      p_term_months: term,
      p_payout: payout,
    },
  };
}

export function parseInvestmentPayload(input: unknown) {
  if (!isObject(input)) return { ok: false as const, message: 'Invalid payload.' };

  const accountId = parseUuid(input.accountId);
  const principal = parseAmount(input.principal);
  const startDate = parseIsoDate(input.startDate);

  if (!accountId) return { ok: false as const, message: 'Associated account is required.' };
  if (principal === null || principal <= 0) return { ok: false as const, message: 'Amount must be greater than 0.' };
  if (principal > MAX_AMOUNT) return { ok: false as const, message: 'The amount is too large.' };
  if (!startDate) return { ok: false as const, message: 'Invalid start date.' };
  if (typeof input.isDeducted !== 'boolean') return { ok: false as const, message: 'Invalid payload.' };
  const terms = parseTerms(input);
  if (!terms.ok) return terms;

  return {
    ok: true as const,
    value: {
      p_account_id: accountId,
      p_principal: principal,
      p_start_date: startDate,
      p_is_deducted: input.isDeducted,
      ...terms.value,
    },
  };
}

export function parseInvestmentPayoutPayload(input: unknown) {
  if (!isObject(input)) return { ok: false as const, message: 'Invalid payload.' };

  const accountId = parseUuid(input.accountId);
  const amount = parseAmount(input.amount);
  const paidOn = parseIsoDate(input.paidOn);

  if (!accountId) return { ok: false as const, message: 'Associated account is required.' };
  if (amount === null || amount <= 0) return { ok: false as const, message: 'Amount must be greater than 0.' };
  if (amount > MAX_AMOUNT) return { ok: false as const, message: 'The amount is too large.' };
  if (!paidOn) return { ok: false as const, message: 'Invalid transaction date.' };
  return { ok: true as const, value: { p_account_id: accountId, p_amount: amount, p_paid_on: paidOn } };
}

export function parseInvestmentClosePayload(input: unknown) {
  if (!isObject(input)) return { ok: false as const, message: 'Invalid payload.' };

  const finalAmount = parseAmount(input.finalAmount);
  const closedOn = parseIsoDate(input.closedOn);

  if (finalAmount === null || finalAmount <= 0) return { ok: false as const, message: 'Amount must be greater than 0.' };
  if (finalAmount > MAX_AMOUNT) return { ok: false as const, message: 'The amount is too large.' };
  if (!closedOn) return { ok: false as const, message: 'Invalid transaction date.' };
  const common = { p_final_amount: finalAmount, p_closed_on: closedOn };

  if (input.outcome === 'collected') {
    const accountId = parseUuid(input.accountId);
    if (!accountId) return { ok: false as const, message: 'Associated account is required.' };
    return { ok: true as const, action: 'collect_investment', value: { ...common, p_account_id: accountId } };
  }
  if (input.outcome === 'renewed') {
    const terms = parseTerms(input);
    if (!terms.ok) return terms;
    return { ok: true as const, action: 'renew_investment', value: { ...common, ...terms.value } };
  }
  return { ok: false as const, message: 'Invalid payload.' };
}
