# Finance Import, Transfers, Recurrence, and Reminders Implementation Plan

> **Documento histórico · 2026-11-16**. Las instrucciones y pruebas propuestas reflejan el plan de esa fecha. La [guía actual](../../README.md) describe la integración con Supabase y Vercel. Siguen vigentes las transferencias de una sola fila, los presupuestos por moneda y los avisos internos. Consulta la [importación](../../../app/api/transactions/import/route.ts), los [recordatorios](../../../app/api/reminders/route.ts) y la [migración 007](../../../insforge/migrations/007_finance_multi_currency_transfers.sql).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver currency-safe reporting, fixed-template CSV transaction import/export, account transfers, expanded recurring-expense frequencies, and configurable in-app reminders as one additive release.

**Architecture:** Keep the existing Next.js API and InsForge database boundary. Introduce additive schema migrations for budget currency, transfer attributes, occurrence scheduling, and reminder preferences/dismissals. Build pure finance helpers for currency grouping, CSV parsing/serialization, recurrence dates, and reminder evaluation, then connect them to authenticated API routes and existing finance screens. Preserve existing rows, monthly schedules, and account balance semantics.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, InsForge SDK/PostgREST, PostgreSQL migrations, Node's built-in test runner already configured by the project.

**Spec:** `docs/superpowers/specs/2026-11-16-finance-import-transfers-reminders-design.md`

## Global Constraints

- Preserve existing user, account, and transaction data; new transaction fields remain nullable for existing income and expense records.
- Never aggregate or format unlike currencies as one monetary value.
- Keep CSV imports fixed to the exact documented header order and restrict every account, category, and transfer to the authenticated user.
- Keep monthly recurring schedules as the default and preserve their existing dates and generated transactions.
- Reminder delivery is in-app only; do not add email, browser push, SMS, or external notification services.
- Do not add savings goals or foreign-exchange conversion to dashboard aggregates.
- Keep all new user-visible states localized in English and Spanish and compatible with both themes and mobile layouts.
- Follow the repository's InsForge documentation instructions before editing any InsForge integration code; fetch current SDK documentation before coding.

## Review Focus

- Mixed currencies never reach a shared sum, chart axis, budget comparison, or insight payload.
- Legacy budgets preserve their amounts and receive the migration's documented currency default, which the user can subsequently edit.
- Cross-currency transfers use distinct source and destination amounts and adjust each native account balance once.
- CSV imports reject ambiguous names and cannot partially save, exceed 500 rows, or access another user's finance data.
- Repeated cron execution never creates duplicate recurring occurrences, including weekly schedules with multiple dates in one month.

---

## Task 1: Currency-Partitioned Analytics and Budgets

**Files:**
- Modify: `app/api/dashboard/route.ts`
- Modify: `lib/finance/dashboard-analytics.ts`
- Modify: `lib/finance/insights.ts`
- Modify: `components/finance/dashboard-overview.tsx`
- Modify: `components/finance/dashboard-charts.tsx`
- Modify: `components/finance/budgets-manager.tsx`
- Modify: `app/api/budgets/route.ts` and `app/api/budgets/[id]/route.ts`
- Create: `insforge/migrations/007_finance_multi_currency_transfers.sql`

**Interfaces:**
- Dashboard response aggregates include explicit currency codes and never combine records across currencies.
- Budget create/update payloads include `currency`; the unique budget key becomes user/category/month/currency.
- Currency selection is explicit for charts and currency-scoped insights.

- [ ] **Step 1: Add the additive migration** to add budget currency, backfill legacy budgets from each user's earliest-created account currency, and replace the budget unique index with a currency-aware index.
- [ ] **Step 2: Partition dashboard computation by account currency** for balances, monthly and yearly cash flow, category spending, account spending, budgets, comparisons, and insight inputs. Keep account balances individually native-currency.
- [ ] **Step 3: Update budget APIs and UI** to require/store/display currency and to calculate utilization only from matching-currency transactions.
- [ ] **Step 4: Update dashboard presentation** to show currency-specific summary groups and to scope single-axis charts and insights to one chosen currency.
- [ ] **Step 5: Inspect the dashboard and budget flows** for mixed-currency cases and confirm existing one-currency behavior remains numerically unchanged.

