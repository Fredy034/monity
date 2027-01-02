const isDevelopment = process.env.NODE_ENV === 'development';

/**
 * Pages pass the nonce of their request, so only the scripts that Monity writes can run inline.
 * Without one, no inline script runs: that is for files and API answers.
 */
export function contentSecurityPolicy(nonce?: string) {
  const captcha = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? ' https://challenges.cloudflare.com' : '';

  return [
    "default-src 'self'",
    `script-src 'self'${nonce ? ` 'nonce-${nonce}'` : ''}${isDevelopment ? " 'unsafe-eval'" : ''}${captcha}`,
    // Charts and colors write style attributes, which a nonce cannot allow.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://lh3.googleusercontent.com",
    "font-src 'self' data:",
    `connect-src 'self'${isDevelopment ? ' ws:' : ''}`,
    `frame-src ${captcha.trim() || "'none'"}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
