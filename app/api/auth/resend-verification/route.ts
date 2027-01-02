import { NextResponse } from 'next/server';

import { refuseWithoutEmailDelivery } from '@/lib/email-delivery';
import { getErrorMessage, jsonError, readJsonBody } from '@/lib/insforge/api';
import { createAuthInsForgeClient } from '@/lib/insforge/auth-client';
import { getAppUrl } from '@/lib/insforge/client';

type ResendPayload = {
  email?: string;
};

export async function POST(request: Request) {
  const refusal = refuseWithoutEmailDelivery();
  if (refusal) return refusal;

  let payload: ResendPayload;

  try {
    payload = await readJsonBody<ResendPayload>(request);
  } catch (error) {
    return jsonError(400, 'BAD_REQUEST', getErrorMessage(error, 'Invalid request body'));
  }

  const email = payload.email?.trim().toLowerCase();

  if (!email) {
    return jsonError(400, 'VALIDATION_ERROR', 'Email is required.');
  }

  const client = await createAuthInsForgeClient();
  const { data, error } = await client.auth.resendVerificationEmail({
    email,
    redirectTo: `${getAppUrl()}/verify-email`,
  });

  if (error || !data) {
    return jsonError(
      error?.statusCode ?? 400,
      error?.error ?? 'VERIFICATION_RESEND_FAILED',
      error?.message ?? 'Could not resend verification email.',
    );
  }

  return NextResponse.json({ success: true, message: data.message });
}
