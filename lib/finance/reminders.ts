export type FinanceReminderSettings = {
  recurring_enabled: boolean;
  recurring_lead_days: 1 | 3 | 7 | 14;
  budget_enabled: boolean;
  budget_thresholds: Array<80 | 90 | 100>;
};

export type FinanceReminder = {
  key: string;
  kind: 'recurring' | 'budget';
  date: string;
  name: string;
  currency: string;
  amount: number;
  /** The name is a built-in category, stored in English. */
  is_system?: boolean;
  percent?: number;
};

export const DEFAULT_FINANCE_REMINDER_SETTINGS: FinanceReminderSettings = {
  recurring_enabled: true,
  recurring_lead_days: 3,
  budget_enabled: true,
  budget_thresholds: [80, 100],
};

export function daysBetweenDateOnly(from: string, to: string) {
  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T00:00:00.000Z`);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) return null;
  return Math.round((toDate.getTime() - fromDate.getTime()) / 86_400_000);
}

export function crossedBudgetThresholds(spent: number, limit: number, thresholds: number[]) {
  if (limit <= 0) return [];
  const percent = (spent / limit) * 100;
  return thresholds.filter((threshold) => percent >= threshold).sort((a, b) => a - b);
}
