import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import { jsonError } from '@/lib/insforge/api';
import { createAuthInsForgeClient } from '@/lib/insforge/auth-client';
import { persistSessionCookies } from '@/lib/insforge/cookies';
import { AUTH_REFRESH_COOKIE, upsertUserProfile } from '@/lib/insforge/session';
import { isUserProfileActive } from '@/lib/insforge/session-policy';

export async function POST() {
  // Only from the cookie: a token sent in the body could belong to someone else.
  const refreshToken = (await cookies()).get(AUTH_REFRESH_COOKIE)?.value;

  if (!refreshToken) {
    return jsonError(401, 'UNAUTHENTICATED', 'You must be signed in to access this resource.');
  }

  const client = await createAuthInsForgeClient();
  const { data, error } = await client.auth.refreshSession({ refreshToken });

  if (error || !data?.accessToken || !data.user) {
    return jsonError(
      error?.statusCode ?? 401,
      error?.error ?? 'REFRESH_FAILED',
      error?.message ?? 'Session refresh failed.',
    );
  }

  const profile = await upsertUserProfile({
    accessToken: data.accessToken,
    user: data.user,
  });

  if (!profile) {
    return jsonError(500, 'PROFILE_SYNC_FAILED', 'Could not initialize the application profile.');
  }

  if (!isUserProfileActive(profile)) {
    return jsonError(403, 'ACCOUNT_INACTIVE', 'This account is inactive.');
  }

  const response = NextResponse.json({ user: data.user, nextStep: '/dashboard' });
  persistSessionCookies(response, {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken ?? refreshToken,
  });

  return response;
}
