import assert from 'node:assert/strict';
import test from 'node:test';

import { addMonths, estimatePayment, estimatePendingGain, investedByCurrency, investmentError, nominalRate, termProgress } from '../../lib/finance/investments.ts';
import { parseInvestmentClosePayload, parseInvestmentPayload, parseInvestmentPayoutPayload } from '../../lib/finance/validation.ts';

const id = '11111111-2222-3333-4444-555555555555';

const cdt = { principal: 200_000, annual_rate: 10, nominal_rate: null, term_months: 12, payout: 'maturity' as const, currency: 'COP' };

test('the gain follows the effective annual rate, without cents in pesos', () => {
  assert.equal(estimatePayment(cdt), 20_000);
  assert.equal(estimatePayment({ ...cdt, principal: 500_000, annual_rate: 9, term_months: 6 }), 22_015);
  assert.equal(estimatePayment({ ...cdt, principal: 500, annual_rate: 9, term_months: 6, currency: 'USD' }), 22.02);
  assert.equal(estimatePayment({ ...cdt, annual_rate: 0 }), 0);
});

test('monthly interest does not earn more interest, and what was paid is no longer pending', () => {
  // What a bank answers for 500,000 pesos at 11.8 % effective: 11.206 % nominal and 56,028 of interest.
  const monthly = { ...cdt, principal: 500_000, annual_rate: 11.8, payout: 'monthly' as const };
  assert.equal(nominalRate(11.8, 1), 11.206);
  assert.equal(nominalRate(11.8, 12), 11.8);
  assert.equal(estimatePendingGain(monthly), 56_028);
  assert.equal(estimatePendingGain({ ...monthly, nominal_rate: 11.206 }), 56_028);
  assert.equal(estimatePendingGain({ ...monthly, payouts_count: 11 }), 4_669);
  assert.equal(estimatePendingGain({ ...monthly, payouts_count: 12 }), 0);
});

test('the nominal rate of the bank wins over the effective one', () => {
  assert.equal(estimatePayment({ ...cdt, nominal_rate: 12, payout: 'monthly' }), 2_000);
  assert.equal(estimatePayment({ ...cdt, nominal_rate: 9, term_months: 6 }), 9_000);
});

test('a monthly payment needs an account, an amount and a date', () => {
  const valid = { accountId: id, amount: 1_594.83, paidOn: '2026-11-15' };
  assert.equal(parseInvestmentPayoutPayload(valid).ok, true);
  for (const change of [{ accountId: '' }, { amount: 0 }, { amount: 1e13 }, { paidOn: 'hoy' }]) {
    assert.equal(parseInvestmentPayoutPayload({ ...valid, ...change }).ok, false, JSON.stringify(change));
  }
});

test('a term ends on the same day, or on the last one of a shorter month', () => {
  assert.equal(addMonths('2026-10-15', 12), '2027-10-15');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2026-08-31', 6), '2027-02-28');
});

test('the progress stays between the start and the end', () => {
  assert.deepEqual(termProgress('2026-09-01', '2027-03-01', '2027-01-02'), { daysLeft: 58, percent: 68 });
  assert.deepEqual(termProgress('2026-09-01', '2027-03-01', '2026-08-01'), { daysLeft: 212, percent: 0 });
  assert.deepEqual(termProgress('2026-09-01', '2027-03-01', '2028-01-01'), { daysLeft: 0, percent: 100 });
});

test('only active investments count, and currencies are not mixed', () => {
  const base = { annual_rate: 10, nominal_rate: null, term_months: 12, payout: 'maturity' as const };
  const totals = investedByCurrency([
    { ...base, status: 'active', currency: 'COP', principal: 200_000 },
    { ...base, status: 'active', currency: 'COP', principal: 100_000 },
    { ...base, status: 'collected', currency: 'COP', principal: 900_000 },
    { ...base, status: 'active', currency: 'USD', principal: 100 },
  ]);
  assert.deepEqual([...totals], [['COP', { invested: 300_000, gain: 30_000 }], ['USD', { invested: 100, gain: 10 }]]);
});

test('an investment needs an account, an amount, a rate, a date and a term', () => {
  const valid = { accountId: id, principal: 200_000, annualRate: '10.5', startDate: '2026-10-15', termMonths: 12, isDeducted: true };
  assert.equal(parseInvestmentPayload(valid).ok, true);
  for (const change of [
    { accountId: 'x' }, { principal: 0 }, { principal: 1e13 }, { annualRate: '' }, { annualRate: 101 },
    { startDate: '2027-02-30' }, { termMonths: 1.5 }, { termMonths: 121 }, { isDeducted: 'yes' }, { payout: 'weekly' }, { nominalRate: 'x' }, { nominalRate: -1 },
  ]) {
    assert.equal(parseInvestmentPayload({ ...valid, ...change }).ok, false, JSON.stringify(change));
  }
});

test('each way to end an investment asks for its own data', () => {
  const common = { finalAmount: 219_200, closedOn: '2027-10-15' };
  const collected = parseInvestmentClosePayload({ ...common, outcome: 'collected', accountId: id });
  assert.equal(collected.ok && collected.action, 'collect_investment');
  const renewed = parseInvestmentClosePayload({ ...common, outcome: 'renewed', annualRate: 9, termMonths: 6 });
  assert.equal(renewed.ok && renewed.action, 'renew_investment');
  assert.equal(parseInvestmentClosePayload({ ...common, outcome: 'collected' }).ok, false);
  assert.equal(parseInvestmentClosePayload({ ...common, outcome: 'renewed' }).ok, false);
  assert.equal(parseInvestmentClosePayload({ ...common, outcome: 'other', accountId: id }).ok, false);
});

test('only the known rules of the database reach the person', () => {
  assert.equal(investmentError({ message: 'INVESTMENT_RENEWED' }, 'X').status, 409);
  assert.deepEqual(investmentError({ message: 'relation missing' }, 'X'), { status: 500, message: 'relation missing', code: 'X' });
});
