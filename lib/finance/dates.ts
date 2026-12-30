const monthFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getMonthFormatter(locale: string, monthStyle: 'short' | 'long') {
  const cacheKey = `${locale}:${monthStyle}`;
  const cached = monthFormatterCache.get(cacheKey);
  if (cached) return cached;

  const formatter = new Intl.DateTimeFormat(locale, {
    month: monthStyle,
    timeZone: 'UTC',
  });

  monthFormatterCache.set(cacheKey, formatter);
  return formatter;
}

export function formatMonthLabel(monthNumber: number, locale: string, monthStyle: 'short' | 'long' = 'short') {
  const normalizedMonth = Number.isInteger(monthNumber) ? Math.min(Math.max(monthNumber, 1), 12) : 1;
  return getMonthFormatter(locale, monthStyle).format(new Date(Date.UTC(2000, normalizedMonth - 1, 1)));
}

function pad(value: number) {
  return String(value).padStart(2, '0');
}

/** Calendar date on the person's device. toISOString would give the UTC date, which can be tomorrow. */
export function localDateOnly(date: Date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function localFinancePeriod(date: Date = new Date()) {
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

const dateOnlyFormatterCache = new Map<string, Intl.DateTimeFormat>();

/** Formats YYYY-MM-DD without moving it to another day in time zones behind UTC. */
export function formatDateOnly(value: string, locale: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;

  let formatter = dateOnlyFormatterCache.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    dateOnlyFormatterCache.set(locale, formatter);
  }
  return formatter.format(date);
}
