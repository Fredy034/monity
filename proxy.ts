import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { DEFAULT_LOCALE, LOCALE_COOKIE_NAME, isSupportedLocale } from '@/lib/i18n/config';
import { refuseApiRequest } from '@/lib/request-guard';
import { logSecurityEvent } from '@/lib/security-log';

function detectPreferredLocale(request: NextRequest) {
  const cookieLocale = request.cookies.get(LOCALE_COOKIE_NAME)?.value;
  if (isSupportedLocale(cookieLocale)) return cookieLocale;

  const acceptLanguage = request.headers.get('accept-language')?.toLowerCase() ?? '';
  if (acceptLanguage.includes('es')) return 'es' as const;
  return DEFAULT_LOCALE;
}

function getLocaleSegment(pathname: string) {
  const segment = pathname.split('/').filter(Boolean)[0];
  return isSupportedLocale(segment) ? segment : null;
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith('/api/')) {
    const refusal = refuseApiRequest(request);
    if (!refusal) return NextResponse.next();
    const { status, ...body } = refusal;
    logSecurityEvent('request_refused', { code: refusal.error });
    return NextResponse.json({ ...body, statusCode: status }, { status });
  }

  const localeInPath = getLocaleSegment(pathname);

  if (!localeInPath) {
    const locale = detectPreferredLocale(request);
    const target = new URL(`/${locale}${pathname}${search}`, request.url);
    return NextResponse.redirect(target);
  }

  const internalPathname = pathname.replace(new RegExp(`^/${localeInPath}(?=/|$)`), '') || '/';
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-monity-locale', localeInPath);

  const target = new URL(`${internalPathname}${search}`, request.url);
  return NextResponse.rewrite(target, {
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: ['/((?!api|_next|.*\\..*).*)', '/api/:path*'],
};
