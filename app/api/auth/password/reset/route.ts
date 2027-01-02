import { NextResponse } from 'next/server';

import { refuseWithoutEmailDelivery } from '@/lib/email-delivery';
import { jsonError, readJsonBody } from '@/lib/insforge/api';
import { createAuthInsForgeClient } from '@/lib/insforge/auth-client';
import { persistSessionCookies } from '@/lib/insforge/cookies';
import { upsertUserProfile } from '@/lib/insforge/session';
import { isUserProfileActive } from '@/lib/insforge/session-policy';
import { isPasswordLengthValid } from '@/lib/password';
import { logSecurityEvent } from '@/lib/security-log';

export async function POST(request: Request) {
  const refusal = refuseWithoutEmailDelivery();
  if (refusal) return refusal;

  const payload = await readJsonBody<Record<string, unknown>>(request).catch(() => null);
  const text = (key: string) => (typeof payload?.[key] === 'string' ? payload[key].trim() : '');
  const [email, otp, password] = [text('email').toLowerCase(), text('otp'), text('password')];

  if (!email || !otp) return jsonError(400, 'VALIDATION_ERROR', 'Email and recovery code are required.');
  // Checked first, because using the code spends it.
  if (!isPasswordLengthValid(password)) {
    return jsonError(400, 'PASSWORD_LENGTH', 'The password must have between 8 and 72 characters.');
  }

  const client = await createAuthInsForgeClient();
  const { data, error } = await client.auth.resetPassword({ email, otp, password });
  if (error || !data?.accessToken) {
    return jsonError(error?.statusCode ?? 400, error?.error ?? 'PASSWORD_RESET_FAILED', 'Could not change the password.');
  }

  const profile = await upsertUserProfile({ accessToken: data.accessToken, user: data.user });
  if (!profile) return jsonError(500, 'PROFILE_SYNC_FAILED', 'Could not initialize the application profile.');
  if (!isUserProfileActive(profile)) return jsonError(403, 'ACCOUNT_INACTIVE', 'This account is inactive.');

  logSecurityEvent('password_changed');
  return persistSessionCookies(NextResponse.json({ success: true }), {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken ?? null,
  });
}
