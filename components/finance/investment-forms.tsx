'use client';

import { type FormEvent, useId, useState } from 'react';

import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import { StyledSelect } from '@/components/finance/styled-select';
import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { RadioCard } from '@/components/ui/radio-card';
import { apiRequest } from '@/lib/api-client';
import { formatDateOnly, localDateOnly } from '@/lib/finance/dates';
import { displayFinancialValue, formatMoney } from '@/lib/finance/formatting';
import {
  addMonths,
  estimatePayment,
  estimatePendingGain,
  type Investment,
  nominalRate,
  type InvestmentPayout,
} from '@/lib/finance/investments';
import { useI18n } from '@/lib/i18n/client';
import { usePendingAction } from '@/lib/use-pending-action';

export type InvestmentAccount = {
  id: string;
  name: string;
  currency: string;
  current_balance: number;
  is_active: boolean;
};

type FormProps = {
  accounts: InvestmentAccount[];
  onSaved: () => Promise<void>;
  onCancel: () => void;
  /** The dialog cannot be closed while this is true. */
  onBusyChange: (isBusy: boolean) => void;
};

const MAX_TERM = 120;
/** A number that is safe to calculate with while the person is still writing it. */
const monthsOf = (term: string) => Math.min(Math.max(Math.trunc(Number(term)), 0), MAX_TERM);

function useSave({ onSaved, onBusyChange }: Pick<FormProps, 'onSaved' | 'onBusyChange'>) {
  const { t, errorText } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const { isPending, run } = usePendingAction();

  async function save(path: string, method: string, body: unknown) {
    await run(async () => {
      setError(null);
      onBusyChange(true);
      try {
        await apiRequest(path, { method, body });
        await onSaved();
      } catch (reason) {
        setError(errorText(reason, t('investments.saveFailed')));
      } finally {
        onBusyChange(false);
      }
    });
  }

  return { error, isPending, save };
}

function Summary({ rows, note }: { rows: Array<{ label: string; value: string; tone?: string }>; note?: string }) {
  return (
    <div className={`${financeUi.panelSoft} text-sm`}>
      <dl className='space-y-2'>
        {rows.map((row) => (
          <div key={row.label} className='flex flex-wrap justify-between gap-x-3'>
            <dt className='text-content-muted'>{row.label}</dt>
            <dd className={`font-semibold ${row.tone ?? 'text-content'}`}>{row.value}</dd>
          </div>
        ))}
      </dl>
      {note ? <p className='mt-3 text-xs text-content-subtle'>{note}</p> : null}
    </div>
  );
}

function FormFooter({ error, isPending, onCancel, label }: {
  error: string | null;
  isPending: boolean;
  onCancel: () => void;
  label: string;
}) {
  const { t } = useI18n();
  return (
    <>
      {error ? (
        <p role='alert' className={financeUi.errorBanner}>
          {error}
        </p>
      ) : null}
      <div className='flex flex-wrap justify-end gap-2'>
        <Button onClick={onCancel} disabled={isPending}>
          {t('common.cancel')}
        </Button>
        <Button type='submit' variant='primary' disabled={isPending}>
          {isPending ? t('common.saving') : label}
        </Button>
      </div>
    </>
  );
}

function RateInput({ value, onChange, ...props }: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <input
      {...props}
      type='number'
      inputMode='decimal'
      step='0.001'
      min='0'
      max='100'
      className={financeUi.input}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function RatesAndTerm({ rate, nominal, term, payout, onRate, onNominal, onTerm }: {
  rate: string;
  nominal: string;
  term: string;
  payout: InvestmentPayout;
  onRate: (value: string) => void;
  onNominal: (value: string) => void;
  onTerm: (value: string) => void;
}) {
  const { t, locale } = useI18n();
  const months = payout === 'monthly' ? 1 : monthsOf(term);
  const equivalent = rate && months ? nominalRate(Number(rate), months) : null;

  return (
    <>
      <Field label={t('investments.rate')}>
        <RateInput value={rate} onChange={onRate} required />
      </Field>
      <Field
        label={t('investments.nominalRate')}
        help={
          equivalent === null
            ? t('investments.nominalHelp')
            : t('investments.nominalEquivalent').replace(
                '{rate}',
                new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(equivalent),
              )
        }
      >
        <RateInput value={nominal} onChange={onNominal} />
      </Field>
      <Field label={t('investments.term')}>
        <input
          type='number'
          inputMode='numeric'
          step='1'
          min='1'
          max={MAX_TERM}
          className={financeUi.input}
          value={term}
          onChange={(event) => onTerm(event.target.value)}
          required
        />
      </Field>
    </>
  );
}

function PayoutChoice({ value, onChange }: { value: InvestmentPayout; onChange: (value: InvestmentPayout) => void }) {
  const { t } = useI18n();
  const groupName = useId();
  return (
    <fieldset className='space-y-2'>
      <legend className='mb-2 text-sm font-medium text-content-muted'>{t('investments.payoutQuestion')}</legend>
      <RadioCard
        name={groupName}
        label={t('investments.payoutMaturity')}
        help={t('investments.payoutMaturityHelp')}
        checked={value === 'maturity'}
        onSelect={() => onChange('maturity')}
      />
      <RadioCard
        name={groupName}
        label={t('investments.payoutMonthly')}
        help={t('investments.payoutMonthlyHelp')}
        checked={value === 'monthly'}
        onSelect={() => onChange('monthly')}
      />
    </fieldset>
  );
}

function AmountInput({ value, onChange, ...props }: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      {...props}
      type='number'
      inputMode='decimal'
      step='0.01'
      min='0.01'
      max='999999999999.99'
      className={financeUi.input}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      required
    />
  );
}

