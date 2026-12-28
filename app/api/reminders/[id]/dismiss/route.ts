import { NextResponse } from 'next/server';

import { jsonError } from '@/lib/insforge/api';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await getApiSessionContext();
  if (!auth.ok) return auth.response;
  const { client, session } = auth.ctx;
  const { id } = await context.params;
  let reminderKey: string;
  try { reminderKey = decodeURIComponent(id); }
  catch { return jsonError(400, 'INVALID_REMINDER', 'Reminder id is invalid.'); }
  if (reminderKey.length > 300 || !/^(recurring|budget):/.test(reminderKey)) {
    return jsonError(400, 'INVALID_REMINDER', 'Reminder id is invalid.');
  }
  const { error } = await client.database.from('finance_reminder_dismissals')
    .upsert([{ user_id: session.user.id, reminder_key: reminderKey }], { onConflict: 'user_id,reminder_key' });
  if (error) return jsonError(500, 'REMINDER_DISMISS_FAILED', error.message);
  return withSessionCookies(NextResponse.json({ success: true }), session);
}
