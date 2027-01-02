import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import { jsonError } from './api';
import { createServerInsForgeClient } from './client';
import { persistSessionCookies } from './cookies';
import { type ResolvedSession, getResolvedSessionFromCookies } from './session';
import { isSessionActive } from './session-policy';
import { needsLegalAcceptance } from '@/lib/legal/acceptance';

export type ApiSessionContext = {
  session: ResolvedSession;
  client: ReturnType<typeof createServerInsForgeClient>;
};

/** People who have not accepted the legal texts can still download or delete their data. */
export async function getApiSessionContext(options: { withoutLegalAcceptance?: boolean } = {}): Promise<
  { ok: true; ctx: ApiSessionContext } | { ok: false; response: NextResponse }
> {
  const cookieStore = await cookies();
  const session = await getResolvedSessionFromCookies(cookieStore);

  if (!session) {
    return {
      ok: false,
      response: jsonError(401, 'UNAUTHENTICATED', 'You must be signed in to access this resource.'),
    };
  }

  if (!isSessionActive(session)) {
    return {
      ok: false,
      response: jsonError(403, 'ACCOUNT_INACTIVE', 'This account is inactive.'),
    };
  }

  const client = createServerInsForgeClient(session.accessToken);

  if (!options.withoutLegalAcceptance && (await needsLegalAcceptance(client, session.user.id))) {
    return {
      ok: false,
      response: jsonError(403, 'LEGAL_ACCEPTANCE_REQUIRED', 'Accept the legal texts to continue.'),
    };
  }

  return {
    ok: true,
    ctx: { session, client },
  };
}

export function withSessionCookies(response: NextResponse, session: ResolvedSession) {
  return persistSessionCookies(response, {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
  });
}