/** Registers a CDT, or corrects an active one. */
export function InvestmentForm({ accounts, investment, ...props }: FormProps & { investment?: Investment }) {
  const { t, locale } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { error, isPending, save } = useSave(props);
  const groupName = useId();
  // The money of a renewed CDT came from the one before it, so only its rate, its term and how it pays can change.
  const isRenewal = Boolean(investment?.renewed_from_id);
  const options = accounts.filter((item) => item.is_active || item.id === investment?.account_id);
  const [accountId, setAccountId] = useState(investment?.account_id ?? options[0]?.id ?? '');
  const [principal, setPrincipal] = useState(investment ? String(investment.principal) : '');
  const [rate, setRate] = useState(investment ? String(investment.annual_rate) : '');
  const [nominal, setNominal] = useState(String(investment?.nominal_rate ?? ''));
  const [startDate, setStartDate] = useState(() => investment?.start_date ?? localDateOnly());
  const [term, setTerm] = useState(String(investment?.term_months ?? 12));
  const [payout, setPayout] = useState<InvestmentPayout>(investment?.payout ?? 'maturity');
  const [isDeducted, setIsDeducted] = useState(investment?.is_deducted ?? true);

  const account = options.find((item) => item.id === accountId);
  const amount = Number(principal);
  const terms = {
    principal: amount,
    annual_rate: Number(rate),
    nominal_rate: nominal === '' ? null : Number(nominal),
    term_months: monthsOf(term),
    payout,
    currency: account?.currency ?? '',
  };
  const gain = estimatePendingGain(terms);
  const money = (value: number) =>
    displayFinancialValue(formatMoney(value, { locale, currency: account?.currency }), shouldMask);
  // The balance already lacks the amount that this CDT took before the correction.
  const taken = investment?.is_deducted && investment.account_id === accountId ? investment.principal : 0;
  const balance = (account?.current_balance ?? 0) + taken - (isDeducted ? amount : 0);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void save(investment ? `/api/investments/${investment.id}` : '/api/investments', investment ? 'PATCH' : 'POST', {
      accountId,
      principal: amount,
      annualRate: rate,
      nominalRate: nominal,
      startDate,
      termMonths: Number(term),
      payout,
      isDeducted,
    });
  }

  return (
    <form className='space-y-4' onSubmit={onSubmit}>
      <div className='grid gap-3 sm:grid-cols-2'>
        {isRenewal ? (
          <p className={`${financeUi.mutedText} sm:col-span-2`}>{t('investments.renewalEditHelp')}</p>
        ) : (
          <>
            <Field label={t('investments.sourceAccount')} className='sm:col-span-2'>
              <StyledSelect value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                {options.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.currency}
                  </option>
                ))}
              </StyledSelect>
            </Field>
            <Field label={`${t('investments.principal')} (${account?.currency ?? ''})`}>
              <AmountInput value={principal} onChange={setPrincipal} />
            </Field>
            <Field label={t('investments.startDate')}>
              <input
                type='date'
                className={financeUi.input}
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                required
              />
            </Field>
          </>
        )}
        <RatesAndTerm
          rate={rate}
          nominal={nominal}
          term={term}
          payout={payout}
          onRate={setRate}
          onNominal={setNominal}
          onTerm={setTerm}
        />
      </div>

      {investment?.payouts_count ? (
        <p className={financeUi.mutedText}>{t('investments.payoutLocked')}</p>
      ) : (
        <PayoutChoice value={payout} onChange={setPayout} />
      )}

      {isRenewal ? null : (
        <fieldset className='space-y-2'>
          <legend className='mb-2 text-sm font-medium text-content-muted'>{t('investments.deductedQuestion')}</legend>
          <RadioCard
            name={groupName}
            label={t('investments.deductNow')}
            help={t('investments.deductNowHelp')}
            checked={isDeducted}
            onSelect={() => setIsDeducted(true)}
          />
          <RadioCard
            name={groupName}
            label={t('investments.alreadyDeducted')}
            help={t('investments.alreadyDeductedHelp')}
            checked={!isDeducted}
            onSelect={() => setIsDeducted(false)}
          />
        </fieldset>
      )}

      <Summary
        rows={[
          ...(isRenewal || !account
            ? []
            : [
                {
                  label: t('investments.balanceAfter').replace('{account}', () => account.name),
                  value: money(balance),
                  tone: balance < 0 ? 'text-negative' : undefined,
                },
              ]),
          { label: t('investments.maturesOn'), value: startDate ? formatDateOnly(addMonths(startDate, monthsOf(term)), locale) : '—' },
          ...(payout === 'monthly'
            ? [{ label: t('investments.monthlyInterest'), value: money(estimatePayment(terms)), tone: 'text-positive' }]
            : []),
          { label: t('investments.estimatedGain'), value: money(gain), tone: 'text-positive' },
          payout === 'monthly'
            ? { label: t('investments.principalAtMaturity'), value: money(amount) }
            : { label: t('investments.expectedTotal'), value: money(amount + gain) },
        ]}
        note={t('investments.beforeTax')}
      />
      <FormFooter error={error} isPending={isPending} onCancel={props.onCancel} label={t('investments.save')} />
    </form>
  );
}

