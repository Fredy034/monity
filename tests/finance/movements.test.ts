import assert from 'node:assert/strict';
import test from 'node:test';

import { categorySpending, groupByMonth, movementByAccount, readAllRows } from '../../lib/finance/movements.ts';
import { pdfText } from '../../lib/finance/pdf-export.ts';

const base = {
  category_id: null,
  transfer_account_id: null,
  transfer_amount: null,
  transfer_source_currency: null,
  transfer_destination_currency: null,
};
const rows = [
  { ...base, transaction_date: '2026-12-01', account_id: 'bank', category_id: 'food', type: 'expense' as const, amount: '10.50' },
  { ...base, transaction_date: '2026-12-20', account_id: 'bank', category_id: 'food', type: 'expense' as const, amount: 4 },
  { ...base, transaction_date: '2026-11-20', account_id: 'bank', category_id: 'food', type: 'expense' as const, amount: 7 },
  { ...base, transaction_date: '2026-12-02', account_id: 'bank', category_id: 'salary', type: 'income' as const, amount: 100 },
  { ...base, transaction_date: '2026-12-03', account_id: 'cash', type: 'adjustment' as const, amount: -2 },
  {
    ...base,
    transaction_date: '2026-12-04',
    account_id: 'bank',
    type: 'transfer' as const,
    amount: 20,
    transfer_account_id: 'cash',
    transfer_amount: '5.25',
  },
];

test('groups movements by month without mixing months or types', () => {
  const grouped = groupByMonth(rows);
  assert.equal(grouped.length, 5);
  assert.deepEqual(grouped[0], { ...rows[0], amount: 14.5 });
});

test('adds up accounts, with transfers on both sides', () => {
  const totals = movementByAccount(groupByMonth(rows));
  assert.equal(totals.get('bank'), 100 - 14.5 - 7 - 20);
  assert.equal(totals.get('cash'), 3.25);
});

test('budget spending counts one month, one category and one currency', () => {
  const accounts = [{ id: 'bank', currency: 'EUR' }, { id: 'cash', currency: 'USD' }];
  const spent = (currency: string) =>
    categorySpending(groupByMonth(rows), accounts, { categoryId: 'food', month: '2026-12-01', currency });
  assert.equal(spent('EUR'), 14.5);
  assert.equal(spent('USD'), 0);
});

test('reads every row even when the server returns fewer than requested', async () => {
  const source = Array.from({ length: 2300 }, (_, index) => index);
  const result = await readAllRows(async (from, to) => ({
    data: source.slice(from, Math.min(to + 1, from + 500)),
    error: null,
  }));
  assert.deepEqual(result.data, source);

  const failed = await readAllRows(async () => ({ data: null, error: { message: 'down' } }));
  assert.deepEqual(failed, { data: null, error: { message: 'down' } });
});

test('PDF text keeps Spanish characters and replaces what the font lacks', () => {
  assert.equal(pdfText('Año → niñez ¿sí? 5\u00a0€ 😀'), 'Año > niñez ¿sí? 5 € ?');
});
