import { buttonClass } from '@/components/ui/button';

const control =
  'h-11 w-full rounded-xl border border-line bg-surface-muted px-3 text-base text-content outline-none transition placeholder:text-content-subtle focus:border-action focus:bg-surface focus:ring-4 focus:ring-action/15 disabled:cursor-not-allowed disabled:opacity-70 sm:text-sm';

/** Colours come from the tokens in app/globals.css, so these classes need no dark: variants. */
export const financeUi = {
  shellBackground: 'min-h-screen bg-canvas px-3 py-4 text-content sm:px-6 sm:py-8 lg:px-10',
  panel: 'rounded-3xl border border-line bg-surface-raised p-4 shadow-lg shadow-slate-900/5 sm:p-6',
  panelSoft: 'rounded-xl border border-line bg-surface-muted p-4',
  formCard: 'rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5',
  listCard: 'min-w-0 rounded-xl border border-line bg-surface p-4 shadow-sm',
  listRow:
    'flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-xl border border-line bg-surface-muted px-3 py-2 text-sm sm:flex-nowrap sm:items-center',
  sectionTitle: 'text-base font-semibold text-content',
  input: control,
  select: `${control} appearance-none font-medium [&>option]:bg-surface-raised [&>option]:text-content`,
  primaryButton: buttonClass('primary'),
  secondaryButton: buttonClass('secondary'),
  dangerButton: buttonClass('danger'),
  badge:
    'inline-flex items-center rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-content-muted',
  errorBanner: 'rounded-xl border border-negative/30 bg-negative/10 px-4 py-3 text-sm text-negative',
  loadingWrap:
    'flex items-center gap-2 rounded-xl border border-line bg-surface-muted px-3 py-2 text-sm text-content-muted',
  spinner: 'inline-block h-4 w-4 animate-spin rounded-full border-2 border-line-strong border-t-action',
  emptyState:
    'rounded-xl border border-dashed border-line-strong bg-surface-muted px-4 py-6 text-center text-sm text-content-muted',
  mutedText: 'text-sm text-content-muted',
};
