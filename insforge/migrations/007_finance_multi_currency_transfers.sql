-- Keep finance values partitioned by native currency and extend transactions safely.
ALTER TABLE public.budgets
  ADD COLUMN IF NOT EXISTS currency CHAR(3);

WITH first_account_currency AS (
  SELECT DISTINCT ON (user_id) user_id, currency
  FROM public.accounts
  ORDER BY user_id, created_at ASC, id ASC
)
UPDATE public.budgets b
SET currency = COALESCE(f.currency, 'USD')
FROM first_account_currency f
WHERE b.user_id = f.user_id
  AND b.currency IS NULL;

UPDATE public.budgets SET currency = 'USD' WHERE currency IS NULL;
ALTER TABLE public.budgets ALTER COLUMN currency SET DEFAULT 'USD';
ALTER TABLE public.budgets ALTER COLUMN currency SET NOT NULL;

DROP INDEX IF EXISTS public.idx_budgets_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_unique_currency
  ON public.budgets(user_id, category_id, period_month, currency);

ALTER TABLE public.transactions ALTER COLUMN category_id DROP NOT NULL;
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS transfer_account_id UUID REFERENCES public.accounts(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS transfer_amount NUMERIC(14, 2),
  ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(18, 8),
  ADD COLUMN IF NOT EXISTS transfer_source_currency CHAR(3),
  ADD COLUMN IF NOT EXISTS transfer_destination_currency CHAR(3);

ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_type_check CHECK (type IN ('income', 'expense', 'transfer'));
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_transfer_fields_check;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_transfer_fields_check CHECK (
    (type = 'transfer'
      AND category_id IS NULL
      AND transfer_account_id IS NOT NULL
      AND transfer_account_id <> account_id
      AND transfer_amount > 0
      AND exchange_rate > 0
      AND transfer_source_currency ~ '^[A-Z]{3}$'
      AND transfer_destination_currency ~ '^[A-Z]{3}$')
    OR
    (type IN ('income', 'expense')
      AND category_id IS NOT NULL
      AND transfer_account_id IS NULL
      AND transfer_amount IS NULL
      AND exchange_rate IS NULL
      AND transfer_source_currency IS NULL
      AND transfer_destination_currency IS NULL)
  );

ALTER TABLE public.recurring_expenses DROP CONSTRAINT IF EXISTS recurring_expenses_frequency_check;
ALTER TABLE public.recurring_expenses
  ADD COLUMN IF NOT EXISTS frequency_effective_from DATE;

UPDATE public.recurring_expenses
SET frequency_effective_from = start_date
WHERE frequency_effective_from IS NULL;

ALTER TABLE public.recurring_expenses
  ALTER COLUMN frequency_effective_from SET DEFAULT CURRENT_DATE,
  ALTER COLUMN frequency_effective_from SET NOT NULL;

ALTER TABLE public.recurring_expenses
  ADD CONSTRAINT recurring_expenses_frequency_check
  CHECK (frequency IN ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'));

ALTER TABLE public.recurring_expense_occurrences
  DROP CONSTRAINT IF EXISTS recurring_expense_occurrences_unique_month;
CREATE UNIQUE INDEX IF NOT EXISTS idx_recurring_occurrence_scheduled_unique
  ON public.recurring_expense_occurrences(recurring_expense_id, scheduled_date);

CREATE TABLE IF NOT EXISTS public.finance_reminder_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  recurring_enabled BOOLEAN NOT NULL DEFAULT true,
  recurring_lead_days INTEGER NOT NULL DEFAULT 3 CHECK (recurring_lead_days IN (1, 3, 7, 14)),
  budget_enabled BOOLEAN NOT NULL DEFAULT true,
  budget_thresholds INTEGER[] NOT NULL DEFAULT ARRAY[80, 100],
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT finance_reminder_thresholds_valid CHECK (
    cardinality(budget_thresholds) <= 3
    AND budget_thresholds <@ ARRAY[80, 90, 100]
  )
);

CREATE TABLE IF NOT EXISTS public.finance_reminder_dismissals (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reminder_key TEXT NOT NULL,
  dismissed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, reminder_key)
);

