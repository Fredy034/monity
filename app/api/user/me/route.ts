import { NextResponse } from 'next/server';

import { createAdminInsForgeClient } from '@/lib/insforge/client';
import { clearSessionCookies } from '@/lib/insforge/cookies';
import { getErrorMessage, jsonError, readJsonBody } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';
import { logSecurityEvent } from '@/lib/security-log';

type UpdateProfilePayload = {
  displayName?: string;
};

function normalizeDisplayName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replace(/\s+/g, ' ');
  if (!normalized) return null;
  if (normalized.length > 80) return null;
  return normalized;
}

export async function GET() {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  const { client, session } = auth.ctx;

  const { data: profile, error } = await client.database
    .from('user_profiles')
    .select('user_id, email, display_name, status, last_login_at, created_at, updated_at')
    .eq('user_id', session.user.id)
    .maybeSingle();

  if (error) {
    return jsonError(500, 'PROFILE_READ_FAILED', error.message);
  }

  return withSessionCookies(
    NextResponse.json({
      user: session.user,
      profile: profile ?? null,
    }),
    session,
  );
}

export async function PATCH(request: Request) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;

  const { client, session } = auth.ctx;

  let payload: UpdateProfilePayload;
  try {
    payload = await readJsonBody<UpdateProfilePayload>(request);
  } catch (error) {
    return jsonError(400, 'BAD_REQUEST', getErrorMessage(error, 'Invalid request body.'));
  }

  const displayName = normalizeDisplayName(payload.displayName);
  if (!displayName) {
    return jsonError(400, 'VALIDATION_ERROR', 'displayName is required and must be 1-80 characters.');
  }

  const { data, error } = await client.database
    .from('user_profiles')
    .update({ display_name: displayName })
    .eq('user_id', session.user.id)
    .select('user_id, email, display_name, status, last_login_at, created_at, updated_at')
    .single();

  if (error || !data) {
    return jsonError(500, 'PROFILE_UPDATE_FAILED', error?.message ?? 'Could not update profile.');
  }

  return withSessionCookies(NextResponse.json({ profile: data }), session);
}

/** Deletes the account and all its data. It cannot be undone, so the person types their email. */
export async function DELETE(request: Request) {
  const auth = await getApiSessionContext({ withoutLegalAcceptance: true });
  if (!auth.ok) return auth.response;
  const { user } = auth.ctx.session;

  const payload = await readJsonBody<{ email?: unknown }>(request).catch(() => null);
  const confirmation = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!confirmation || confirmation !== user.email.toLowerCase()) {
    return jsonError(400, 'CONFIRMATION_MISMATCH', 'Write the email of this account to confirm.');
  }

  let admin: ReturnType<typeof createAdminInsForgeClient>;
  try {
    admin = createAdminInsForgeClient();
  } catch {
    return jsonError(503, 'ACCOUNT_DELETE_UNAVAILABLE', 'Accounts cannot be deleted right now.');
  }

  const { data, error } = await admin.database.rpc('delete_user_account', { p_user_id: user.id });
  if (error || data !== true) {
    console.error('Could not delete an account:', error?.code);
    return jsonError(500, 'USER_DELETE_FAILED', 'Could not delete the account.');
  }

  logSecurityEvent('account_deleted');
  return clearSessionCookies(NextResponse.json({ success: true }));
}
