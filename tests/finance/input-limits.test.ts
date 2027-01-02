import assert from 'node:assert/strict';
import test from 'node:test';

import { parseAccountPayload, parseTransactionFilters, parseTransactionPayload, parseUuid } from '../../lib/finance/validation.ts';
import { logSecurityEvent, redactDetail } from '../../lib/security-log.ts';

const id = '11111111-2222-3333-4444-555555555555';

test('texts are accepted up to their limit', () => {
  const account = (length: number) => parseAccountPayload({ name: 'a'.repeat(length), type: 'bank' }).ok;
  assert.deepEqual([account(120), account(121)], [true, false]);
  const base = { accountId: id, categoryId: id, type: 'expense', amount: 1, transactionDate: '2027-01-01' };
  const transaction = (length: number) => parseTransactionPayload({ ...base, description: 'a'.repeat(length) }).ok;
  assert.deepEqual([transaction(500), transaction(501)], [true, false]);
  assert.equal(parseTransactionPayload({ ...base, categoryId: 'x' }).ok, false);
});

test('identifiers and dates are checked before they reach the database', () => {
  assert.equal(parseUuid(id), id);
  for (const value of ['', 'x', `${id},amount.gt.0`, 1, null]) assert.equal(parseUuid(value), null);
  assert.equal(parseTransactionFilters(new URLSearchParams({ accountId: 'x' })), null);
  assert.equal(parseTransactionFilters(new URLSearchParams({ fromDate: '2027-02-30' })), null);
  assert.equal(parseTransactionFilters(new URLSearchParams({ accountId: id, fromDate: '' }))?.accountId, id);
});

test('the log does not keep what a person wrote', (t) => {
  const detail = redactDetail('invalid input "ana@example.com": Key (email)=(ana@example.com) already exists');
  assert.doesNotMatch(detail, /ana/);
  const write = t.mock.method(console, 'error', () => {});
  logSecurityEvent('login_failed', { status: 400 });
  assert.deepEqual(JSON.parse(String(write.mock.calls[0].arguments[0])), { event: 'login_failed', status: 400 });
});
