-- Run these statements together: if one fails, none is applied.
BEGIN;

-- SEC-001: default privileges also grant new functions to anon, so PUBLIC alone is not enough.
CREATE OR REPLACE FUNCTION public.apply_due_recurring_expenses(
  p_user_id UUID DEFAULT auth.uid(),
  p_execution_time TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE(created_occurrences INTEGER, created_transactions INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_created_occurrences INTEGER := 0;
  v_created_transactions INTEGER := 0;
  v_execution_time TIMESTAMPTZ := p_execution_time;
  v_rate_cutoff_date DATE;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'apply_due_recurring_expenses requires a user id.';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Cannot apply recurring expenses for another user.';
  END IF;

  IF auth.uid() IS NULL AND auth.role() IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'Sign in to apply recurring expenses.' USING ERRCODE = '42501';
  END IF;

  -- A person cannot charge their expenses ahead of time.
  IF auth.uid() IS NOT NULL THEN
    v_execution_time := LEAST(p_execution_time, now());
  END IF;
  v_rate_cutoff_date := (v_execution_time AT TIME ZONE 'UTC')::DATE;

  WITH recurring_scope AS (
    SELECT re.id AS recurring_expense_id, re.user_id, re.name, re.account_id, re.category_id,
      re.currency AS source_currency, re.start_date, re.frequency, re.frequency_effective_from, re.timezone,
      a.currency AS account_currency, (v_execution_time AT TIME ZONE re.timezone)::DATE AS local_business_date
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
        AND amount.user_id = due.user_id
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
      v_execution_time, name, account_id, category_id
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

REVOKE EXECUTE ON FUNCTION public.apply_due_recurring_expenses(UUID, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_due_recurring_expenses(UUID, TIMESTAMPTZ) TO authenticated, service_role;

-- SEC-003: a person whose data fails no longer stops the daily job for everyone else.
DROP FUNCTION public.apply_due_recurring_expenses_for_all(TIMESTAMPTZ);
CREATE FUNCTION public.apply_due_recurring_expenses_for_all(
  p_execution_time TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE(processed_users INTEGER, failed_users INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_processed INTEGER := 0;
  v_failed INTEGER := 0;
BEGIN
  FOR v_user_id IN
    SELECT DISTINCT re.user_id FROM public.recurring_expenses re WHERE re.is_active = true
  LOOP
    BEGIN
      PERFORM public.apply_due_recurring_expenses(v_user_id, p_execution_time);
      v_processed := v_processed + 1;
    EXCEPTION WHEN OTHERS THEN
      v_failed := v_failed + 1;
      RAISE WARNING 'Recurring expenses failed for user % (%).', v_user_id, SQLSTATE;
    END;
  END LOOP;

  RETURN QUERY SELECT v_processed, v_failed;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.apply_due_recurring_expenses_for_all(TIMESTAMPTZ)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_due_recurring_expenses_for_all(TIMESTAMPTZ) TO service_role;

CREATE OR REPLACE FUNCTION public.validate_recurring_time_zone()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  -- Raises an error when PostgreSQL does not know the time zone.
  PERFORM now() AT TIME ZONE NEW.timezone;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS recurring_expenses_validate_time_zone ON public.recurring_expenses;
CREATE TRIGGER recurring_expenses_validate_time_zone
BEFORE INSERT OR UPDATE OF timezone ON public.recurring_expenses
FOR EACH ROW EXECUTE FUNCTION public.validate_recurring_time_zone();

-- SEC-002: a foreign key proves that the row exists, not that it belongs to the same person.
-- Only references that are new or changed are checked, so cascades and older rows keep working.
CREATE OR REPLACE FUNCTION public.validate_finance_references()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_new JSONB := to_jsonb(NEW);
  v_old JSONB := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE '{}'::JSONB END;
  v_owner_changed BOOLEAN := v_new->>'user_id' IS DISTINCT FROM v_old->>'user_id';
  v_column TEXT;
  v_id UUID;
  v_valid BOOLEAN;
BEGIN
  FOREACH v_column IN ARRAY TG_ARGV LOOP
    v_id := (v_new->>v_column)::UUID;
    CONTINUE WHEN v_id IS NULL;
    CONTINUE WHEN NOT v_owner_changed AND v_new->>v_column IS NOT DISTINCT FROM v_old->>v_column;

    v_valid := CASE v_column
      WHEN 'account_id' THEN EXISTS (
        SELECT 1 FROM public.accounts a WHERE a.id = v_id AND a.user_id = NEW.user_id)
      WHEN 'transfer_account_id' THEN EXISTS (
        SELECT 1 FROM public.accounts a WHERE a.id = v_id AND a.user_id = NEW.user_id)
      WHEN 'category_id' THEN EXISTS (
        SELECT 1 FROM public.categories c WHERE c.id = v_id AND (c.user_id IS NULL OR c.user_id = NEW.user_id))
      WHEN 'recurring_expense_id' THEN EXISTS (
        SELECT 1 FROM public.recurring_expenses r WHERE r.id = v_id AND r.user_id = NEW.user_id)
      WHEN 'recurring_occurrence_id' THEN EXISTS (
        SELECT 1 FROM public.recurring_expense_occurrences o WHERE o.id = v_id AND o.user_id = NEW.user_id)
      ELSE false
    END;
    IF NOT v_valid THEN
      RAISE EXCEPTION 'Invalid reference: %.', v_column USING ERRCODE = '42501';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.validate_finance_references() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS transactions_validate_references ON public.transactions;
CREATE TRIGGER transactions_validate_references
BEFORE INSERT OR UPDATE ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.validate_finance_references(
  'account_id', 'transfer_account_id', 'category_id', 'recurring_expense_id', 'recurring_occurrence_id'
);
DROP TRIGGER IF EXISTS budgets_validate_references ON public.budgets;
CREATE TRIGGER budgets_validate_references
BEFORE INSERT OR UPDATE ON public.budgets
FOR EACH ROW EXECUTE FUNCTION public.validate_finance_references('category_id');
DROP TRIGGER IF EXISTS recurring_expense_amounts_validate_references ON public.recurring_expense_amounts;
CREATE TRIGGER recurring_expense_amounts_validate_references
BEFORE INSERT OR UPDATE ON public.recurring_expense_amounts
FOR EACH ROW EXECUTE FUNCTION public.validate_finance_references('recurring_expense_id');

-- SEC-004: the email of a profile is always the one verified by Supabase Auth.
CREATE OR REPLACE FUNCTION public.copy_profile_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  SELECT COALESCE(account.email, NEW.email) INTO NEW.email
  FROM auth.users AS account
  WHERE account.id = NEW.user_id;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.copy_profile_email() FROM PUBLIC, anon, authenticated;

UPDATE public.user_profiles AS profile
SET email = account.email
FROM auth.users AS account
WHERE account.id = profile.user_id
  AND account.email IS NOT NULL
  AND profile.email IS DISTINCT FROM account.email;

DROP TRIGGER IF EXISTS user_profiles_copy_email ON public.user_profiles;
CREATE TRIGGER user_profiles_copy_email
BEFORE INSERT OR UPDATE ON public.user_profiles
FOR EACH ROW EXECUTE FUNCTION public.copy_profile_email();

COMMIT;
