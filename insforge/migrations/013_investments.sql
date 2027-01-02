-- Run these statements together: if one fails, none is applied.
BEGIN;

-- A CDT: a deposit with a fixed rate and term. Its money leaves an account and comes back at the end.
CREATE TABLE IF NOT EXISTS public.investments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id),
  -- What this CDT opened with. After a renewal it includes the earlier gain.
  principal NUMERIC(14, 2) NOT NULL CHECK (principal > 0),
  -- What came out of the accounts. A renewal keeps it, so the whole gain is known when the money returns.
  contributed NUMERIC(14, 2) NOT NULL CHECK (contributed > 0),
  annual_rate NUMERIC(6, 3) NOT NULL CHECK (annual_rate >= 0 AND annual_rate <= 100),
  start_date DATE NOT NULL,
  term_months INTEGER NOT NULL CHECK (term_months BETWEEN 1 AND 120),
  maturity_date DATE NOT NULL GENERATED ALWAYS AS ((start_date + make_interval(months => term_months))::DATE) STORED,
  -- False when the balance of the account did not include this money any more.
  is_deducted BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'collected', 'renewed')),
  final_amount NUMERIC(14, 2) CHECK (final_amount > 0),
  closed_on DATE CHECK (closed_on >= start_date),
  renewed_from_id UUID UNIQUE REFERENCES public.investments(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT investments_closed_fields_check CHECK ((status = 'active') = (final_amount IS NULL AND closed_on IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_investments_user_maturity ON public.investments(user_id, maturity_date);
CREATE INDEX IF NOT EXISTS idx_investments_account ON public.investments(account_id);

ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.investments FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.investments TO authenticated;
GRANT ALL ON public.investments TO service_role;

DROP POLICY IF EXISTS investments_own ON public.investments;
CREATE POLICY investments_own ON public.investments
  FOR ALL TO authenticated
  USING (auth.uid() = user_id AND public.is_active_user())
  WITH CHECK (auth.uid() = user_id AND public.is_active_user());

DROP TRIGGER IF EXISTS investments_set_updated_at ON public.investments;
CREATE TRIGGER investments_set_updated_at
BEFORE UPDATE ON public.investments
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- The movements of a CDT. Money that leaves or returns is an adjustment, and only the gain is income.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS investment_id UUID REFERENCES public.investments(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_transactions_investment ON public.transactions(investment_id)
  WHERE investment_id IS NOT NULL;

-- The same function as in 010, with the references to investments.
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
      WHEN 'investment_id' THEN EXISTS (
        SELECT 1 FROM public.investments i WHERE i.id = v_id AND i.user_id = NEW.user_id)
      WHEN 'renewed_from_id' THEN EXISTS (
        SELECT 1 FROM public.investments i WHERE i.id = v_id AND i.user_id = NEW.user_id)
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
  'account_id', 'transfer_account_id', 'category_id', 'recurring_expense_id', 'recurring_occurrence_id', 'investment_id'
);
DROP TRIGGER IF EXISTS investments_validate_references ON public.investments;
CREATE TRIGGER investments_validate_references
BEFORE INSERT OR UPDATE ON public.investments
FOR EACH ROW EXECUTE FUNCTION public.validate_finance_references('account_id', 'renewed_from_id');

-- The functions below change a CDT and its movements together. They run with the permissions of the
-- person, and their error messages are the codes that the app translates.
CREATE OR REPLACE FUNCTION public.lock_investment(p_id UUID, p_status TEXT)
RETURNS public.investments
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_investment public.investments;
BEGIN
  SELECT * INTO v_investment FROM public.investments
  WHERE id = p_id AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
  IF v_investment.status <> p_status THEN RAISE EXCEPTION 'INVESTMENT_STATUS_CHANGED'; END IF;
  RETURN v_investment;
END;
$$;

-- Creates a CDT when p_id is null. A renewed CDT only accepts changes to its rate and term.
CREATE OR REPLACE FUNCTION public.save_investment(
  p_id UUID, p_account_id UUID, p_principal NUMERIC, p_annual_rate NUMERIC,
  p_start_date DATE, p_term_months INTEGER, p_is_deducted BOOLEAN
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_investment public.investments;
  v_account_name TEXT;
  v_id UUID := p_id;
BEGIN
  IF p_id IS NOT NULL THEN
    v_investment := public.lock_investment(p_id, 'active');
    IF v_investment.renewed_from_id IS NOT NULL THEN
      UPDATE public.investments SET annual_rate = p_annual_rate, term_months = p_term_months WHERE id = p_id;
      RETURN p_id;
    END IF;
  END IF;

  SELECT name INTO v_account_name FROM public.accounts WHERE id = p_account_id AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_ACCOUNT'; END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.investments (
      user_id, account_id, principal, contributed, annual_rate, start_date, term_months, is_deducted
    ) VALUES (
      auth.uid(), p_account_id, p_principal, p_principal, p_annual_rate, p_start_date, p_term_months, p_is_deducted
    ) RETURNING id INTO v_id;
  ELSE
    UPDATE public.investments SET
      account_id = p_account_id, principal = p_principal, contributed = p_principal, annual_rate = p_annual_rate,
      start_date = p_start_date, term_months = p_term_months, is_deducted = p_is_deducted
    WHERE id = p_id;
    DELETE FROM public.transactions WHERE investment_id = p_id;
  END IF;

  IF p_is_deducted THEN
    INSERT INTO public.transactions (user_id, account_id, type, amount, description, transaction_date, investment_id)
    VALUES (auth.uid(), p_account_id, 'adjustment', -p_principal, 'CDT ' || v_account_name, p_start_date, v_id);
  END IF;
  RETURN v_id;
END;
$$;

-- The money returns to an account. What exceeds the money contributed is income.
CREATE OR REPLACE FUNCTION public.collect_investment(
  p_id UUID, p_account_id UUID, p_final_amount NUMERIC, p_closed_on DATE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_investment public.investments := public.lock_investment(p_id, 'active');
  v_origin public.accounts;
  v_category_id UUID;
BEGIN
  IF p_closed_on < v_investment.start_date THEN RAISE EXCEPTION 'INVALID_CLOSING_DATE'; END IF;
  SELECT * INTO v_origin FROM public.accounts WHERE id = v_investment.account_id;
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts
    WHERE id = p_account_id AND user_id = auth.uid() AND currency = v_origin.currency
  ) THEN RAISE EXCEPTION 'INVALID_ACCOUNT'; END IF;

  UPDATE public.investments SET status = 'collected', final_amount = p_final_amount, closed_on = p_closed_on
  WHERE id = p_id;
  INSERT INTO public.transactions (user_id, account_id, type, amount, description, transaction_date, investment_id)
  VALUES (auth.uid(), p_account_id, 'adjustment', LEAST(p_final_amount, v_investment.contributed),
    'CDT ' || v_origin.name, p_closed_on, p_id);

  IF p_final_amount > v_investment.contributed THEN
    SELECT id INTO STRICT v_category_id FROM public.categories
    WHERE user_id IS NULL AND type = 'income' AND name = 'Investments';
    INSERT INTO public.transactions (
      user_id, account_id, category_id, type, amount, description, transaction_date, investment_id
    ) VALUES (auth.uid(), p_account_id, v_category_id, 'income', p_final_amount - v_investment.contributed,
      'CDT ' || v_origin.name, p_closed_on, p_id);
  END IF;
END;
$$;

-- Opens another CDT with everything the first one returned. No account changes.
CREATE OR REPLACE FUNCTION public.renew_investment(
  p_id UUID, p_final_amount NUMERIC, p_closed_on DATE, p_annual_rate NUMERIC, p_term_months INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_investment public.investments := public.lock_investment(p_id, 'active');
  v_id UUID;
BEGIN
  IF p_closed_on < v_investment.start_date THEN RAISE EXCEPTION 'INVALID_CLOSING_DATE'; END IF;
  UPDATE public.investments SET status = 'renewed', final_amount = p_final_amount, closed_on = p_closed_on
  WHERE id = p_id;
  INSERT INTO public.investments (
    user_id, account_id, principal, contributed, annual_rate, start_date, term_months, is_deducted, renewed_from_id
  ) VALUES (
    auth.uid(), v_investment.account_id, p_final_amount, v_investment.contributed, p_annual_rate, p_closed_on,
    p_term_months, v_investment.is_deducted, p_id
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Undoes a collection that was saved by mistake. The opening movement is the only negative one.
CREATE OR REPLACE FUNCTION public.reopen_investment(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM public.lock_investment(p_id, 'collected');
  DELETE FROM public.transactions WHERE investment_id = p_id AND amount > 0;
  UPDATE public.investments SET status = 'active', final_amount = NULL, closed_on = NULL WHERE id = p_id;
END;
$$;

-- Deletes a CDT with its movements. The one it renewed, if any, is active again.
CREATE OR REPLACE FUNCTION public.delete_investment(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_investment public.investments;
BEGIN
  SELECT * INTO v_investment FROM public.investments
  WHERE id = p_id AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
  IF v_investment.status = 'renewed' THEN RAISE EXCEPTION 'INVESTMENT_RENEWED'; END IF;
  DELETE FROM public.investments WHERE id = p_id;
  UPDATE public.investments SET status = 'active', final_amount = NULL, closed_on = NULL
  WHERE id = v_investment.renewed_from_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION
  public.lock_investment(UUID, TEXT),
  public.save_investment(UUID, UUID, NUMERIC, NUMERIC, DATE, INTEGER, BOOLEAN),
  public.collect_investment(UUID, UUID, NUMERIC, DATE),
  public.renew_investment(UUID, NUMERIC, DATE, NUMERIC, INTEGER),
  public.reopen_investment(UUID),
  public.delete_investment(UUID)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.lock_investment(UUID, TEXT),
  public.save_investment(UUID, UUID, NUMERIC, NUMERIC, DATE, INTEGER, BOOLEAN),
  public.collect_investment(UUID, UUID, NUMERIC, DATE),
  public.renew_investment(UUID, NUMERIC, DATE, NUMERIC, INTEGER),
  public.reopen_investment(UUID),
  public.delete_investment(UUID)
TO authenticated;

-- The same function as in 011, with the investments before the accounts they refer to.
CREATE OR REPLACE FUNCTION public.delete_user_account(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  DELETE FROM public.recurring_expense_occurrences WHERE user_id = p_user_id;
  DELETE FROM public.transactions WHERE user_id = p_user_id;
  DELETE FROM public.investments WHERE user_id = p_user_id;
  DELETE FROM public.recurring_expenses WHERE user_id = p_user_id;
  DELETE FROM public.budgets WHERE user_id = p_user_id;
  DELETE FROM public.accounts WHERE user_id = p_user_id;
  DELETE FROM public.categories WHERE user_id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;
  RETURN FOUND;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.delete_user_account(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_account(UUID) TO service_role;

COMMIT;
