import type { createServerInsForgeClient } from '@/lib/insforge/client';

import { getLegalConfig } from './config';

type Client = ReturnType<typeof createServerInsForgeClient>;
type AcceptedDocument = 'legal' | 'ai_analysis';

/** Change it when the notice shown before an AI analysis changes, so it is shown again. */
export const AI_NOTICE_VERSION = '2027-01';

export async function hasAccepted(client: Client, userId: string, document: AcceptedDocument, version: string) {
  const { data, error } = await client.database
    .from('user_acceptances')
    .select('version')
    .eq('user_id', userId)
    .eq('document', document)
    .eq('version', version)
    .maybeSingle();
  return { accepted: Boolean(data), error };
}

export async function recordAcceptance(client: Client, userId: string, document: AcceptedDocument, version: string) {
  const { error } = await client.database
    .from('user_acceptances')
    .insert([{ user_id: userId, document, version }]);
  // 23505: it was already accepted, and the first date is the one that counts.
  return { error: error && error.code !== '23505' ? error : null };
}

export async function needsLegalAcceptance(client: Client, userId: string) {
  const legal = getLegalConfig();
  if (!legal) return false;
  const { accepted, error } = await hasAccepted(client, userId, 'legal', legal.version);
  if (error) {
    // A failed read must not lock everyone out of their own data.
    console.error('Could not read the acceptance of the legal texts:', error.code);
    return false;
  }
  return !accepted;
}
