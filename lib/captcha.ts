/** Checks with Cloudflare Turnstile that a person is signing up. Without a secret key it is off. */
export async function verifyCaptcha(token: unknown, env: Record<string, string | undefined> = process.env) {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (typeof token !== 'string' || !token || token.length > 2048) return false;

  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: token }),
      signal: AbortSignal.timeout(5000),
    });
    return ((await response.json()) as { success?: unknown }).success === true;
  } catch {
    return false;
  }
}