/** Ends a CDT: its money returned to an account, or opened another CDT. */
export function InvestmentCloseForm({ accounts, investment, ...props }: FormProps & { investment: Investment }) {
  const { t, locale } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { error, isPending, save } = useSave(props);
  const groupName = useId();
  const options = accounts.filter((item) => item.is_active && item.currency === investment.currency);
  const [isRenewed, setIsRenewed] = useState(false);
  const isMonthly = investment.payout === 'monthly';
  // The interest was paid along the way, so the principal is what usually returns.
  const [finalAmount, setFinalAmount] = useState(isMonthly ? String(investment.principal) : '');
  const [closedOn, setClosedOn] = useState(() => {
    const today = localDateOnly();
    return investment.maturity_date < today ? investment.maturity_date : today;
  });
  const [accountId, setAccountId] = useState(
    (options.find((item) => item.id === investment.account_id) ?? options[0])?.id ?? '',
  );
  const [rate, setRate] = useState(String(investment.annual_rate));
  const [nominal, setNominal] = useState('');
  const [term, setTerm] = useState(String(investment.term_months));
  const [payout, setPayout] = useState<InvestmentPayout>(investment.payout);

  const amount = Number(finalAmount);
  const gain = finalAmount ? amount - investment.principal + investment.payouts_total : 0;
  const earlierGain = investment.principal - investment.contributed;
  const account = options.find((item) => item.id === accountId);
  const money = (value: number) =>
    displayFinancialValue(formatMoney(value, { locale, currency: investment.currency }), shouldMask);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void save(`/api/investments/${investment.id}/close`, 'POST', {
      outcome: isRenewed ? 'renewed' : 'collected',
      finalAmount: amount,
      closedOn,
      ...(isRenewed ? { annualRate: rate, nominalRate: nominal, termMonths: Number(term), payout } : { accountId }),
    });
  }

  return (
    <form className='space-y-4' onSubmit={onSubmit}>
      <fieldset className='space-y-2'>
        <legend className='mb-2 text-sm font-medium text-content-muted'>{t('investments.closeQuestion')}</legend>
        <RadioCard
          name={groupName}
          label={t('investments.collected')}
          help={t('investments.collectedHelp')}
          checked={!isRenewed}
          onSelect={() => setIsRenewed(false)}
        />
        <RadioCard
          name={groupName}
          label={t('investments.renewed')}
          help={t('investments.renewedHelp')}
          checked={isRenewed}
          onSelect={() => setIsRenewed(true)}
        />
      </fieldset>

      {isMonthly ? <p className={financeUi.mutedText}>{t('investments.monthlyCloseHelp')}</p> : null}

      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label={`${t(isRenewed ? 'investments.renewedAmount' : 'investments.receivedAmount')} (${investment.currency})`}>
          <AmountInput value={finalAmount} onChange={setFinalAmount} />
        </Field>
        <Field label={t(isRenewed ? 'investments.renewedOn' : 'investments.receivedOn')}>
          <input
            type='date'
            className={financeUi.input}
            min={investment.start_date}
            value={closedOn}
            onChange={(event) => setClosedOn(event.target.value)}
            required
          />
        </Field>
        {isRenewed ? (
          <RatesAndTerm
            rate={rate}
            nominal={nominal}
            term={term}
            payout={payout}
            onRate={setRate}
            onNominal={setNominal}
            onTerm={setTerm}
          />
        ) : (
          <Field label={t('investments.destinationAccount')} className='sm:col-span-2'>
            <StyledSelect value={accountId} onChange={(event) => setAccountId(event.target.value)} required>
              {options.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </StyledSelect>
          </Field>
        )}
      </div>

      {isRenewed ? <PayoutChoice value={payout} onChange={setPayout} /> : null}

      <Summary
        rows={[
          { label: t('investments.principal'), value: money(investment.principal) },
          ...(investment.payouts_total > 0
            ? [{ label: t('investments.receivedInterest'), value: money(investment.payouts_total) }]
            : []),
          {
            label: t(gain < 0 ? 'investments.difference' : 'investments.realGain'),
            value: money(gain),
            tone: gain < 0 ? 'text-negative' : 'text-positive',
          },
          ...(earlierGain > 0 && !isRenewed
            ? [{ label: t('investments.earlierGain'), value: money(earlierGain), tone: 'text-positive' }]
            : []),
          {
            label: isRenewed
              ? t('investments.newPrincipal')
              : t('investments.entersAccount').replace('{account}', () => account?.name ?? ''),
            value: money(amount),
          },
        ]}
        note={t(isRenewed ? 'investments.renewNote' : 'investments.collectNote')}
      />
      <FormFooter error={error} isPending={isPending} onCancel={props.onCancel} label={t('common.save')} />
    </form>
  );
}

