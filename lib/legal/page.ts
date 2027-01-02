import { redirect } from 'next/navigation';

import { withLocale } from '@/lib/i18n';
import type { AppLocale } from '@/lib/i18n/config';
import { createServerInsForgeClient } from '@/lib/insforge/client';
import type { ResolvedSession } from '@/lib/insforge/session';

import { needsLegalAcceptance } from './acceptance';

/** Sends a signed-in person to accept the current legal texts before using the app. */
export async function requireLegalAcceptance(session: ResolvedSession, locale: AppLocale) {
  if (await needsLegalAcceptance(createServerInsForgeClient(session.accessToken), session.user.id)) {
    redirect(withLocale(locale, '/legal/accept'));
  }
}
