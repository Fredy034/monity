# Monity

Monity is a secure personal finance tracker built with Next.js and Supabase.

[Guía del propietario en español](docs/README.md) · [Guía interactiva sin conexión](docs/html/index.html) · [Modelo de datos](docs/README.md#modelo-de-datos)

## Main Features

- **Accounts & Balances**: Track multiple accounts (bank, cash, cards). The accounts and dashboard endpoints recalculate balances when queried, including future-dated transactions.
- **Transactions**: Add, edit, and filter income, expenses, account transfers and balance adjustments. Import and export with the fixed CSV template described below.
- **Budgets**: Set monthly category limits in a selected account currency and track matching-currency utilization.
- **Recurring Expenses**: Automate weekly, biweekly, monthly, quarterly, or yearly expenses.
- **Investments**: Register CDTs (fixed-term deposits) paid from an account. Invested money is shown apart from the available balance, and only the gain counts as income. Interest can be paid at maturity or every month.
- **Categories**: Organize your finances with system and custom categories, color coding, and easy editing.
- **Dashboard & Insights**: Visualize balances, income, expenses, and trends with interactive charts and analytics.
- **Currency-safe summaries**: View totals grouped by currency. Charts and insights use one selected currency; Monity does not convert dashboard totals.
- **In-app reminders**: Configure upcoming recurring charge reminders and budget thresholds inside Monity.
- **Period Navigation**: Move month by month across years on Dashboard and Transactions, with URL-persisted selections.
- **Privacy-first Guidance**: Get deterministic spending recommendations and optionally request deeper AI analysis using anonymized aggregates only.
- **Authentication & Security**: Secure login, email verification, Google OAuth, and privacy-first data protection.
- **Localization**: Multi-language support and locale-aware money formatting for a global experience.
- **Profile Management**: Edit your display name and view your email and avatar.
- **Collapsible Panels**: Dashboard quick add and transaction filter/add panels are collapsible and persist state locally.
- **Mobile Friendly**: Responsive design and refined mobile finance interactions.
- **Top Navigation**: Two-tier desktop navigation keeps the full page width available for charts and transaction data.

---

## Tech Stack

- Next.js 16 (App Router)
- React 19
- TypeScript (strict mode)
- Tailwind CSS 4
- Supabase SDK (`@supabase/supabase-js`)

## Interface and reporting

- Dashboard quick add is collapsible and persisted in local storage.
- Transactions page now has collapsible Add and Filters sections, both persisted in local storage.
- Transactions supports server-side filters:
  - free-text search in the description only, including CSV export
  - separate account, category and type filters
  - date range filters
  - amount range filters
- Dialogs use the native `<dialog>` element: focus stays inside, Escape closes them and focus returns to the button that opened them. Transaction editing opens in one with editable category, amount, date, and description.
- Reminders open from a bell with a counter in the header. Each budget shows only its highest threshold.
- The dashboard shows totals, budgets and recent transactions before the charts. Every trend, bar and balance chart can also be read as a table.
- Built-in categories are stored in English and shown in the active language. CSV import accepts the English and the Spanish name.
- Colours come from the semantic tokens in `app/globals.css`, with light and dark values.
- Custom category editing added through a modal (name and color only; type remains read-only).
- Money values are now formatted with locale-aware currency formatting for improved clarity.
- Language switcher and mobile finance interactions were refined for better usability.
- Recurring expenses now support flexible scheduling and automatic transaction generation.
- Dashboard analytics and charts improved for better insights.
- Enhanced security and privacy-first data handling.

## Finance data workflows

### Currency and transfers

Dashboard balances and totals are grouped by each account's native currency. Budgets are also currency-specific. A transfer is one transaction linked to two of the signed-in user's accounts; it reduces the source balance and increases the destination balance. Cross-currency transfers store both amounts and the rate snapshot, and transfers are excluded from income, expense, budget, and cash-flow totals.

### Balance adjustments

Use an adjustment with a signed, nonzero amount and a reason to reconcile an account. Adjustments affect balances from the transaction date onward and are excluded from income, expenses, budgets and cash flow. In CSV files use the type adjustment and leave category and destination fields empty.

### Transaction CSV format

Download the CSV template from **Transactions → CSV import and export**. Keep the exact header and order:

```csv
date,type,account,category,amount,description,destination_account,destination_amount
```

Use `YYYY-MM-DD` dates and the types `income`, `expense`, `transfer` or `adjustment`. Use a period as the decimal separator. Amounts must be positive except for adjustments, which accept either sign and require a nonzero value. Account and category names resolve case-insensitively and must be unambiguous for the signed-in user. For income and expense rows, leave destination columns blank. For transfer rows, leave category blank and provide the destination account and received amount. The import preview reports row errors and duplicates before the user confirms the batch. Each import accepts up to 500 rows. CSV export follows active filters and includes all matching server-side pages. Export files contain unmasked financial values.

### Recurrence and reminders

Monthly remains the default recurring schedule. Weekly, every two weeks, quarterly, and yearly options use the original start date as the schedule anchor. In-app reminder settings independently control upcoming recurring charges (1, 3, 7, or 14 days ahead) and budget alerts at 80%, 90%, or 100%.

Apply pending migrations through 008 before deploying the matching application version. Migration 007 adds transfer fields and 008 enables balance adjustments. Migration 009 adds up transactions inside the database. The application works without it, but reads the whole history on each request.

## Project Structure

```text
Root
├── AGENTS.md
├── CLAUDE.md
├── README.md
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── postcss.config.mjs
├── proxy.ts
├── docs/
├── tests/finance/
├── tests/journey/
├── vercel.json
└── tsconfig.json

app/
  api/
    auth/
      login/route.ts
      logout/route.ts
      password/{forgot,reset}/route.ts
      me/route.ts
      oauth/google/
        callback/route.ts
        start/route.ts
      refresh/route.ts
      register/route.ts
      resend-verification/route.ts
      verify-email/route.ts
    accounts/
      [id]/route.ts
      route.ts
    budgets/
      [id]/route.ts
      route.ts
    categories/
      [id]/route.ts
      route.ts
    dashboard/route.ts
    insights/route.ts
    investments/
      [id]/close/route.ts
      [id]/payouts/route.ts
      [id]/route.ts
      route.ts
    reminders/
      route.ts
      settings/route.ts
      [id]/dismiss/route.ts
    internal/recurring-expenses/run/route.ts
    recurring-expenses/
      [id]/route.ts
      route.ts
    transactions/
      import/route.ts
      export/route.ts
      [id]/route.ts
      route.ts
    user/acceptances/route.ts
    user/export/route.ts
    user/me/route.ts
    user/password/route.ts
  accounts/{loading,page}.tsx
  budgets/{loading,page}.tsx
  categories/{loading,page}.tsx
  dashboard/{loading,page}.tsx
  error.tsx
  legal/{accept,privacy,terms}/page.tsx
  globals.css
  investments/{loading,page}.tsx
  layout.tsx
  not-found.tsx
  page.tsx
  recurring-expenses/{loading,page}.tsx
  settings/profile/{loading,page}.tsx
  sign-in/page.tsx
  sign-up/page.tsx
  transactions/{loading,page}.tsx
  reset-password/page.tsx
  verify-email/page.tsx
  favicon.ico

components/
  auth/
    auth-shell.tsx
    credentials-form.tsx
    captcha.tsx
    logout-button.tsx
    reset-password-form.tsx
    verification-form.tsx
  finance/
    accounts-manager.tsx
    budgets-manager.tsx
    categories-manager.tsx
    change-password-form.tsx
    category-badge.tsx
    dashboard-charts.tsx
    dashboard-overview.tsx
    finance-shell.tsx
    first-steps.tsx
    financial-privacy-provider.tsx
    finance-reminders.tsx
    investment-forms.tsx
    investments-manager.tsx
    page-loading.tsx
    period-navigator.tsx
    smart-insights.tsx
    privacy-controls.tsx
    profile-settings-form.tsx
    recurring-expenses-manager.tsx
    session-expired-notice.tsx
    sidebar-account-section.tsx
    styled-select.tsx
    transaction-form.tsx
    transaction-transfer-panel.tsx
    transactions-manager.tsx
    ui.ts
  i18n/
    language-switcher.tsx
    theme-toggle.tsx
  legal/
    accept-form.tsx
    legal-checkbox.tsx
    legal-document-page.tsx
    legal-footer.tsx
  ui/
    button.tsx
    dialog.tsx
    field.tsx
    radio-card.tsx
    toast-provider.tsx

insforge/
  migrations/
    001_auth.sql
    002_finance.sql
    003_recurring_expenses.sql
    004_transactions_pagination_indexes.sql
    005_recurring_expenses_timezone_currency.sql
    006_security_remediations.sql
    007_finance_multi_currency_transfers.sql
    008_balance_adjustments.sql
    009_monthly_movements.sql
    010_security_fixes.sql
    011_privacy.sql
    012_text_limits.sql
    013_investments.sql
    014_investment_payouts.sql

lib/
  api-client.ts
  captcha.ts
  password.ts
  pending-email.ts
  request-guard.ts
  security-log.ts
  safe-next-path.ts
  use-device-state.ts
  use-load-effect.ts
  use-pending-action.ts
  finance/
    ai-insights.ts
    dashboard-analytics.ts
    dates.ts
    delete-validation.ts
    formatting.ts
    insights.ts
    movements.ts
    pdf-export.ts
    period.ts
    recurring.ts
    reminders.ts
    transaction-csv.ts
    transaction-export.ts
    transaction-pagination.ts
    transaction-period.ts
    transaction-references.ts
    use-dashboard-export.ts
    validation.ts
  i18n/
    api-errors.ts
    category-names.ts
    client.ts
    config.ts
    index.ts
    server.ts
    dictionaries/
      en.ts
      es.ts
  insforge/
    api.ts
    client.ts
    auth-client.ts
    cookies.ts
    route-session.ts
    session-policy.ts
    session.ts
  theme/
    theme-provider.tsx
    theme-script.ts

public/
  monity-icon.png
  monity-logo.png
  monity-logo_black.png
  icons/
    google.svg
```

## Project Image Guidelines

Brand assets live in `public/` and should be used consistently across app surfaces.

Available files:

- `public/monity-logo.png`: icon with navy wordmark for light backgrounds. The app does not use it yet.
- `public/monity-logo_black.png`: icon with green wordmark, used across the app in light and dark themes.
- `public/monity-icon.png`: icon-only mark for compact placements (browser and Apple icons, declared in `app/layout.tsx`, and the app header).
- `public/icons/google.svg`: Google brand icon used in auth UI.

Usage rules:

- Do not stretch logos non-uniformly; preserve original aspect ratio.
- Keep clear space around logos (at least the icon's smallest bar width on each side).
- Use icon-only assets only when horizontal space is constrained.
- On dark surfaces, use gradient/bright variants with sufficient contrast.
- Avoid adding drop-shadows, recoloring, or overlay effects that alter brand colors.

Implementation notes (Next.js):

- Use `next/image` for raster assets (`.png`) to get automatic optimization.
- Place static brand references in `public/` and load them via absolute paths (for example, `/monity-logo.png`).

## Environment Variables

Use `.env.example` as the template for `.env.local`. Replace the placeholders with development values.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_example
SUPABASE_SECRET_KEY=sb_secret_example
CRON_SECRET=replace-with-random-token
NEXT_PUBLIC_APP_URL=http://localhost:3000
OPENROUTER_API_KEY=your-server-only-openrouter-key
OPENROUTER_CHAT_MODEL=openai/gpt-4o
# Leave them empty until the legal texts are reviewed. With all of them set, Monity shows them and asks for acceptance.
LEGAL_VERSION=
LEGAL_EFFECTIVE_DATE=
LEGAL_CONTROLLER=
LEGAL_LOCATION=
LEGAL_CONTACT_EMAIL=
LEGAL_PHONE=
LEGAL_DATA_REGIONS=
# true only with an SMTP provider in Supabase. Otherwise new accounts use Google and there is no password recovery.
EMAIL_DELIVERY=false
# Optional. Protects the sign-up with Cloudflare Turnstile. Set both or none.
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
# Optional, only on Vercel. Needs an sb_secret_ key and IP address forwarding enabled in Supabase Auth.
FORWARD_CLIENT_IP=false
```

Set APP_URL to the production origin in Vercel. Configure Google in Supabase Auth and allow the app callback at /api/auth/oauth/google/callback. New accounts use Google unless `EMAIL_DELIVERY=true`. Before you set it, configure an SMTP provider in Supabase, because its built-in mail only reaches the project team, and include {{ .Token }} in the signup and password recovery email templates. Without it, the sign-up form, email verification and password recovery are not available, and people who already have a password can still sign in. Set the minimum password length to 8 in Supabase Auth too.

The app resolves its origin in order from `APP_URL`, `NEXT_PUBLIC_APP_URL`, then `http://localhost:3000`. Use `RECURRING_CRON_TOKEN` as a fallback if `CRON_SECRET` is absent. The optional `FX_RATE_API_URL` defaults to `https://api.frankfurter.dev` and must serve `/v2/rates` like Frankfurter v2. OpenRouter is optional and defaults to `openai/gpt-4o` when `OPENROUTER_CHAT_MODEL` is unset. Next.js sets `NODE_ENV` and production cookies require HTTPS.

The legal texts in `lib/legal/documents.ts` are **drafts** that need professional review. They stay hidden until the seven `LEGAL_` variables have a value. `LEGAL_EFFECTIVE_DATE` uses the format `2027-01-31`, and `LEGAL_LOCATION` is the city and department of the person responsible. Apply migration 011 first. From then on, sign-up requires acceptance, and everyone else accepts on their next visit. Change `LEGAL_VERSION` to ask again.

Vercel Web Analytics counts page visits without cookies or query parameters. `components/analytics.tsx` only loads on Vercel, and Web Analytics must be enabled in the Vercel project.

Keep SUPABASE_SECRET_KEY, CRON_SECRET, RECURRING_CRON_TOKEN and OPENROUTER_API_KEY server-only.

## Setup and Run

1. Install Node.js 24 and pnpm.
2. Configure `.env.local`.
3. Apply SQL migrations in `insforge/migrations/` to Supabase Postgres using the SQL editor. Apply 001–014 in order for a fresh database, or only pending scripts for an existing project.
4. Install dependencies and start the app. Run the tests and lint in a separate terminal while the development server is running.

<!-- commands:local -->
```bash
pnpm install
pnpm dev
pnpm test
pnpm lint
```
<!-- /commands:local -->

Build and serve the production build locally:

<!-- commands:build -->
```bash
pnpm build
pnpm start
```
<!-- /commands:build -->

For a GitHub-connected Vercel project, confirm the production branch and environment variables, validate a preview and apply compatible migrations before merging. For a manual production release, use the authenticated Vercel CLI in the linked project:

<!-- commands:deploy -->
```bash
pnpm run deploy
```
<!-- /commands:deploy -->

Vercel calls `GET /api/internal/recurring-expenses/run` daily at 06:00 UTC according to `vercel.json`. Check the production invocation log and verify the occurrence and transaction rows. Opening the dashboard can also generate overdue expenses.

Use the [release checklist](docs/README.md#comprobación-de-una-publicación) in an isolated test project before merging. The [owner guide](docs/README.md#desarrollo-y-despliegue) describes test coverage and external configuration.

With Docker running, the journey test signs people up, records transactions and checks balances and data isolation. It uses temporary local services and fictitious data, never the project in `.env.local`. It replaces the `.next` build, so run `pnpm build` again before `pnpm start`.

<!-- commands:journey -->
```bash
pnpm test:journey
```
<!-- /commands:journey -->

## Documentation

Edit [docs/README.md](docs/README.md) for the owner guide and [docs/commands.md](docs/commands.md) for shared commands. From the root, run the schema step when migrations change, review the Mermaid block, then generate the guide and run the check. The generator updates both README command blocks.

<!-- commands:docs -->
```bash
node docs/schema.mjs
node docs/generate.mjs
node docs/check.mjs
```
<!-- /commands:docs -->

The [GitHub Actions workflow](.github/workflows/documentation.yml) runs the check on pushes, pull requests and manual requests. It rebuilds the documentation in a temporary directory and checks local links, anchors, script names and generated content. It needs only Node.js and uses no deployment credentials.

Open [docs/html/index.html](docs/html/index.html) directly. Select a foreign key to highlight its primary key, or select a primary key to see incoming references. The [owner guide](docs/README.md#guía-sin-conexión) explains how to add a table to the layout.

## Authentication and Session Model

Monity uses Supabase Auth and stores session tokens in HTTP-only cookies:

- `monity_access_token` (1 day)
- `monity_refresh_token` (30 days)
- `monity_oauth_code_verifier` (10 minutes, OAuth handshake)

Supported auth flows:

- Register with email/password (only with `EMAIL_DELIVERY=true`)
- Login with email/password
- Verify email with OTP, resend it and recover the password (only with `EMAIL_DELIVERY=true`)
- Refresh session using refresh token
- Logout
- Google OAuth sign-in (`/api/auth/oauth/google/start` and callback)

The app upserts profile data in `public.user_profiles` on successful auth.

## Database Overview

The `insforge` directory name and client function names are historical. The integration uses Supabase Auth and PostgreSQL through `@supabase/supabase-js`. See the [full schema](docs/README.md#modelo-de-datos).

### `001_auth.sql`

- Creates `public.user_profiles`
- Enables RLS
- Adds policies so authenticated users can only read/write their own profile
- Adds shared `public.set_updated_at()` trigger function

### `002_finance.sql`

Creates:

- `public.accounts`
- `public.categories`
- `public.transactions`
- `public.budgets`

Also includes:

- Validation constraints (enum-like checks, positive amounts, period month first-day check)
- Indexes for user/date/category/account lookups
- Seeded system categories (Food, Transport, Housing, etc.)
- RLS policies to scope data by authenticated user
- Triggers for `updated_at`

### `003_recurring_expenses.sql`

Creates and configures recurring-expense support:

- `public.recurring_expenses`
- `public.recurring_expense_amounts`
- `public.recurring_expense_occurrences`
- transaction link fields for recurring traceability
- recurring generation function and supporting constraints/indexes
- RLS policies for recurring entities

### Migrations 004–014

- 004 adds transaction pagination indexes.
- 005 adds time zones, currency conversion and `exchange_rates`.
- 006 restricts access for inactive users, protects administrative functions and adds `ai_insight_usage`.
- 007 adds currency-specific budgets, transfers, recurring schedules and reminder tables.
- 008 allows signed balance adjustments with a reason.
- 009 adds `finance_monthly_movements()`, which returns the caller's transactions added up by month, account, category and type.
- 010 restricts who can generate recurring expenses, checks that referenced rows belong to the same user, copies the profile email from Supabase Auth and isolates failures in the daily job.
- 011 adds `user_acceptances`, account deletion and the cleanup of old technical records.
- 012 limits the length of names and descriptions. Existing rows are not changed.
- 013 adds `investments`, `transactions.investment_id` and the functions that change a CDT and its movements together. Apply it before publishing this version: the dashboard, transactions and account deletion read these columns. The previous version keeps working after it is applied.
- 014 adds `investments.payout`, `investments.nominal_rate`, `transactions.payout_number` and the functions that record or undo a monthly interest payment. Apply it right after 013, before publishing this version.

## API Reference

All finance/profile endpoints require an authenticated session cookie. Requests that change data must come from Monity's own origin and, if they have a body, use `application/json`. Otherwise the API answers `403 FOREIGN_ORIGIN` or `415 UNSUPPORTED_MEDIA_TYPE`. Names have up to 120 characters and descriptions up to 500. An identifier, date or cursor that is not valid returns `400`. Server failures return a general message, and the detail is only in the server log.

### Auth

Without `EMAIL_DELIVERY=true`, `register`, `password/forgot`, `password/reset`, `verify-email` and `resend-verification` answer 403 with `EMAIL_DELIVERY_DISABLED`.

- `POST /api/auth/register`
  - body: `{ email, password, name? }`
- `POST /api/auth/login`
  - body: `{ email, password }`
- `POST /api/auth/logout`
- `POST /api/auth/refresh`
  - reads the token only from the refresh cookie
- `POST /api/auth/password/forgot`
  - body: `{ email }`. The answer is the same whether the account exists or not.
- `POST /api/auth/password/reset`
  - body: `{ email, otp, password }`
- `POST /api/auth/verify-email`
  - body: `{ email, otp }`
- `POST /api/auth/resend-verification`
  - body: `{ email }`
- `GET /api/auth/me`
- `GET /api/auth/oauth/google/start`
- `GET /api/auth/oauth/google/callback`

### User

- `GET /api/user/me`
- `PATCH /api/user/me`
- `DELETE /api/user/me`
  - body: `{ email }`, which must match the account. Deletes the account and all its data permanently.
- `POST /api/user/password`
  - body: `{ currentPassword, newPassword }`. Closes the sessions of other devices.
- `GET /api/user/export` downloads everything Monity keeps about the user as JSON.
- `POST /api/user/acceptances`
  - body: `{ version }`, the current `LEGAL_VERSION`.

When the legal texts are active, other authenticated routes return `403 LEGAL_ACCEPTANCE_REQUIRED` until the user accepts them.
  - body: `{ displayName }` (1-80 chars after normalization)

### Accounts

- `GET /api/accounts`
- `POST /api/accounts`
- `PATCH /api/accounts/:id` (the currency must match the saved one, otherwise `409 ACCOUNT_CURRENCY_LOCKED`)
- `DELETE /api/accounts/:id`

Account payload:

```json
{
  "name": "Main Checking",
  "type": "bank",
  "initialBalance": 1200,
  "currency": "USD",
  "isActive": true
}
```

Allowed account `type` values:

- `bank`
- `cash`
- `credit_card`
- `debit_card`

Accounts with history cannot be deleted (`ACCOUNT_DELETE_BLOCKED`). Send `isActive: false` to archive one. It keeps its history and still counts in the total balance, but is not offered for new entries. Archiving fails with `409 ACCOUNT_HAS_ACTIVE_RECURRING` while the account has active recurring expenses, and resuming one on an archived account fails with `409 ACCOUNT_ARCHIVED`.

### Categories

- `GET /api/categories`
- `POST /api/categories`
- `PATCH /api/categories/:id`
- `DELETE /api/categories/:id`

Category payload:

```json
{
  "name": "Groceries",
  "type": "expense",
  "color": "#22C55E",
  "icon": "cart"
}
```

Allowed category `type` values:

- `income`
- `expense`

System categories are read-only; only user-owned non-system categories can be updated/deleted.

### Transactions

- `GET /api/transactions?accountId=&categoryId=&pageSize=&cursor=`
- `POST /api/transactions/import` and `GET /api/transactions/export`
- `POST /api/transactions`
- `PATCH /api/transactions/:id`
- `DELETE /api/transactions/:id`

Transaction payload:

```json
{
  "accountId": "uuid",
  "categoryId": "uuid",
  "type": "expense",
  "amount": 34.9,
  "description": "Lunch",
  "transactionDate": "2026-04-12"
}
```

Validation highlights:

- Income and expenses require a positive amount and category. Transfers require positive amounts, `transferAccountId` and `transferAmount`, with no category. Adjustments require a signed nonzero amount and a description, with no category or destination.
- `transactionDate` format `YYYY-MM-DD`
- `pageSize` accepts up to 200 rows
- account must belong to current user
- category must be either system category or current user's category
- a transaction with `investment_id` belongs to a CDT. `PATCH` and `DELETE` answer `409 TRANSACTION_FROM_INVESTMENT`

### Budgets

- `GET /api/budgets?periodMonth=YYYY-MM-01`
- `POST /api/budgets`
- `PATCH /api/budgets/:id`
- `DELETE /api/budgets/:id`

Budget payload:

```json
{
  "categoryId": "uuid",
  "periodMonth": "2026-04-01",
  "currency": "USD",
  "limitAmount": 500
}
```

Validation highlights:

- `periodMonth` must be first day of month (`YYYY-MM-01`)
- `limitAmount > 0`
- `GET` adds `spent` to each budget: that month's expenses in its category and currency
- upsert conflict key is `(user_id, category_id, period_month, currency)`

### Recurring Expenses

- `GET /api/recurring-expenses`
- `POST /api/recurring-expenses`
- `PATCH /api/recurring-expenses/:id`
- `DELETE /api/recurring-expenses/:id`

Recurring payload (create):

```json
{
  "name": "Gym membership",
  "accountId": "uuid",
  "categoryId": "uuid",
  "amount": 29.99,
  "currency": "USD",
  "timeZone": "UTC",
  "frequency": "monthly",
  "startDate": "2026-04-01",
  "isActive": true
}
```

### Investments

- `GET /api/investments`
- `POST /api/investments`
- `PATCH /api/investments/:id` corrects an active CDT. After a renewal only its rate, its term, its nominal rate and its payout change
- `DELETE /api/investments/:id` deletes a CDT and its movements. Deleting a renewal makes the previous CDT active again
- `POST /api/investments/:id/close` ends an active CDT
- `DELETE /api/investments/:id/close` undoes a collection
- `POST /api/investments/:id/payouts` records the next monthly interest payment as income
- `DELETE /api/investments/:id/payouts` removes the last one

Investment payload (create and update):

```json
{
  "accountId": "uuid",
  "principal": 200000,
  "annualRate": 10,
  "nominalRate": null,
  "startDate": "2026-10-15",
  "termMonths": 12,
  "payout": "maturity",
  "isDeducted": true
}
```

- `annualRate` is the effective annual rate, from 0 to 100. `termMonths` goes from 1 to 120
- `nominalRate` is optional. Send the one the bank shows to estimate the interest with it instead of `annualRate`
- `payout` is `maturity` (default) or `monthly`. With recorded monthly payments it cannot go back to `maturity`, and the term cannot be shorter than what was paid
- `isDeducted: true` takes the principal from the account. Use `false` when its balance no longer includes that money

Close payload when the money returns to an account with the same currency:

```json
{
  "outcome": "collected",
  "finalAmount": 219200,
  "closedOn": "2027-10-15",
  "accountId": "uuid"
}
```

With `"outcome": "renewed"`, send `annualRate`, `termMonths` and optionally `payout` and `nominalRate` instead of `accountId`. The full amount opens another CDT and no balance changes.

Monthly interest payload, only for an active CDT with `"payout": "monthly"`:

```json
{
  "accountId": "uuid",
  "amount": 1595,
  "paidOn": "2026-11-15"
}
```

### Reminders and scheduling

- `GET /api/reminders`, `GET /api/reminders/settings`, `PUT /api/reminders/settings` and `POST /api/reminders/:id/dismiss`
- `GET` or `POST /api/internal/recurring-expenses/run` requires the cron token via Bearer authorization or `x-cron-token`. It returns `processed_users`, `failed_users` and `failed_rates`.

### Dashboard

- `GET /api/dashboard?year=YYYY&month=M&currency=USD&accountId=`

Returns aggregated finance data:

- totals (`total_balance`, `month_income`, `month_expense`, `month_net`)
- account balances (`initial_balance`, computed `current_balance`)
- `currency_summaries`, with the totals and `invested_amount` of each currency. The latter is 0 when an account is selected
- recent transactions (latest 10)
- spending by category (current month)
- budgets with utilization and exceeded flag
- six-month category spending trends and prior-period comparison aggregates

### Optional AI Insights

- `POST /api/insights`
  - body: `{ year, month, currency, accountId? }`

The first request needs `acceptedNotice: true` in the body, after the user reads that OpenRouter receives the totals. Without it, the endpoint returns `403 AI_NOTICE_REQUIRED`. Requests ask OpenRouter for zero data retention, so a model without a provider that offers it fails.

The endpoint reloads authorized finance aggregates server-side and sends only an allowlisted anonymous payload to OpenRouter. It never forwards transaction descriptions or identifiers, account names or identifiers, user/profile fields, email addresses, or authentication/session values. AI responses are not persisted, and deterministic Dashboard insights remain available when the model service is unavailable.

## Frontend Routes

Public/auth:

- `/` (landing, redirects to `/dashboard` when authenticated)
- `/sign-in`
- `/sign-up`
- `/verify-email`
- `/reset-password`

Protected finance pages:

- `/dashboard`
- `/accounts`
- `/transactions`
- `/investments`
- `/recurring-expenses`
- `/categories`
- `/budgets`
- `/settings/profile`

Dashboard and Transactions synchronize `year` and `month` in the URL. Transactions use that calendar month by default; entering a custom date range temporarily overrides the month until the user returns to the selected period.

## Validation Rules Summary

Core request parsing lives in `lib/finance/validation.ts`:

- Currency must be 3-letter uppercase code
- Amounts are numeric and rounded to 2 decimals
- Date parsing enforces `YYYY-MM-DD`
- Transaction and category types are strictly validated

## Notes

- `next.config.ts` permits remote images from the Google avatar host.
- TypeScript path alias `@/*` maps to project root.
- `strict` mode is enabled in `tsconfig.json`.

## License

Public source, all rights reserved. See [LICENSE](LICENSE). Third-party dependencies keep their own licenses.
