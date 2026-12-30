/** Keeps a post-login destination only when it is a path inside Monity. */
export function safeNextPath(value: string | null | undefined, fallback: string) {
  if (!value || !value.startsWith('/')) return fallback;

  try {
    const base = 'https://monity.invalid';
    const url = new URL(value, base);
    if (url.origin !== base || url.pathname.startsWith('//')) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
