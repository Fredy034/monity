import { NextResponse } from 'next/server';

import { applyRecurringForAllUsers, currentExecutionTime } from '@/lib/finance/recurring';
import { jsonError } from '@/lib/insforge/api';
import { logSecurityEvent } from '@/lib/security-log';
import { createAdminInsForgeClient } from '@/lib/insforge/client';

function resolveCronToken(request: Request) {
  const headerToken = request.headers.get('x-cron-token');
  if (headerToken) return headerToken;

  const authHeader = request.headers.get('authorization');
  if (authHeader?.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }

  return null;
}

export async function POST(request: Request) {
  const requiredCronToken = process.env.CRON_SECRET ?? process.env.RECURRING_CRON_TOKEN ?? null;
  const providedToken = resolveCronToken(request);

  if (!requiredCronToken || !providedToken || providedToken !== requiredCronToken) {
    return jsonError(401, 'UNAUTHORIZED', 'Missing or invalid cron token.');
  }

  let client: ReturnType<typeof createAdminInsForgeClient>;
  try {
    client = createAdminInsForgeClient();
  } catch {
    return jsonError(503, 'RECURRING_ADMIN_NOT_CONFIGURED', 'Recurring scheduler credentials are not configured.');
  }
  const executionTime = currentExecutionTime();

  const { data, error, failedRates } = await applyRecurringForAllUsers(client, executionTime);

  if (error) {
    logSecurityEvent('recurring_job_failed');
    return jsonError(500, 'RECURRING_JOB_FAILED', error.message);
  }

  // It waits for migration 011 and never stops the job.
  const purge = await client.database.rpc('purge_technical_records');
  if (purge.error) console.error('Could not delete old technical records:', purge.error.code);

  const result = Array.isArray(data) ? data[0] : null;
  const processedUsers = Number(result?.processed_users ?? 0);
  // Absent until migration 010 is applied.
  const failedUsers = Number(result?.failed_users ?? 0);
  if (failedUsers > 0 || failedRates > 0) {
    logSecurityEvent('recurring_job_failed', { failedUsers, failedRates });
  }

  return NextResponse.json({
    data: {
      execution_time: executionTime,
      processed_users: processedUsers,
      failed_users: failedUsers,
      failed_rates: failedRates,
    },
  });
}

export const GET = POST;
