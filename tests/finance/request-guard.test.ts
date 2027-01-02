import assert from 'node:assert/strict';
import test from 'node:test';

import { refuseApiRequest } from '../../lib/request-guard.ts';
import { verifyCaptcha } from '../../lib/captcha.ts';

const check = (method: string, headers: Record<string, string>) =>
  refuseApiRequest({ method, headers: new Headers({ host: 'monity.example', ...headers }) })?.status ?? 200;

test('only Monity itself can change data from a browser', () => {
  const json = { 'content-type': 'application/json' };
  assert.equal(check('POST', { ...json, origin: 'https://monity.example' }), 200);
  assert.equal(check('POST', { ...json, origin: 'https://other.example' }), 403);
  assert.equal(check('POST', { ...json, origin: 'null' }), 403);
  assert.equal(check('DELETE', { 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(check('POST', { origin: 'https://monity.example', 'content-type': 'text/plain' }), 415);
  assert.equal(check('GET', { origin: 'https://other.example' }), 200);
  // Vercel and scripts do not send an origin.
  assert.equal(check('POST', {}), 200);
});

test('the sign-up check is off without a key and strict with one', async (t) => {
  assert.equal(await verifyCaptcha(undefined, {}), true);
  const env = { TURNSTILE_SECRET_KEY: 'secret' };
  const reply = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true }));
  assert.equal(await verifyCaptcha(undefined, env), false);
  assert.equal(reply.mock.callCount(), 0);
  assert.equal(await verifyCaptcha('token', env), true);
  reply.mock.mockImplementation(async () => Response.json({ success: false }));
  assert.equal(await verifyCaptcha('token', env), false);
  reply.mock.mockImplementation(async () => { throw new Error('offline'); });
  assert.equal(await verifyCaptcha('token', env), false);
});
