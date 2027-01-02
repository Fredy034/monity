import { NextResponse } from 'next/server';

import { refuseWithoutEmailDelivery } from '@/lib/email-delivery';
import { jsonError, readJsonBody } from '@/lib/insforge/api';
import { createAuthInsForgeClient } from '@/lib/insforge/auth-client';

export async function POST(request: Request) {
  const refusal = refuseWithoutEmailDelivery();
  if (refusal) return refusal;

  const payload = await readJsonBody<{ email?: unknown }>(request).catch(() => null);
  const email = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!email) return jsonError(400, 'VALIDATION_ERROR', 'Email is required.');

  const client = await createAuthInsForgeClient();
  const { error } = await client.auth.sendPasswordReset(email);
  if (error) console.error('Could not send a recovery code:', error.error);
  // The answer is always the same, so it does not reveal who has an account.
  return NextResponse.json({ success: true });
}