ALTER TABLE public.finance_reminder_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_reminder_dismissals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS finance_reminder_settings_select_own ON public.finance_reminder_settings;
DROP POLICY IF EXISTS finance_reminder_settings_insert_own ON public.finance_reminder_settings;
DROP POLICY IF EXISTS finance_reminder_settings_update_own ON public.finance_reminder_settings;
DROP POLICY IF EXISTS finance_reminder_dismissals_select_own ON public.finance_reminder_dismissals;
DROP POLICY IF EXISTS finance_reminder_dismissals_insert_own ON public.finance_reminder_dismissals;
DROP POLICY IF EXISTS finance_reminder_dismissals_delete_own ON public.finance_reminder_dismissals;

CREATE POLICY finance_reminder_settings_select_own ON public.finance_reminder_settings
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY finance_reminder_settings_insert_own ON public.finance_reminder_settings
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY finance_reminder_settings_update_own ON public.finance_reminder_settings
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY finance_reminder_dismissals_select_own ON public.finance_reminder_dismissals
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY finance_reminder_dismissals_insert_own ON public.finance_reminder_dismissals
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY finance_reminder_dismissals_delete_own ON public.finance_reminder_dismissals
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP TRIGGER IF EXISTS finance_reminder_settings_set_updated_at ON public.finance_reminder_settings;
CREATE TRIGGER finance_reminder_settings_set_updated_at
  BEFORE UPDATE ON public.finance_reminder_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.apply_due_recurring_expenses(
  p_user_id UUID DEFAULT auth.uid(),
  p_execution_time TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE(created_occurrences INTEGER, created_transactions INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_created_occurrences INTEGER := 0;
  v_created_transactions INTEGER := 0;
  v_rate_cutoff_date DATE := (p_execution_time AT TIME ZONE 'UTC')::DATE;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'apply_due_recurring_expenses requires a user id.';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Cannot apply recurring expenses for another user.';
  END IF;

  WITH recurring_scope AS (
    SELECT re.id AS recurring_expense_id, re.user_id, re.name, re.account_id, re.category_id,
      re.currency AS source_currency, re.start_date, re.frequency, re.frequency_effective_from, re.timezone,
      a.currency AS account_currency, (p_execution_time AT TIME ZONE re.timezone)::DATE AS local_business_date
    FROM public.recurring_expenses re
    JOIN public.accounts a ON a.id = re.account_id
    WHERE re.user_id = p_user_id AND re.is_active = true
  ),
  due_occurrences AS (
    SELECT scope.*, schedule.scheduled_date,
      date_trunc('month', schedule.scheduled_date)::DATE AS occurrence_month
    FROM recurring_scope scope
    CROSS JOIN LATERAL (
      SELECT (scope.start_date + series.step * CASE scope.frequency
        WHEN 'weekly' THEN 7 WHEN 'biweekly' THEN 14 ELSE 0 END)::DATE AS scheduled_date
      FROM generate_series(
        0,
        CASE scope.frequency
          WHEN 'weekly' THEN GREATEST(scope.local_business_date - scope.start_date, 0) / 7
          WHEN 'biweekly' THEN GREATEST(scope.local_business_date - scope.start_date, 0) / 14
          ELSE -1
        END
      ) AS series(step)
      WHERE scope.frequency IN ('weekly', 'biweekly')

      UNION ALL

      SELECT public.compute_monthly_charge_date(
        (date_trunc('month', scope.start_date)::DATE + series.step * INTERVAL '1 month')::DATE,
        EXTRACT(DAY FROM scope.start_date)::INTEGER
      ) AS scheduled_date
      FROM generate_series(
        0,
        GREATEST(
          (EXTRACT(YEAR FROM scope.local_business_date)::INTEGER - EXTRACT(YEAR FROM scope.start_date)::INTEGER) * 12
          + EXTRACT(MONTH FROM scope.local_business_date)::INTEGER - EXTRACT(MONTH FROM scope.start_date)::INTEGER,
          0
        )
      ) AS series(step)
      WHERE scope.frequency IN ('monthly', 'quarterly', 'yearly')
        AND series.step % CASE scope.frequency WHEN 'quarterly' THEN 3 WHEN 'yearly' THEN 12 ELSE 1 END = 0
    ) AS schedule
    WHERE schedule.scheduled_date <= scope.local_business_date
      AND schedule.scheduled_date >= scope.frequency_effective_from
  ),
  due_with_amount AS (
    SELECT due.recurring_expense_id, due.user_id, due.name, due.account_id, due.category_id,
      due.source_currency, due.account_currency, due.occurrence_month, due.scheduled_date,
      amt.amount AS source_amount,
      CASE WHEN due.source_currency = due.account_currency THEN 1::NUMERIC(18, 8) ELSE fx.rate END AS exchange_rate,
      ROUND((amt.amount * CASE WHEN due.source_currency = due.account_currency THEN 1::NUMERIC(18, 8) ELSE fx.rate END)::NUMERIC, 2)
        AS account_amount
    FROM due_occurrences due
    JOIN LATERAL (
      SELECT amount.amount FROM public.recurring_expense_amounts amount
      WHERE amount.recurring_expense_id = due.recurring_expense_id
        AND amount.effective_from <= due.scheduled_date
      ORDER BY amount.effective_from DESC, amount.created_at DESC LIMIT 1
    ) amt ON true
    LEFT JOIN LATERAL (
      SELECT rate.rate FROM public.exchange_rates rate
      WHERE rate.base_currency = due.source_currency AND rate.quote_currency = due.account_currency
        AND rate.rate_date <= v_rate_cutoff_date
      ORDER BY rate.rate_date DESC LIMIT 1
    ) fx ON due.source_currency <> due.account_currency
    WHERE due.scheduled_date <= due.local_business_date
      AND (due.source_currency = due.account_currency OR fx.rate IS NOT NULL)
  ),
  inserted_occurrences AS (
    INSERT INTO public.recurring_expense_occurrences (
      recurring_expense_id, user_id, occurrence_month, scheduled_date, amount, source_currency,
      source_amount, account_currency, account_amount, exchange_rate, executed_at, name_snapshot,
      account_id, category_id
    )
    SELECT recurring_expense_id, user_id, occurrence_month, scheduled_date, account_amount,
      source_currency, source_amount, account_currency, account_amount, exchange_rate,
      p_execution_time, name, account_id, category_id
    FROM due_with_amount
    ON CONFLICT (recurring_expense_id, scheduled_date) DO NOTHING
    RETURNING id, recurring_expense_id, user_id, account_id, category_id, account_amount, name_snapshot, scheduled_date
  ),
  inserted_transactions AS (
    INSERT INTO public.transactions (
      user_id, account_id, category_id, type, amount, description, transaction_date,
      recurring_expense_id, recurring_occurrence_id
    )
    SELECT user_id, account_id, category_id, 'expense', account_amount, name_snapshot,
      scheduled_date, recurring_expense_id, id
    FROM inserted_occurrences
    RETURNING id, recurring_occurrence_id
  ),
  updated_occurrences AS (
    UPDATE public.recurring_expense_occurrences occurrence
    SET transaction_id = transaction.id
    FROM inserted_transactions transaction
    WHERE occurrence.id = transaction.recurring_occurrence_id
    RETURNING occurrence.id
  )
  SELECT COALESCE((SELECT COUNT(*) FROM inserted_occurrences), 0),
    COALESCE((SELECT COUNT(*) FROM inserted_transactions), 0)
  INTO v_created_occurrences, v_created_transactions;

  RETURN QUERY SELECT v_created_occurrences, v_created_transactions;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.apply_due_recurring_expenses(UUID, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_due_recurring_expenses(UUID, TIMESTAMPTZ) TO authenticated;
