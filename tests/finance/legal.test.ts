import assert from 'node:assert/strict';
import test from 'node:test';

import { getLegalConfig } from '../../lib/legal/config.ts';

const complete = {
  LEGAL_VERSION: '2027-01-15',
  LEGAL_EFFECTIVE_DATE: '2027-01-15',
  LEGAL_LOCATION: 'Ciudad Ficticia',
  LEGAL_PHONE: '+57 300 000 0000',
  LEGAL_CONTROLLER: 'Persona Ficticia',
  LEGAL_CONTACT_EMAIL: 'contacto@example.com',
  LEGAL_DATA_REGIONS: 'Estados Unidos',
};

test('the legal drafts stay hidden until every value is set', () => {
  assert.equal(getLegalConfig({}), null);
  for (const key of Object.keys(complete)) assert.equal(getLegalConfig({ ...complete, [key]: ' ' }), null, key);
  assert.equal(getLegalConfig({ ...complete, LEGAL_EFFECTIVE_DATE: 'pronto' }), null);
  assert.equal(getLegalConfig(complete)?.version, '2027-01-15');
});
