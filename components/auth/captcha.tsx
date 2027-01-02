'use client';

import Script from 'next/script';
import { useCallback, useEffect, useRef } from 'react';

type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

export const CAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/** Each answer works once. Change the key of this component to ask for another one. */
export function Captcha({ siteKey, locale, onToken }: { siteKey: string; locale: string; onToken: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);

  const show = useCallback(() => {
    if (!container.current || !window.turnstile || widget.current !== null) return;
    widget.current = window.turnstile.render(container.current, {
      sitekey: siteKey,
      language: locale,
      callback: onToken,
      'expired-callback': () => onToken(''),
      'error-callback': () => onToken(''),
    });
  }, [siteKey, locale, onToken]);

  useEffect(() => {
    show();
    return () => {
      if (widget.current !== null) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, [show]);

  return (
    <>
      <Script src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit' onReady={show} />
      <div ref={container} />
    </>
  );
}
