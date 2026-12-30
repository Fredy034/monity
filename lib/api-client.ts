export const SESSION_EXPIRED_EVENT = 'monity:session-expired';
export const SESSION_ACTIVE_EVENT = 'monity:session-active';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, code: string | null, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type ApiRequestOptions = Omit<RequestInit, 'body'> & { body?: unknown };

function notifySession(eventName: string) {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(eventName));
}

/** Calls a Monity route. Any failure, including a lost connection, is an ApiError. */
export async function apiRequest(path: string, { body, headers, ...options }: ApiRequestOptions = {}) {
  let response: Response;

  try {
    response = await fetch(path, {
      ...options,
      headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Network request failed.');
  }

  if (response.ok) {
    notifySession(SESSION_ACTIVE_EVENT);
    return response;
  }

  const payload = (await response.json().catch(() => null)) as { error?: unknown; message?: unknown } | null;
  const code = typeof payload?.error === 'string' ? payload.error : null;
  if (code === 'UNAUTHENTICATED') notifySession(SESSION_EXPIRED_EVENT);
  throw new ApiError(response.status, code, typeof payload?.message === 'string' ? payload.message : '');
}

export async function apiJson<T>(path: string, options?: ApiRequestOptions): Promise<T> {
  const response = await apiRequest(path, options);
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'The server response could not be read.');
  }
}
