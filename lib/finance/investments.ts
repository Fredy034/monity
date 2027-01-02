export type InvestmentStatus = 'active' | 'collected' | 'renewed';

/** When the interest is paid. */
export type InvestmentPayout = 'maturity' | 'monthly';

export type Investment = {
  id: string;
  account_id: string;
  account_name: string;
  currency: string;
  /** What this CDT opened with. After a renewal it includes the earlier gain. */
  principal: number;
  /** What came out of the accounts, before any renewal. */
  contributed: number;
  annual_rate: number;
  /** As the bank shows it. Without it, the effective rate gives the interest. */
  nominal_rate: number | null;
  start_date: string;
  term_months: number;
  maturity_date: string;
  is_deducted: boolean;
  payout: InvestmentPayout;
  /** Monthly payments already received. */
  payouts_count: number;
  payouts_total: number;
  status: InvestmentStatus;
  final_amount: number | null;
  closed_on: string | null;
  renewed_from_id: string | null;
};

const DAY_MS = 86_400_000;
const utc = (date: string) => new Date(`${date}T00:00:00.000Z`).getTime();

type Terms = Pick<Investment, 'principal' | 'annual_rate' | 'nominal_rate' | 'term_months' | 'payout' | 'currency'>;

/** Banks pay Colombian pesos without cents. */
const roundMoney = (value: number, currency: string) => Number(value.toFixed(currency === 'COP' ? 0 : 2));

/** The nominal rate of an effective one, for interest paid every so many months. */
export function nominalRate(annualRate: number, months: number) {
  return Number((((1 + annualRate / 100) ** (months / 12) - 1) * (12 / months) * 100).toFixed(3));
}

/** Each payment of interest, before taxes: one for the whole term, or one a month. */
export function estimatePayment(item: Terms) {
  const months = item.payout === 'monthly' ? 1 : item.term_months;
  const gain =
    item.nominal_rate === null
      ? (1 + item.annual_rate / 100) ** (months / 12) - 1
      : ((item.nominal_rate / 100) * months) / 12;
  return roundMoney(item.principal * gain, item.currency);
}

/** What a CDT still has to pay, before taxes. Interest paid every month does not earn more interest. */
export function estimatePendingGain(item: Terms & { payouts_count?: number }) {
  const pending = item.payout === 'monthly' ? item.term_months - (item.payouts_count ?? 0) : 1;
  return Number((estimatePayment(item) * pending).toFixed(2));
}

/** Same day some months later, or the last day of a shorter month, as PostgreSQL does. */
export function addMonths(date: string, months: number) {
  const [year, month, day] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/** Days until the end, never negative, and how much of the term has passed. */
export function termProgress(startDate: string, maturityDate: string, today: string) {
  const total = (utc(maturityDate) - utc(startDate)) / DAY_MS;
  const elapsed = (utc(today) - utc(startDate)) / DAY_MS;
  return {
    daysLeft: Math.max(Math.round(total - elapsed), 0),
    percent: Math.round(Math.min(Math.max(elapsed / total, 0), 1) * 100),
  };
}

/** What is invested now, by currency. Money that has returned to an account no longer counts. */
export function investedByCurrency(
  investments: Array<Terms & { status: InvestmentStatus; payouts_count?: number }>,
) {
  const totals = new Map<string, { invested: number; gain: number }>();
  for (const item of investments) {
    if (item.status !== 'active') continue;
    const total = totals.get(item.currency) ?? { invested: 0, gain: 0 };
    total.invested = Number((total.invested + item.principal).toFixed(2));
    total.gain = Number((total.gain + estimatePendingGain(item)).toFixed(2));
    totals.set(item.currency, total);
  }
  return totals;
}

/** The functions of migrations 013 and 014 answer with these codes. Anything else is a failure of the server. */
const RULES: Record<string, { status: number; message: string }> = {
  INVESTMENT_NOT_FOUND: { status: 404, message: 'Investment not found.' },
  INVESTMENT_STATUS_CHANGED: { status: 409, message: 'The investment is no longer in the expected state.' },
  INVESTMENT_RENEWED: { status: 409, message: 'Delete the investment that renewed this one first.' },
  INVESTMENT_HAS_PAYOUTS: { status: 409, message: 'The recorded monthly payments do not allow this change.' },
  INVESTMENT_NO_PAYOUT_DUE: { status: 409, message: 'The investment has no monthly payment left.' },
  INVALID_CLOSING_DATE: { status: 400, message: 'The closing date is before the start date.' },
  INVALID_ACCOUNT: { status: 400, message: 'The selected account is not available.' },
};

export function investmentError(error: { message: string }, fallbackCode: string) {
  const rule = RULES[error.message];
  return rule
    ? { ...rule, code: error.message }
    : { status: 500, message: error.message, code: fallbackCode };
}
