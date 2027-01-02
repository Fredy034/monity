import { NextResponse } from 'next/server';

import { logSecurityEvent, redactDetail } from '@/lib/security-log';

/** The detail of a server failure stays in the log: it can name tables and rules of the database. */
export function jsonError(status: number, error: string, detail: string, nextActions?: string) {
  let message = detail;
  if (status >= 500) {
    logSecurityEvent('api_error', { code: error, status, detail: redactDetail(detail) });
    message = 'The request could not be completed. Try again later.';
  } else if (error === 'ACCOUNT_INACTIVE') {
    logSecurityEvent('account_inactive');
  }

  return NextResponse.json(
    {
      error,
      message,
      statusCode: status,
      ...(nextActions ? { nextActions } : {}),
    },
    { status },
  );
}

export function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
}

export async function readJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new Error('Invalid JSON body');
  }
}
