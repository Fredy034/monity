import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import { createServerInsForgeClient } from '@/lib/insforge/client';
import { clearSessionCookies } from '@/lib/insforge/cookies';
import { AUTH_ACCESS_COOKIE, AUTH_REFRESH_COOKIE } from '@/lib/insforge/session';

/** Revokes the session in Supabase, which only accepts a valid access token for it. */
async function revokeSession(accessToken: string | undefined, refreshToken: string | undefined) {
  if (accessToken && !(await createServerInsForgeClient(accessToken).auth.signOut()).error) return;
  if (!refreshToken) return;

  const { data } = await createServerInsForgeClient().auth.refreshSession({ refreshToken });
  // Without a new token the session had already ended.
  if (!data?.accessToken) return;
  const { error } = await createServerInsForgeClient(data.accessToken).auth.signOut();
  if (error) console.error('Could not revoke a session:', error.error);
}

export async function POST() {
  const cookieStore = await cookies();
  await revokeSession(cookieStore.get(AUTH_ACCESS_COOKIE)?.value, cookieStore.get(AUTH_REFRESH_COOKIE)?.value);

  const response = NextResponse.json({ success: true, nextStep: '/sign-in' });
  return clearSessionCookies(response);
}
