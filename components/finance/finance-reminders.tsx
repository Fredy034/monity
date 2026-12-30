'use client';

import { useCallback, useEffect, useState } from 'react';

import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { StyledSelect } from '@/components/finance/styled-select';
import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { apiJson, apiRequest } from '@/lib/api-client';
import { formatDateOnly } from '@/lib/finance/dates';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import {
  DEFAULT_FINANCE_REMINDER_SETTINGS,
  type FinanceReminder,
  type FinanceReminderSettings,
} from '@/lib/finance/reminders';
import { categoryLabel } from '@/lib/i18n/category-names';
import { useI18n } from '@/lib/i18n/client';

const LEAD_DAYS = [1, 3, 7, 14] as const;
const THRESHOLDS = [80, 90, 100] as const;

/** Header button with the number of reminders. The list and its settings open in a dialog. */
export function FinanceReminders() {
  const { t, locale, errorText } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const [settings, setSettings] = useState(DEFAULT_FINANCE_REMINDER_SETTINGS);
  const [reminders, setReminders] = useState<FinanceReminder[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const payload = await apiJson<{ settings?: FinanceReminderSettings; data?: FinanceReminder[] }>(
        '/api/reminders',
        { cache: 'no-store' },
      );
      setSettings(payload.settings ?? DEFAULT_FINANCE_REMINDER_SETTINGS);
      setReminders(payload.data ?? []);
      setError(null);
    } catch (reason) {
      setError(errorText(reason, t('reminders.loadFailed')));
    }
  }, [errorText, t]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function save(changes: Partial<FinanceReminderSettings>) {
    const previous = settings;
    const next = { ...settings, ...changes };
    setSettings(next);
    try {
      await apiRequest('/api/reminders/settings', { method: 'PUT', body: next });
    } catch (reason) {
      setSettings(previous);
      setError(errorText(reason, t('reminders.saveFailed')));
      return;
    }
    await load();
  }

  async function dismiss(key: string) {
    try {
      await apiRequest(`/api/reminders/${encodeURIComponent(key)}/dismiss`, { method: 'POST' });
      setReminders((current) => current.filter((reminder) => reminder.key !== key));
      setError(null);
    } catch (reason) {
      setError(errorText(reason, t('reminders.dismissFailed')));
    }
  }

  function describe(reminder: FinanceReminder) {
    if (reminder.kind === 'recurring') {
      return t('reminders.recurringNotice')
        .replace('{name}', reminder.name)
        .replace('{date}', formatDateOnly(reminder.date, locale));
    }
    return t('reminders.budgetNotice')
      .replace('{name}', categoryLabel(reminder, t))
      .replace('{percent}', String(reminder.percent ?? 0));
  }

  const count = reminders.length;

  return (
    <>
      <button
        type='button'
        className='relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-content-muted outline-none transition hover:bg-surface-muted focus-visible:ring-4 focus-visible:ring-action/30'
        aria-haspopup='dialog'
        aria-label={`${t('reminders.title')}: ${count}`}
        onClick={() => setIsOpen(true)}
      >
        <svg
          viewBox='0 0 24 24'
          className='h-5 w-5'
          fill='none'
          stroke='currentColor'
          strokeWidth='1.8'
          aria-hidden='true'
        >
          <path
            d='M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9ZM10 19a2 2 0 0 0 4 0'
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        </svg>
        {count > 0 ? (
          <span
            aria-hidden='true'
            className='absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-action px-1 text-xs font-semibold text-white'
          >
            {count}
          </span>
        ) : null}
      </button>

      {isOpen ? (
        <Dialog title={t('reminders.title')} closeLabel={t('common.close')} onClose={() => setIsOpen(false)}>
          <div className='space-y-4'>
            {error ? (
              <p role='alert' className={financeUi.errorBanner}>
                {error}
              </p>
            ) : null}

            {count > 0 ? (
              <ul className='space-y-2'>
                {reminders.map((reminder) => (
                  <li key={reminder.key} className={`${financeUi.listRow} items-center`}>
                    <p>
                      {describe(reminder)}{' '}
                      <strong className='whitespace-nowrap'>
                        {displayFinancialValue(
                          formatMoney(reminder.amount, { locale, currency: reminder.currency }),
                          shouldMask,
                        )}
                      </strong>
                    </p>
                    <Button onClick={() => void dismiss(reminder.key)}>{t('reminders.dismiss')}</Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={financeUi.emptyState}>{t('reminders.empty')}</p>
            )}

            <section className='space-y-4 border-t border-line pt-4'>
              <h3 className='font-semibold'>{t('reminders.settings')}</h3>
              <label className='flex min-h-11 items-center gap-3 text-sm'>
                <input
                  type='checkbox'
                  className='h-5 w-5 accent-action'
                  checked={settings.recurring_enabled}
                  onChange={(event) => void save({ recurring_enabled: event.target.checked })}
                />
                {t('reminders.recurringEnabled')}
              </label>
              {settings.recurring_enabled ? (
                <Field label={t('reminders.leadDays')}>
                  <StyledSelect
                    value={settings.recurring_lead_days}
                    onChange={(event) =>
                      void save({
                        recurring_lead_days: Number(
                          event.target.value,
                        ) as FinanceReminderSettings['recurring_lead_days'],
                      })
                    }
                  >
                    {LEAD_DAYS.map((days) => (
                      <option key={days} value={days}>
                        {days}
                      </option>
                    ))}
                  </StyledSelect>
                </Field>
              ) : null}
              <label className='flex min-h-11 items-center gap-3 text-sm'>
                <input
                  type='checkbox'
                  className='h-5 w-5 accent-action'
                  checked={settings.budget_enabled}
                  onChange={(event) => void save({ budget_enabled: event.target.checked })}
                />
                {t('reminders.budgetEnabled')}
              </label>
              {settings.budget_enabled ? (
                <fieldset className='text-sm'>
                  <legend className='text-content-muted'>{t('reminders.thresholds')}</legend>
                  <div className='mt-1 flex gap-5'>
                    {THRESHOLDS.map((threshold) => (
                      <label key={threshold} className='flex min-h-11 items-center gap-2'>
                        <input
                          type='checkbox'
                          className='h-5 w-5 accent-action'
                          checked={settings.budget_thresholds.includes(threshold)}
                          onChange={(event) =>
                            void save({
                              budget_thresholds: event.target.checked
                                ? [...settings.budget_thresholds, threshold].sort((a, b) => a - b)
                                : settings.budget_thresholds.filter((item) => item !== threshold),
                            })
                          }
                        />
                        {threshold}%
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
            </section>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
