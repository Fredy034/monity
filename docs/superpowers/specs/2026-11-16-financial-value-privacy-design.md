# Financial Value Privacy Design

> **Documento histórico · 2026-11-16**. Las instrucciones y pruebas propuestas reflejan el plan de esa fecha. La [guía actual](../../README.md) describe la integración con Supabase y Vercel. Sigue vigente la preferencia local para ocultar importes. Consulta el [proveedor de privacidad](../../../components/finance/financial-privacy-provider.tsx) y la [exportación de movimientos](../../../lib/finance/use-transaction-export.ts).

## Intent

Let a user quickly hide financial amounts while keeping dashboard visualizations useful at a glance. Make the account menu easier to use by placing its popover below the avatar.

## Goals

- Add a privacy toggle to the account menu and persist its setting in this browser.
- When enabled, replace visible financial figures with asterisks across dashboard metrics, lists, account balances, budgets, transactions, and recurring expenses.
- In charts, preserve bars, lines, and segments while masking numeric axis labels and tooltip values.
- Position the header account popover below and right-align it to the avatar button.
- Keep the toggle and labels localized in English and Spanish.

## Non-goals

- Do not hide or alter the geometry of charts.
- Do not change data calculations, API responses, or exported PDF/CSV values.
- This is a screen privacy aid, not a security boundary; financial data remains available to the signed-in app.

## Approaches

- **Shared privacy state and display helpers (selected):** keep the preference in a shared client context backed by `localStorage`, and use it in financial value renderers and chart formatters. This keeps the setting consistent across pages and charts.
- **CSS blur or masking:** fast to apply, but awkward for chart axes/tooltips and may leave readable values in accessibility text or the DOM.
- **Independent state per page:** less initial wiring, but state can become inconsistent and duplicates persistence behavior.

The shared state approach is selected because the toggle must take effect across multiple pages and chart components immediately.

## Constraints and implementation calls

- Use the existing React client components, i18n dictionaries, and Tailwind v4 setup.
- Store only the visibility preference in browser `localStorage`; do not send it to InsForge.
- Use asterisks for hidden financial numbers, including accessible labels where they expose the number.
- Keep non-financial numbers and form inputs unchanged.
- Align the desktop header popover beneath the avatar; keep the mobile navigation drawer's account area usable within its viewport.

## Approval

Awaiting user review before implementation.
