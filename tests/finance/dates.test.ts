import assert from 'node:assert/strict';
import test from 'node:test';

import { formatDateOnly, localDateOnly, localFinancePeriod } from '../../lib/finance/dates.ts';

test('uses the calendar date of the device, not the UTC date', () => {
  const lateEvening = new Date(2026, 11, 31, 23, 30);
  assert.equal(localDateOnly(lateEvening), '2026-12-31');
  assert.deepEqual(localFinancePeriod(lateEvening), { year: 2026, month: 12 });
});

test('formats a stored date without shifting its day', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Bogota';
  try {
    assert.equal(formatDateOnly('2026-12-01', 'es'), '1 dic 2026');
    assert.equal(formatDateOnly('not-a-date', 'es'), 'not-a-date');
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
