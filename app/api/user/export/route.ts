import { NextResponse } from 'next/server';

import { jsonError } from '@/lib/insforge/api';
import { createAdminInsForgeClient } from '@/lib/insforge/client';
import { getApiSessionContext, withSessionCookies } from '@/lib/insforge/route-session';

const PAGE_SIZE = 1000;

/** Each table with the columns that give its rows a fixed order, so no page repeats or skips one. */
const TABLES = {
  user_profiles: ['user_id'],
  accounts: ['id'],
  categories: ['id'],
  transactions: ['id'],
  budgets: ['id'],
  investments: ['id'],
  recurring_expenses: ['id'],
  recurring_expense_amounts: ['id'],
  recurring_expense_occurrences: ['id'],
  finance_reminder_settings: ['user_id'],
  finance_reminder_dismissals: ['reminder_key'],
  ai_insight_usage: ['window_start'],
  user_acceptances: ['document', 'version'],
} as const;

/** Everything Monity keeps about the signed-in person, in one file. */
export async function GET() {
  const auth = await getApiSessionContext({ withoutLegalAcceptance: true });
  if (!auth.ok) return auth.response;
  const { session } = auth.ctx;

  // People cannot read ai_insight_usage themselves, so the server reads it, always for one person.
  let admin: ReturnType<typeof createAdminInsForgeClient>;
  try {
    admin = createAdminInsForgeClient();
  } catch {
    return jsonError(503, 'EXPORT_UNAVAILABLE', 'The download is not available.');
  }

  const data: Record<string, unknown[]> = {};
  for (const [table, order] of Object.entries(TABLES)) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      let query = admin.database.from(table).select('*').eq('user_id', session.user.id);
      for (const column of order) query = query.order(column);
      const { data: page, error } = await query.range(from, from + PAGE_SIZE - 1);
      // user_acceptances does not exist until migration 011 is applied.
      if (error?.code === 'PGRST205' || error?.code === '42P01') break;
      if (error) return jsonError(500, 'EXPORT_FAILED', 'Could not prepare the download.');
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
    data[table] = rows;
  }

  const file = { exported_at: new Date().toISOString(), sign_in: session.user, data };
  return withSessionCookies(
    new NextResponse(JSON.stringify(file, null, 2), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="monity-data.json"',
        'Cache-Control': 'no-store',
      },
    }),
    session,
  );
}
