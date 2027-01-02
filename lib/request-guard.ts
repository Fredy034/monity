type GuardRequest = { method: string; headers: { get(name: string): string | null } };

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Browsers say which site sends a request. A change must come from Monity itself. */
function isOwnOrigin(headers: GuardRequest['headers']) {
  const origin = headers.get('origin');
  if (origin !== null) {
    try {
      // The host of the request works for production, previews and local development alike.
      return new URL(origin).host === headers.get('host');
    } catch {
      return false;
    }
  }
  const site = headers.get('sec-fetch-site');
  return site === null || site === 'same-origin' || site === 'none';
}

/** Returns why a request to the API is refused, or null when it can continue. */
export function refuseApiRequest({ method, headers }: GuardRequest) {
  if (SAFE_METHODS.has(method)) return null;
  if (!isOwnOrigin(headers)) return { status: 403, error: 'FOREIGN_ORIGIN', message: 'The request comes from another site.' };

  const type = headers.get('content-type');
  // Another site can send a form or plain text without the permission of the browser, but not JSON.
  if (type !== null && type.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return { status: 415, error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Send the request as application/json.' };
  }
  return null;
}
