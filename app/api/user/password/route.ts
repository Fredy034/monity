import { NextResponse } from 'next/server';

import { jsonError, readJsonBody } from '@/lib/insforge/api';
import { createAuthInsForgeClient } from '@/lib/insforge/auth-client';
import { persistSessionCookies } from '@/lib/insforge/cookies';
import { getApiSessionContext } from '@/lib/insforge/route-session';
import { isPasswordLengthValid } from '@/lib/password';
import { logSecurityEvent } from '@/lib/security-log';

/** Changes the password and closes the sessions of other devices. */
export async function POST(request: Request) {
  const auth = await getApiSessionContext({ withoutLegalAcceptance: true });
  if (!auth.ok) return auth.response;

  const payload = await readJsonBody<Record<string, unknown>>(request).catch(() => null);
  const current = typeof payload?.currentPassword === 'string' ? payload.currentPassword.trim() : '';
  const password = typeof payload?.newPassword === 'string' ? payload.newPassword.trim() : '';
  if (!current) return jsonError(400, 'VALIDATION_ERROR', 'The current password is required.');
  if (!isPasswordLengthValid(password)) {
    return jsonError(400, 'PASSWORD_LENGTH', 'The password must have between 8 and 72 characters.');
  }

  const client = await createAuthInsForgeClient();
  const { data, error } = await client.auth.changePassword({
    email: auth.ctx.session.user.email,
    current,
    password,
  });
  if (error?.error === 'invalid_credentials') {
    return jsonError(400, 'WRONG_CURRENT_PASSWORD', 'The current password is not correct.');
  }
  if (error || !data?.accessToken) {
    return jsonError(error?.statusCode ?? 400, error?.error ?? 'PASSWORD_CHANGE_FAILED', 'Could not change the password.');
  }

  logSecurityEvent('password_changed');
  return persistSessionCookies(NextResponse.json({ success: true }), {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken ?? null,
  });
}