## Task 2: Transfer Records and Accounting

**Files:**
- Modify: `insforge/migrations/007_finance_multi_currency_transfers.sql`
- Modify: `lib/finance/validation.ts`
- Modify: `app/api/transactions/route.ts` and `app/api/transactions/[id]/route.ts`
- Modify: `app/api/dashboard/route.ts`
- Modify: `components/finance/transactions-manager.tsx`
- Modify: transaction and dashboard export helpers

**Interfaces:**
- Transaction transfer fields: `type: 'transfer'`, source `account_id` and `amount`, nullable `category_id`, `transfer_account_id`, `transfer_amount`, and a stored `exchange_rate` snapshot.
- Transfer requests identify a source and destination account and both currency-native amounts.

- [ ] **Step 1: Extend the migration** to permit `transfer`, make category nullable only for transfers, and add destination account, received amount, and rate fields with transfer-specific constraints.
- [ ] **Step 2: Extend server validation and reference checks** to enforce distinct owned accounts, positive amounts, matching amounts for same-currency transfers, and explicit destination amounts for cross-currency transfers.
- [ ] **Step 3: Update account movement calculation** so transfer source amounts are subtracted and destination amounts are added without entering income or expense sums.
- [ ] **Step 4: Add transfer create/edit/delete presentation** to the transaction UI and clearly identify transfers in transaction rows and recent transactions.
- [ ] **Step 5: Update budget, category, deterministic insight, AI aggregate, PDF, and transaction filter/export paths** to include or exclude transfers according to the approved spec.
- [ ] **Step 6: Inspect same-currency and cross-currency transfers** in account balances, dashboard summaries, transaction lists, and exports.

## Task 3: Canonical CSV Template, Import, and Export

**Files:**
- Create: `lib/finance/transaction-csv.ts`
- Create: `app/api/transactions/import/route.ts`
- Modify: `app/api/transactions/route.ts`
- Modify: `components/finance/transactions-manager.tsx`
- Modify: `lib/finance/use-transaction-export.ts`

**Interfaces:**
- Canonical columns and order: `date,type,account,category,amount,description,destination_account,destination_amount`.
- Import preview returns normalized valid rows, row/field errors, duplicate rows, and counts; commit revalidates and inserts the complete accepted batch atomically.
- Import limit: 500 data rows.
- Export endpoint follows the active supported transaction filters and returns all matching rows, not only the current page.

- [ ] **Step 1: Implement CSV parse/serialize helpers** for quoted fields, newlines, UTF-8 BOM, canonical headers, positive decimal amounts, formula-safe exported text, and structured row errors.
- [ ] **Step 2: Add the authenticated import route** to resolve exact account/category names, reject ambiguous/missing references, detect duplicates, enforce the row limit, and commit an all-or-nothing batch.
- [ ] **Step 3: Add the downloadable blank template and import preview** with row-level errors, duplicate reporting, confirmation, and a downloadable error report.
- [ ] **Step 4: Add full-result CSV export** using current filters and canonical columns, including transfer destination details.
- [ ] **Step 5: Inspect import/export behavior** with commas, quotes, line breaks, formulas, duplicate names, mixed currencies, and more rows than one transaction page.

## Task 4: Expanded Recurring Schedules

**Files:**
- Modify: `insforge/migrations/007_finance_multi_currency_transfers.sql`
- Modify: `lib/finance/recurring.ts`
- Modify: `lib/finance/validation.ts`
- Modify: `app/api/recurring-expenses/route.ts` and `app/api/recurring-expenses/[id]/route.ts`
- Modify: `components/finance/recurring-expenses-manager.tsx`

