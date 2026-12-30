import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { ApiError } from '../../lib/api-client.ts';
import { apiErrorText, VALIDATION_ERROR_TEXT } from '../../lib/i18n/api-errors.ts';

test('translates every message the finance validators can return', () => {
  const source = readFileSync(new URL('../../lib/finance/validation.ts', import.meta.url), 'utf8');
  const messages = [...source.matchAll(/message: '([^']+)'/g)].map((match) => match[1]);

  assert.ok(messages.length > 20);
  for (const message of messages) assert.ok(VALIDATION_ERROR_TEXT[message], `Missing translation: ${message}`);
});

test('explains known errors in the active language', () => {
  const error = new ApiError(400, 'VALIDATION_ERROR', 'Amount must be greater than 0.');
  assert.equal(apiErrorText(error, 'es', 'Respaldo'), 'El monto debe ser mayor que 0.');
  assert.equal(apiErrorText(new ApiError(400, 'invalid_credentials', 'x'), 'es', 'Respaldo'), 'El correo o la contraseña no son correctos.');
});

test('uses the screen message instead of raw server text for unknown errors', () => {
  assert.equal(apiErrorText(new ApiError(500, 'ACCOUNTS_READ_FAILED', 'relation missing'), 'es', 'Respaldo'), 'Respaldo');
  assert.equal(apiErrorText(new Error('boom'), 'es', 'Respaldo'), 'Respaldo');
});
