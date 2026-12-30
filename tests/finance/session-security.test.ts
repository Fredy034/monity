import assert from 'node:assert/strict';
import test from 'node:test';

import * as sessionSecurity from '../../lib/insforge/session-policy.ts';

test('rejects an inactive application session', () => {
  const isSessionActive = (sessionSecurity as Record<string, unknown>).isSessionActive;
  assert.equal(typeof isSessionActive, 'function');

  assert.equal(
    (isSessionActive as (session: { user: { accountStatus: string } }) => boolean)({
      user: { accountStatus: 'inactive' },
    }),
    false,
  );
});

test('allows an active application session', () => {
  const isSessionActive = (sessionSecurity as Record<string, unknown>).isSessionActive;
  assert.equal(typeof isSessionActive, 'function');

  assert.equal(
    (isSessionActive as (session: { user: { accountStatus: string } }) => boolean)({
      user: { accountStatus: 'active' },
    }),
    true,
  );
});

test('establishes sessions only for a present active profile', () => {
  const isUserProfileActive = (sessionSecurity as Record<string, unknown>).isUserProfileActive;
  assert.equal(typeof isUserProfileActive, 'function');

  const check = isUserProfileActive as (profile: { status: string } | null) => boolean;
  assert.equal(check(null), false);
  assert.equal(check({ status: 'inactive' }), false);
  assert.equal(check({ status: 'active' }), true);
});

test('recovers when concurrent first-login profile creation loses the insert race', async () => {
  const synchronizeUserProfile = (sessionSecurity as Record<string, unknown>).synchronizeUserProfile;
  assert.equal(typeof synchronizeUserProfile, 'function');

  const updateResults = [
    { data: null, error: null },
    { data: { user_id: 'user-1', status: 'active' }, error: null },
  ];
  let updateIndex = 0;
  const operations: string[] = [];
  const client = {
    database: {
      from: () => ({
        update: () => ({
          eq: () => ({
            select: () => ({
              maybeSingle: async () => {
                operations.push('update');
                return updateResults[updateIndex++];
              },
            }),
          }),
        }),
        insert: async () => {
          operations.push('insert-conflict');
          return { error: { message: 'duplicate key' } };
        },
      }),
    },
  };

  const result = await (
    synchronizeUserProfile as (
      client: unknown,
      userId: string,
      fields: Record<string, unknown>,
    ) => Promise<unknown>
  )(client, 'user-1', { email: 'user@example.com' });

  assert.deepEqual(operations, ['update', 'insert-conflict', 'update']);
  assert.deepEqual(result, { user_id: 'user-1', status: 'active' });
});

test('creates a first profile without asking the insert to return the row', async () => {
  const operations: string[] = [];
  const profile = { user_id: 'user-2', status: 'active' };
  const client = {
    database: {
      from: () => ({
        update: () => ({
          eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
        }),
        insert: (rows: Array<Record<string, unknown>>) => {
          operations.push(`insert:${rows[0].user_id}`);
          const result = Promise.resolve({ error: null });
          return Object.assign(result, {
            select: () => assert.fail('RLS rejects a profile insert that returns the new row'),
          });
        },
        select: () => ({
          eq: (_column: string, value: string) => ({
            maybeSingle: async () => {
              operations.push(`read:${value}`);
              return { data: profile, error: null };
            },
          }),
        }),
      }),
    },
  };

  const result = await sessionSecurity.synchronizeUserProfile(client, 'user-2', { email: 'user@example.com' });

  assert.deepEqual(operations, ['insert:user-2', 'read:user-2']);
  assert.deepEqual(result, profile);
});