**Interfaces:**
- `RecurringFrequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly'`.
- Schedule calculation returns timezone-aware date-only occurrences anchored to the original start date; shorter target months clamp to their last day.

- [ ] **Step 1: Extend the migration** to permit supported frequencies, replace occurrence uniqueness by scheduled date, and update the recurring generation function while retaining old monthly dates and history.
- [ ] **Step 2: Add pure schedule calculation** for each interval, timezone-local business dates, and month-end clamping.
- [ ] **Step 3: Update API validation, returned next-charge dates, and UI selection** while retaining monthly defaults for existing and newly created rows.
- [ ] **Step 4: Inspect all supported schedules** across short months, leap years, timezone boundaries, and repeated scheduler runs.

## Task 5: Configurable In-App Reminders

**Files:**
- Modify: `insforge/migrations/007_finance_multi_currency_transfers.sql`
- Create: `lib/finance/reminders.ts`
- Create: `app/api/reminders/route.ts`
- Create: `app/api/reminders/settings/route.ts`
- Create: `app/api/reminders/[id]/dismiss/route.ts`
- Modify: `components/finance/finance-shell.tsx`
- Modify: `components/finance/dashboard-overview.tsx`
- Modify: `components/finance/profile-settings-form.tsx` or add a focused reminder settings component

**Interfaces:**
- Per-user settings contain `recurring_enabled`, `recurring_lead_days` (1, 3, 7, 14), `budget_enabled`, and selected `budget_thresholds` (80, 90, 100).
- Reminder identity is stable and scoped to a recurring occurrence or budget/category/period/threshold; dismissals do not suppress later occurrences or periods.
- Reminder evaluation is read-only with respect to transactions.

- [ ] **Step 1: Add RLS-protected reminder settings and dismissal storage** with user-scoped keys and validated threshold/lead-time values.
- [ ] **Step 2: Implement reminder evaluation** from user-scoped recurring schedules, transactions, budgets, and preferences; exclude transfers from budget progress.
- [ ] **Step 3: Add authenticated read/update/dismiss endpoints** and validate reminder ownership on dismissal.
- [ ] **Step 4: Add in-app notification and dashboard views** with independent recurring/budget controls and dismiss actions.
- [ ] **Step 5: Inspect reminder visibility, dismissal scope, preference persistence, and empty states** without relying on external notification delivery.

## Task 6: Localization, Documentation, and Release Review

**Files:**
- Modify: `lib/i18n/dictionaries/en.ts`
- Modify: `lib/i18n/dictionaries/es.ts`
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-11-16-finance-import-transfers-reminders-design.md` only if implementation-approved behavior needs to be recorded

- [ ] **Step 1: Add matching English and Spanish strings** for currency groups, transfer flows, CSV instructions/errors, recurrence frequencies, reminder settings, and notification states.
- [ ] **Step 2: Update README feature and data/API documentation** for the canonical CSV columns, transfer behavior, recurrence options, currency handling, and in-app reminder settings.
- [ ] **Step 3: Review every changed path** for authenticated user scoping, RLS, accessibility labels, privacy masking, localization, and backward-compatible migrations.
- [ ] **Step 4: Perform a manual release review** for desktop/mobile, both themes/languages, single and multiple currencies, CSV success/error/limit cases, each recurrence interval, reminder preferences/dismissal, and existing monthly schedules.

## Execution Notes

- The database migration is additive and must be applied before UI/API deployment.
- This plan intentionally keeps one release but separates implementation tasks by dependency and review boundary.
- Before coding any InsForge integration path, use the repository-required `fetch-docs` or `fetch-sdk-docs` MCP tool. If that tool is unavailable, stop before modifying integration code and report the limitation.
- Do not add or run tests unless the user explicitly requests testing or verification; use code review and the manual release review described above within that constraint.
