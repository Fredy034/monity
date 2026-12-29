# Financial Value Privacy Implementation Plan

> **Documento histórico · 2026-11-16**. Las instrucciones y pruebas propuestas reflejan el plan de esa fecha. La [guía actual](../../README.md) describe la integración con Supabase y Vercel. Sigue vigente la preferencia local para ocultar importes. Consulta el [proveedor de privacidad](../../../components/finance/financial-privacy-provider.tsx) y la [exportación de movimientos](../../../lib/finance/use-transaction-export.ts).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a browser-persisted privacy toggle that masks financial figures while preserving chart geometry, and place the header account popover below its avatar.

**Architecture:** Add a client context in the root layout to load and persist the preference and expose a shared mask state. Financial components and chart formatters use that state to display asterisks; the chart data itself remains unchanged.

**Tech Stack:** Next.js App Router, React context/hooks, TypeScript, existing i18n dictionaries, Recharts, Tailwind CSS v4.

**Spec:** `docs/superpowers/specs/2026-11-16-financial-value-privacy-design.md`

## Global Constraints

- Persist only the privacy preference in `localStorage`; do not send it to InsForge.
- Mask financial amounts, derived percentage values, chart axis labels, chart tooltip values, and accessible text that exposes those values.
- Preserve chart bars, lines, segments, categories, dates, and other non-financial context.
- Keep export output unchanged.
- Localize the account menu toggle in English and Spanish.
- Keep Tailwind CSS v4 as declared in `package.json`.

## Review Focus

- First render before `localStorage` loads: mask financial UI until the saved preference is known, preventing a flash of visible amounts.
- Toggle from either header or mobile drawer: both controls must reflect the same shared state.
- Chart tooltip and axis formatting: hide money and percentage labels while chart geometry and month/category labels remain.
- Insight descriptions: mask numeric financial facts, including AI-generated text, without removing the insight.
- Preference storage unavailable or malformed: fall back to showing amounts after initialization without breaking the page.

---

### Task 1: Shared financial privacy state

**Files:**
- Create: `components/finance/financial-privacy-provider.tsx`
- Modify: `app/layout.tsx`

**Interfaces:**
- Produces `useFinancialPrivacy()` returning `{ isHidden, isReady, shouldMask, setIsHidden }`.
- The provider starts with `shouldMask: true` until the `localStorage` preference is loaded, then uses `localStorage['monity.finance.valuesHidden']` (`'1'` means hidden); storage errors fall back to visible values.

- [x] Add provider and hook with safe browser storage handling.
- [x] Wrap the application children in the provider so every finance page shares the state.

### Task 2: Account menu control and placement

**Files:**
- Modify: `components/finance/sidebar-account-section.tsx`
- Modify: `lib/i18n/dictionaries/en.ts`
- Modify: `lib/i18n/dictionaries/es.ts`

**Interfaces:**
- Consumes `useFinancialPrivacy()` from Task 1.
- Adds a localized toggle before the profile and sign-out actions.

- [x] Add accessible show/hide labels and a switch control in both header and drawer account menus.
- [x] Anchor the header popover with `top-full right-0 mt-2` so it opens beneath and aligns to the avatar's right edge.
- [x] Preserve drawer menu usability within the mobile viewport.

### Task 3: Shared masking display helper

**Files:**
- Modify: `lib/finance/formatting.ts`

**Interfaces:**
- Add `displayFinancialValue(formattedValue: string, shouldMask: boolean): string`, returning `****` when masked and the preformatted text otherwise.
- Add `maskFinancialText(value: string, shouldMask: boolean): string`, replacing numeric tokens, including optional signs and percent suffixes, with `****`.

- [x] Add the helpers used for display-only values; do not change the underlying numbers or formatting calculations.

### Task 4: Apply masking across finance views and charts

**Files:**
- Modify: `components/finance/dashboard-overview.tsx`
- Modify: `components/finance/dashboard-charts.tsx`
- Modify: `components/finance/smart-insights.tsx`
- Modify: `components/finance/accounts-manager.tsx`
- Modify: `components/finance/budgets-manager.tsx`
- Modify: `components/finance/transactions-manager.tsx`
- Modify: `components/finance/recurring-expenses-manager.tsx`

**Interfaces:**
- Consume `shouldMask` from `useFinancialPrivacy()`.
- Charts keep original numeric series; mask only numeric financial tick and tooltip formatter output, plus displayed category-share percentages.

- [x] Mask visible balances, transaction amounts, budget amounts, recurring amounts, dashboard metrics, and financial insight descriptions.
- [x] Mask chart axis labels, tooltips, and percentages while preserving plotted series and non-financial labels.
- [x] Ensure accessible labels do not reveal hidden financial figures.

### Task 5: Review changes

**Files:**
- Review all files modified above.

- [x] Confirm no financial display path covered by the spec bypasses the shared mask state.
- [x] Confirm exports and form inputs remain unchanged.
- [x] Inspect the final diff and report verification performed; automated tests were not run because they were not requested.
