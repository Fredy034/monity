# Finance Data, Transfers, Recurrence, and Reminders Design

> **Documento histórico · 2026-11-16**. Las instrucciones y pruebas propuestas reflejan el plan de esa fecha. La [guía actual](../../README.md) describe la integración con Supabase y Vercel. Siguen vigentes las transferencias de una sola fila, los presupuestos por moneda y los avisos internos. Consulta la [importación](../../../app/api/transactions/import/route.ts), los [recordatorios](../../../app/api/reminders/route.ts) y la [migración 007](../../../insforge/migrations/007_finance_multi_currency_transfers.sql).

## Intent

Extend Monity's personal-finance workflows in one coordinated release while preserving existing account balances, expense and income records, monthly recurring schedules, authentication, and the current opt-in AI privacy boundary.

## Goals

- Present dashboard totals and analytics grouped by each account's native currency, without converting or summing unlike currencies.
- Offer a downloadable, fixed-format CSV template for transaction imports and export all filtered transactions as CSV.
- Support transfers between a user's own accounts, including cross-currency transfers with an explicitly recorded received amount.
- Add weekly, biweekly, quarterly, and yearly recurring-expense frequencies while preserving monthly schedules.
- Add configurable in-app reminders for upcoming recurring charges and budget thresholds.
- Keep English and Spanish support, light and dark themes, mobile layouts, financial privacy masking, and authenticated user scoping.
- Do not add savings goals, external notifications, or currency conversion to dashboard aggregates.

## Current Product Constraints

- Accounts have their own three-letter currency. Dashboard totals currently add account and transaction amounts even when currencies differ, and render several aggregate values in the first account's currency.
- Budgets are currently unique by user, category, and month, with no stored currency. Budget spend is aggregated without regard to the account currency.
- Transactions are currently either income or expense, require a category, and are paginated on the server.
- Monthly recurring generation is implemented in PostgreSQL. Recurring occurrence rows currently have a uniqueness constraint per recurring item and calendar month.
- A server-side cron route already runs recurring generation. The app has no in-app notification center or user notification preferences.
- The transaction PDF export exists; CSV import/export does not.

## Approaches

1. **One coordinated release (selected):** implement the currency, CSV, transfer, recurrence, and reminder changes together, with explicit interfaces and focused verification at each layer. This gives users a coherent release and was selected by the user.
2. **Separate releases:** ship currency reporting, transaction tools, and recurrence/reminders independently. This reduces release coupling but does not match the user's preference for one delivery.

## Product Behavior

### Currency-aware dashboard

- Never add, compare, or format money values from different currencies as though they shared a unit.
- Show balance, income, expense, net, spending categories, and account expenses as currency-specific results. Each amount is labeled with its ISO currency code.
- For charts that need a single value scale, provide a currency filter. A chart must not mix different currencies on one axis.
- Insights are generated within one currency scope. When no single currency is selected, show per-currency insight groups or ask the user to select a currency before rendering currency-dependent insights.
- Add currency to budgets. A budget applies only to transactions in that currency. Existing budgets retain their amount and are assigned the currency of the user's earliest-created account as a migration default; the budget editor allows changing that currency. No account or transaction amounts are rewritten.
- Account balances remain in the account's native currency. The total-balance presentation becomes grouped by currency and does not expose a misleading grand total.

### Fixed-format transaction CSV

- Provide a downloadable UTF-8 CSV template with this exact header and order:
  `date,type,account,category,amount,description,destination_account,destination_amount`
- The first six fields represent income or expense rows. `destination_account` and `destination_amount` are blank for income and expense and are required for transfer rows.
- Accepted `type` values are exactly `income`, `expense`, and `transfer`. Dates use `YYYY-MM-DD`; amounts are positive decimal values using a period as the decimal separator; currency is inferred from the selected account.
- Account and category cells resolve by exact, case-insensitive name among the signed-in user's accounts and available categories. Ambiguous or missing names are row errors. Categories must match the transaction type. Transfers require two distinct accounts owned by the signed-in user.
- The import flow downloads the canonical template, parses and validates the selected file, displays a preview with valid, invalid, and duplicate rows, and saves only after explicit confirmation. Invalid rows are not silently skipped: the user can download an error report and correct the file. Duplicate rows are identified and excluded from insertion.
- Revalidate all rows on the server at commit time. Limit one import to 500 data rows. Imported transaction writes are all-or-nothing.
- CSV export uses the current transaction filters, exports every matching server-side page rather than only the rows currently loaded in the browser, includes readable account/category names, and uses the same canonical column order. Text fields are escaped per CSV rules and protected against spreadsheet formula execution.
- Respect the financial privacy mask in the on-screen preview. An explicit CSV export action produces the actual values and communicates this before download.

### Account transfers

- A transfer is a single transaction record with a source account, destination account, source amount, destination amount, date, and optional description. It has no category.
- Same-currency transfers default the destination amount to the source amount. Cross-currency transfers require an explicitly entered destination amount. Store both amounts and the resulting rate as a transaction-time snapshot; later exchange-rate changes do not alter history.
- Transfer source movements reduce the source account balance; destination movements increase the destination account balance.
- Transfers are excluded from income, expense, net cash flow, category spending, budgets, deterministic insights, and AI insight payloads. Their account movements still affect account balances.
- Transfer records have a distinct presentation in transaction lists, search, filters, edit/delete flows, exports, and the dashboard's recent-transactions list.
- New schema fields are nullable for existing transactions. Existing income and expense records retain their current meaning and identifiers.

### Recurring expense frequencies

