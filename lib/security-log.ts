type SecurityEvent =
  | 'api_error'
  | 'login_failed'
  | 'account_inactive'
  | 'captcha_failed'
  | 'request_refused'
  | 'password_changed'
  | 'account_deleted'
  | 'recurring_job_failed';

/** Database messages can quote what a person wrote, so quoted text and row values are removed. */
export function redactDetail(detail: string) {
  return detail.replace(/"[^"]*"|'[^']*'|\([^)]*\)/g, '…').slice(0, 300);
}

/**
 * One line of JSON for each event, to search it or create an alert in Vercel.
 * Never pass an email, a name, an amount, an identifier of a person or a token.
 */
export function logSecurityEvent(event: SecurityEvent, fields: Record<string, string | number | undefined> = {}) {
  console.error(JSON.stringify({ event, ...fields }));
}
