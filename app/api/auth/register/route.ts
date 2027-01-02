import { NextResponse } from 'next/server';

import { refuseWithoutEmailDelivery } from '@/lib/email-delivery';
import { getErrorMessage, jsonError, readJsonBody } from '@/lib/insforge/api';
import { createAuthInsForgeClient } from '@/lib/insforge/auth-client';
import { createAdminInsForgeClient, getAppUrl } from '@/lib/insforge/client';
import { persistSessionCookies } from '@/lib/insforge/cookies';
import { upsertUserProfile } from '@/lib/insforge/session';
import { isUserProfileActive } from '@/lib/insforge/session-policy';
import { recordAcceptance } from '@/lib/legal/acceptance';
import { verifyCaptcha } from '@/lib/captcha';
import { getLegalConfig } from '@/lib/legal/config';
import { isPasswordLengthValid } from '@/lib/password';
import { logSecurityEvent } from '@/lib/security-log';

type RegisterPayload = {
  email?: string;
  password?: string;
  name?: string;
  legalVersion?: string;
  captchaToken?: string;
};

export async function POST(request: Request) {
  const refusal = refuseWithoutEmailDelivery();
  if (refusal) return refusal;

  let payload: RegisterPayload;

  try {
    payload = await readJsonBody<RegisterPayload>(request);
  } catch (error) {
    return jsonError(400, 'BAD_REQUEST', getErrorMessage(error, 'Invalid request body'));
  }

  const email = payload.email?.trim().toLowerCase();
  const password = payload.password?.trim();
  const name = payload.name?.trim();

  if (!email || !password) {
    return jsonError(400, 'VALIDATION_ERROR', 'Email and password are required.');
  }

  if (!isPasswordLengthValid(password)) {
    return jsonError(400, 'PASSWORD_LENGTH', 'The password must have between 8 and 72 characters.');
  }

  const legal = getLegalConfig();
  if (legal && payload.legalVersion !== legal.version) {
    return jsonError(400, 'LEGAL_ACCEPTANCE_REQUIRED', 'Accept the legal texts to continue.');
  }

  if (!(await verifyCaptcha(payload.captchaToken))) {
    logSecurityEvent('captcha_failed');
    return jsonError(400, 'CAPTCHA_FAILED', 'Could not verify that you are a person.');
  }

  const client = await createAuthInsForgeClient();
  const { data, error } = await client.auth.signUp({
    email,
    password,
    name: name || undefined,
    redirectTo: `${getAppUrl()}/verify-email`,
  });

  if (error || !data) {
    return jsonError(
      error?.statusCode ?? 400,
      error?.error ?? 'REGISTRATION_FAILED',
      error?.message ?? 'Could not create account.',
    );
  }

  if (legal && data.user) {
    // Without a session yet, only the server can save it. If this fails, Monity asks again after sign-in.
    try {
      await recordAcceptance(createAdminInsForgeClient(), data.user.id, 'legal', legal.version);
    } catch {
      console.error('Could not save the acceptance of a new account.');
    }
  }

  const response = NextResponse.json(
    {
      user: data.user ?? null,
      requiresVerification: Boolean(data.requireEmailVerification),
      nextStep: data.accessToken ? '/dashboard' : '/verify-email',
    },
    { status: 201 },
  );

  if (data.accessToken && data.user) {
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

    persistSessionCookies(response, {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken ?? null,
    });
  }

  return response;
}
