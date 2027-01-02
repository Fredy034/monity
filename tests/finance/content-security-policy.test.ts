import assert from 'node:assert/strict';
import test from 'node:test';

import { contentSecurityPolicy } from '../../lib/content-security-policy.ts';

const scripts = (policy: string) => policy.split('; ').find((rule) => rule.startsWith('script-src'));

test('only the scripts with the nonce of the request run inline', () => {
  assert.equal(scripts(contentSecurityPolicy('abc')), "script-src 'self' 'nonce-abc'");
  assert.equal(scripts(contentSecurityPolicy()), "script-src 'self'");
});
