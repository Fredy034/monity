'use client';

import { Analytics as VercelAnalytics, type BeforeSendEvent } from '@vercel/analytics/next';

/** Counts page visits without what follows the path, which can hold filters or the next page. */
function withoutQuery(event: BeforeSendEvent) {
  return { ...event, url: event.url.split(/[?#]/)[0] };
}

export function Analytics() {
  return <VercelAnalytics beforeSend={withoutQuery} />;
}
