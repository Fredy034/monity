import assert from 'node:assert/strict';
import test from 'node:test';

import { safeNextPath } from '../../lib/safe-next-path.ts';

test('keeps destinations inside Monity', () => {
  assert.equal(safeNextPath('/es/transactions?type=expense', '/dashboard'), '/es/transactions?type=expense');
});

test('rejects destinations outside Monity', () => {
  for (const value of [null, '', 'https://example.com', '//example.com', '/\\example.com', '/.//example.com', 'javascript:alert(1)']) {
    assert.equal(safeNextPath(value, '/dashboard'), '/dashboard');
  }
});