/** Records the next monthly payment of a CDT. */
export function InvestmentPayoutForm({ accounts, investment, ...props }: FormProps & { investment: Investment }) {
  const { t, locale } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { error, isPending, save } = useSave(props);
  const options = accounts.filter((item) => item.is_active && item.currency === investment.currency);
  const number = investment.payouts_count + 1;
  const [amount, setAmount] = useState(String(estimatePayment(investment) || ''));
  const [paidOn, setPaidOn] = useState(() => {
    const today = localDateOnly();
    const due = addMonths(investment.start_date, number);
    return due < today ? due : today;
  });
  const [accountId, setAccountId] = useState(
    (options.find((item) => item.id === investment.account_id) ?? options[0])?.id ?? '',
  );
  const account = options.find((item) => item.id === accountId);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void save(`/api/investments/${investment.id}/payouts`, 'POST', { accountId, amount: Number(amount), paidOn });
  }

  return (
    <form className='space-y-4' onSubmit={onSubmit}>
      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label={`${t('investments.payoutAmount')} (${investment.currency})`}>
          <AmountInput value={amount} onChange={setAmount} />
        </Field>
        <Field label={t('investments.receivedOn')}>
          <input
            type='date'
            className={financeUi.input}
            min={investment.start_date}
            value={paidOn}
            onChange={(event) => setPaidOn(event.target.value)}
            required
          />
        </Field>
        <Field label={t('investments.destinationAccount')} className='sm:col-span-2'>
          <StyledSelect value={accountId} onChange={(event) => setAccountId(event.target.value)} required>
            {options.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </StyledSelect>
        </Field>
      </div>
      <Summary
        rows={[
          {
            label: t('investments.payoutNumber'),
            value: t('investments.payoutProgress')
              .replace('{count}', String(number))
              .replace('{total}', String(investment.term_months)),
          },
          {
            label: t('investments.entersAccount').replace('{account}', () => account?.name ?? ''),
            value: displayFinancialValue(
              formatMoney(Number(amount), { locale, currency: investment.currency }),
              shouldMask,
            ),
            tone: 'text-positive',
          },
        ]}
        note={t('investments.payoutNote')}
      />
      <FormFooter error={error} isPending={isPending} onCancel={props.onCancel} label={t('common.save')} />
    </form>
  );
}