- Supported frequencies are weekly, biweekly, monthly, quarterly, and yearly. Monthly remains the default for existing rows and for new rows unless the user selects another value.
- Weekly and biweekly schedules are anchored to the original start date. Monthly, quarterly, and yearly schedules use the original day-of-month; if a target month is shorter, use its final day.
- Compute each schedule in the recurring item's configured timezone. Keep the existing effective-dated amount history and account-currency conversion behavior.
- Make occurrence uniqueness depend on `(recurring_expense_id, scheduled_date)`, allowing multiple weekly occurrences in one month while preventing duplicate generation of the same scheduled charge.
- Existing monthly occurrence dates and generated transactions remain unchanged. The generation function stays idempotent across retries and date boundaries.

### Configurable in-app reminders

- Add per-user settings for recurring-charge reminders and budget-threshold reminders. Both are independently enabled/disabled.
- Recurring reminders support a user-selected lead time of 1, 3, 7, or 14 days and are based on the next scheduled date in the recurring item's timezone.
- Budget reminders support selected thresholds of 80%, 90%, and 100%. A reminder appears once per budget and threshold when actual spending reaches or crosses it; transfers are excluded. Editing/deleting a budget or changing its currency recalculates the visible reminders.
- Display reminders in a finance-shell notification area and a dashboard summary. Reminders are in-app only; no email, browser push, SMS, or third-party notification channel is added.
- Users can dismiss reminders. Dismissal is scoped to the particular recurring occurrence or budget/period/threshold so a future occurrence or budget period can alert again.
- Persist preferences and dismissals per user in the database with RLS. Do not store reminder data in shared browser storage.
- Reminder evaluation is derived from current recurring schedules, transactions, budgets, and preferences when the authenticated app loads. It does not change the existing recurring-charge scheduler or create transactions.

## Data and API Boundaries

- Keep all reads and writes behind authenticated Next.js API routes using the repository's existing InsForge server client and user-scoped queries.
- Add additive database migrations. Preserve user IDs and all existing finance data.
- Enforce transfer account ownership, valid category/type relationships, currency, recurrence frequency, CSV size/format, and reminder preference constraints on the server and database where applicable.
- Dashboard responses either carry currency-partitioned aggregates or an explicit selected-currency scope. No ambiguous mixed-currency aggregate reaches the client.
- Build AI insight requests only from aggregates for the selected currency. Continue excluding transaction descriptions, identifiers, account names/identifiers, user/profile data, and session values.

## UX, Accessibility, and Localization

- Keep existing navigation and add settings/reminder controls in established finance-shell patterns.
- Every new label, help text, validation message, empty state, reminder, CSV error, and transfer description must be localized in English and Spanish.
- CSV preview and errors must be keyboard accessible and identify the row and field that needs correction.
- Currency selection, transfer direction, recurrence date previews, and reminder severity must not rely on color alone.
- Preserve chart privacy masking, responsive behavior, and theme support.

## Non-goals

- Savings goals.
- Foreign-exchange conversion for dashboard summaries or budgets.
- Bank connectivity, automatic transaction sync, receipt capture, or statement reconciliation.
- Email, push, SMS, or external reminder delivery.
- Adding income recurrence in this release.

## Acceptance Criteria

- Mixed-currency account values are always shown in currency-separated groups; no mixed-unit total, budget calculation, chart, or insight is produced.
- Existing single-currency dashboards and budgets display the same recorded amounts and retain the same account balances.
- The template download and import accept only the canonical column order and documented values. Invalid, ambiguous, malformed, too-large, and duplicate imports cannot create partial or cross-user writes.
- CSV export returns every row matching the current filters, including rows beyond the current pagination window.
- Same-currency and cross-currency transfers adjust both account balances correctly and remain absent from income, expense, net, budget, category, and insight calculations.
- Monthly recurrence generation is unchanged; weekly, biweekly, quarterly, and yearly schedules create the expected dates, respect timezone and month-end rules, and remain idempotent.
- Reminder preferences, thresholds, lead times, and dismissals are user-scoped; reminder evaluation never creates a transaction.
- English and Spanish copy exists for all new user-visible states.

## Verification Plan

- Add focused unit tests for currency grouping and mixed-currency rejection in aggregates.
- Add CSV tests for canonical headers, parsing/escaping, row validation, ambiguity, duplicate detection, import limits, and complete filtered export pagination.
- Add transfer tests for source/destination balance movements, cross-currency snapshots, ownership checks, and exclusion from every expense/income/budget/insight aggregate.
- Add recurrence tests for all supported intervals, leap and short-month ends, timezones, and duplicate execution.
- Add reminder tests for lead times, threshold crossing, dismissal scope, per-user isolation, and no transaction side effects.
- Verify current monthly recurring rows and existing transaction/account records remain intact under migrations.
- Manually verify desktop/mobile, light/dark, English/Spanish, empty states, and import-error flows.

## Expected Files and Boundaries

- `app/api/dashboard/route.ts`, `lib/finance/dashboard-analytics.ts`, and `lib/finance/insights.ts`: currency-partitioned aggregates and insight scoping.
- `insforge/migrations/`: additive budget currency, transfer fields/constraints, recurrence occurrence key/frequency generation, and reminder settings/dismissals.
- `lib/finance/validation.ts` and `app/api/transactions/`: server-side import, transfer, and export contracts.
- `components/finance/transactions-manager.tsx` and transaction export helpers: transfer entry/list behavior and CSV template/import/export.
- `lib/finance/recurring.ts`, `app/api/recurring-expenses/route.ts`, and `components/finance/recurring-expenses-manager.tsx`: recurrence interval calculation and selection.
- New reminder service/API and `components/finance/finance-shell.tsx`/dashboard components: in-app reminder evaluation, settings, dismissal, and display.
- `lib/i18n/dictionaries/en.ts` and `lib/i18n/dictionaries/es.ts`: complete localization.
- `tests/finance/`: focused pure-function and API contract tests.

## Approval

Awaiting user review before implementation.
