'use client';

import { useCallback, useEffect, useState } from 'react';

import { useI18n } from '@/lib/i18n/client';
import type { FinanceReminder, FinanceReminderSettings } from '@/lib/finance/reminders';
import { formatMoney } from '@/lib/finance/formatting';
import { financeUi } from '@/components/finance/ui';
import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { displayFinancialValue } from '@/lib/finance/formatting';

const defaultSettings: FinanceReminderSettings = { recurring_enabled: true, recurring_lead_days: 3, budget_enabled: true, budget_thresholds: [80, 100] };

export function FinanceReminders() {
  const { t, locale } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const [settings, setSettings] = useState(defaultSettings);
  const [reminders, setReminders] = useState<FinanceReminder[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const response = await fetch('/api/reminders', { cache: 'no-store' });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.message ?? t('reminders.loadFailed'));
    setSettings(payload.settings ?? defaultSettings);
    setReminders(payload.data ?? []);
  }, [t]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load().catch((reason) => setError(reason instanceof Error ? reason.message : t('reminders.loadFailed')));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load, t]);

  async function save(next: FinanceReminderSettings) {
    setSettings(next);
    setError('');
    const response = await fetch('/api/reminders/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) });
    const payload = await response.json();
    if (!response.ok) { setError(payload.message ?? t('reminders.saveFailed')); return; }
    await load();
  }

  async function dismiss(key: string) {
    const response = await fetch(`/api/reminders/${encodeURIComponent(key)}/dismiss`, { method: 'POST' });
    if (!response.ok) { setError(t('reminders.dismissFailed')); return; }
    setReminders((current) => current.filter((reminder) => reminder.key !== key));
  }

  return (
    <section className={`${financeUi.formCard} mb-5 space-y-4`} aria-label={t('reminders.title')}>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div>
          <h2 className='font-semibold text-slate-900 dark:text-slate-100'>{t('reminders.title')}</h2>
          <p className='text-sm text-slate-600 dark:text-slate-400'>{t('reminders.subtitle').replace('{count}', String(reminders.length))}</p>
        </div>
        <button type='button' className={financeUi.secondaryButton} onClick={() => setIsOpen((value) => !value)} aria-expanded={isOpen}>
          {isOpen ? t('reminders.hideSettings') : t('reminders.settings')}
        </button>
      </div>
      {error ? <p role='alert' className={financeUi.errorBanner}>{error}</p> : null}
      {isOpen ? <div className='grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700 sm:grid-cols-2'>
        <label className='flex items-center gap-2 text-sm'><input type='checkbox' checked={settings.recurring_enabled} onChange={(event) => void save({ ...settings, recurring_enabled: event.target.checked })} />{t('reminders.recurringEnabled')}</label>
        <label className='flex items-center gap-2 text-sm'>{t('reminders.leadDays')}<select className={financeUi.input} value={settings.recurring_lead_days} onChange={(event) => void save({ ...settings, recurring_lead_days: Number(event.target.value) as FinanceReminderSettings['recurring_lead_days'] })}>{[1, 3, 7, 14].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <label className='flex items-center gap-2 text-sm'><input type='checkbox' checked={settings.budget_enabled} onChange={(event) => void save({ ...settings, budget_enabled: event.target.checked })} />{t('reminders.budgetEnabled')}</label>
        <fieldset className='text-sm'><legend>{t('reminders.thresholds')}</legend><div className='mt-1 flex gap-3'>{([80, 90, 100] as const).map((value) => <label key={value} className='flex items-center gap-1'><input type='checkbox' checked={settings.budget_thresholds.includes(value)} onChange={(event) => { const budget_thresholds = event.target.checked ? [...settings.budget_thresholds, value].sort((a, b) => a - b) : settings.budget_thresholds.filter((threshold) => threshold !== value); void save({ ...settings, budget_thresholds }); }} />{value}%</label>)}</div></fieldset>
      </div> : null}
      {reminders.length ? <ul className='space-y-2'>{reminders.map((reminder) => <li key={reminder.key} className='flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/40'>
        <p className='text-sm text-slate-800 dark:text-slate-200'>{reminder.kind === 'recurring' ? t('reminders.recurringNotice').replace('{name}', reminder.name).replace('{date}', reminder.date) : t('reminders.budgetNotice').replace('{name}', reminder.name).replace('{percent}', String(reminder.percent ?? 0))} <strong>{displayFinancialValue(formatMoney(reminder.amount, { locale, currency: reminder.currency }), shouldMask)}</strong></p>
        <button type='button' className={financeUi.secondaryButton} onClick={() => void dismiss(reminder.key)}>{t('reminders.dismiss')}</button>
      </li>)}</ul> : <p className='text-sm text-slate-600 dark:text-slate-400'>{t('reminders.empty')}</p>}
    </section>
  );
}
