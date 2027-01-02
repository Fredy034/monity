import { NextResponse } from 'next/server';

import { jsonError, readJsonBody } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';
import { recordAcceptance } from '@/lib/legal/acceptance';
import { getLegalConfig } from '@/lib/legal/config';

export async function POST(request: Request) {
  const auth = await getApiSessionContext({ withoutLegalAcceptance: true });
  if (!auth.ok) return auth.response;

  const payload = await readJsonBody<{ version?: unknown }>(request).catch(() => null);
  const legal = getLegalConfig();
  // The person must accept the version they read, not one published meanwhile.
  if (!legal || payload?.version !== legal.version) {
    return jsonError(409, 'LEGAL_VERSION_CHANGED', 'The legal texts changed. Read them again.');
  }

  const { client, session } = auth.ctx;
  const { error } = await recordAcceptance(client, session.user.id, 'legal', legal.version);
  if (error) return jsonError(500, 'LEGAL_ACCEPTANCE_FAILED', 'Could not save the acceptance.');
  return withSessionCookies(NextResponse.json({ success: true }, { status: 201 }), session);
}
