-- Run these statements together: if one fails, none is applied.
BEGIN;

-- A CDT pays its interest at maturity or every month.
ALTER TABLE public.investments
  ADD COLUMN IF NOT EXISTS payout TEXT NOT NULL DEFAULT 'maturity' CHECK (payout IN ('maturity', 'monthly'));
-- The nominal rate that the bank shows, if the person wrote it. Otherwise it comes from the effective one.
ALTER TABLE public.investments
  ADD COLUMN IF NOT EXISTS nominal_rate NUMERIC(6, 3) CHECK (nominal_rate >= 0 AND nominal_rate <= 100);

-- Which monthly payment of its CDT an income is. Empty in every other transaction.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS payout_number INTEGER;
ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_payout_number_check,
  ADD CONSTRAINT transactions_payout_number_check
  CHECK (payout_number IS NULL OR (payout_number > 0 AND investment_id IS NOT NULL AND type = 'income'));
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_investment_payout
  ON public.transactions(investment_id, payout_number) WHERE payout_number IS NOT NULL;

-- The same functions as in 013, with the way to pay and the nominal rate. What was already paid limits what can change.
DROP FUNCTION IF EXISTS public.save_investment(UUID, UUID, NUMERIC, NUMERIC, DATE, INTEGER, BOOLEAN);
CREATE OR REPLACE FUNCTION public.save_investment(
  p_id UUID, p_account_id UUID, p_principal NUMERIC, p_annual_rate NUMERIC,
  p_start_date DATE, p_term_months INTEGER, p_is_deducted BOOLEAN, p_payout TEXT DEFAULT 'maturity',
  p_nominal_rate NUMERIC DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_investment public.investments;
  v_account public.accounts;
  v_last_payout INTEGER;
  v_first_payout_date DATE;
  v_id UUID := p_id;
BEGIN
  IF p_id IS NOT NULL THEN
    v_investment := public.lock_investment(p_id, 'active');
    SELECT MAX(payout_number), MIN(transaction_date) INTO v_last_payout, v_first_payout_date
    FROM public.transactions WHERE investment_id = p_id AND payout_number IS NOT NULL;
    IF v_last_payout IS NOT NULL AND (p_payout <> 'monthly' OR p_term_months < v_last_payout) THEN
      RAISE EXCEPTION 'INVESTMENT_HAS_PAYOUTS';
    END IF;
    IF v_investment.renewed_from_id IS NOT NULL THEN
      UPDATE public.investments SET annual_rate = p_annual_rate, term_months = p_term_months, payout = p_payout,
        nominal_rate = p_nominal_rate
      WHERE id = p_id;
      RETURN p_id;
    END IF;
  END IF;

  SELECT * INTO v_account FROM public.accounts WHERE id = p_account_id AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_ACCOUNT'; END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.investments (
      user_id, account_id, principal, contributed, annual_rate, start_date, term_months, is_deducted, payout,
      nominal_rate
    ) VALUES (
      auth.uid(), p_account_id, p_principal, p_principal, p_annual_rate, p_start_date, p_term_months, p_is_deducted,
      p_payout, p_nominal_rate
    ) RETURNING id INTO v_id;
  ELSE
    IF v_last_payout IS NOT NULL AND (
      p_start_date > v_first_payout_date
      OR v_account.currency <> (SELECT currency FROM public.accounts WHERE id = v_investment.account_id)
    ) THEN
      RAISE EXCEPTION 'INVESTMENT_HAS_PAYOUTS';
    END IF;
    UPDATE public.investments SET
      account_id = p_account_id, principal = p_principal, contributed = p_principal, annual_rate = p_annual_rate,
      start_date = p_start_date, term_months = p_term_months, is_deducted = p_is_deducted, payout = p_payout,
      nominal_rate = p_nominal_rate
    WHERE id = p_id;
    DELETE FROM public.transactions WHERE investment_id = p_id AND payout_number IS NULL;
  END IF;

  IF p_is_deducted THEN
    INSERT INTO public.transactions (user_id, account_id, type, amount, description, transaction_date, investment_id)
    VALUES (auth.uid(), p_account_id, 'adjustment', -p_principal, 'CDT ' || v_account.name, p_start_date, v_id);
  END IF;
  RETURN v_id;
END;
$$;

DROP FUNCTION IF EXISTS public.renew_investment(UUID, NUMERIC, DATE, NUMERIC, INTEGER);
CREATE OR REPLACE FUNCTION public.renew_investment(
  p_id UUID, p_final_amount NUMERIC, p_closed_on DATE, p_annual_rate NUMERIC, p_term_months INTEGER,
  p_payout TEXT DEFAULT 'maturity', p_nominal_rate NUMERIC DEFAULT NULL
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
    user_id, account_id, principal, contributed, annual_rate, start_date, term_months, is_deducted, renewed_from_id,
    payout, nominal_rate
  ) VALUES (
    auth.uid(), v_investment.account_id, p_final_amount, v_investment.contributed, p_annual_rate, p_closed_on,
    p_term_months, v_investment.is_deducted, p_id, p_payout, p_nominal_rate
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- The monthly payments stay when the collection is undone.
CREATE OR REPLACE FUNCTION public.reopen_investment(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM public.lock_investment(p_id, 'collected');
  DELETE FROM public.transactions WHERE investment_id = p_id AND amount > 0 AND payout_number IS NULL;
  UPDATE public.investments SET status = 'active', final_amount = NULL, closed_on = NULL WHERE id = p_id;
END;
$$;

-- Records the next monthly payment as income. The principal stays invested.
CREATE OR REPLACE FUNCTION public.record_investment_payout(
  p_id UUID, p_account_id UUID, p_amount NUMERIC, p_paid_on DATE
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_investment public.investments := public.lock_investment(p_id, 'active');
  v_origin public.accounts;
  v_category_id UUID;
  v_number INTEGER;
BEGIN
  SELECT COALESCE(MAX(payout_number), 0) + 1 INTO v_number
  FROM public.transactions WHERE investment_id = p_id;
  IF v_investment.payout <> 'monthly' OR v_number > v_investment.term_months THEN
    RAISE EXCEPTION 'INVESTMENT_NO_PAYOUT_DUE';
  END IF;
  IF p_paid_on < v_investment.start_date THEN RAISE EXCEPTION 'INVALID_CLOSING_DATE'; END IF;
  SELECT * INTO v_origin FROM public.accounts WHERE id = v_investment.account_id;
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts
    WHERE id = p_account_id AND user_id = auth.uid() AND currency = v_origin.currency
  ) THEN RAISE EXCEPTION 'INVALID_ACCOUNT'; END IF;

  SELECT id INTO STRICT v_category_id FROM public.categories
  WHERE user_id IS NULL AND type = 'income' AND name = 'Investments';
  INSERT INTO public.transactions (
    user_id, account_id, category_id, type, amount, description, transaction_date, investment_id, payout_number
  ) VALUES (auth.uid(), p_account_id, v_category_id, 'income', p_amount, 'CDT ' || v_origin.name, p_paid_on, p_id,
    v_number);
  RETURN v_number;
END;
$$;

-- Removes the last monthly payment, saved by mistake.
CREATE OR REPLACE FUNCTION public.undo_investment_payout(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM public.lock_investment(p_id, 'active');
  DELETE FROM public.transactions WHERE investment_id = p_id AND payout_number = (
    SELECT MAX(payout_number) FROM public.transactions WHERE investment_id = p_id
  );
  IF NOT FOUND THEN RAISE EXCEPTION 'INVESTMENT_STATUS_CHANGED'; END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION
  public.save_investment(UUID, UUID, NUMERIC, NUMERIC, DATE, INTEGER, BOOLEAN, TEXT, NUMERIC),
  public.renew_investment(UUID, NUMERIC, DATE, NUMERIC, INTEGER, TEXT, NUMERIC),
  public.record_investment_payout(UUID, UUID, NUMERIC, DATE),
  public.undo_investment_payout(UUID)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.save_investment(UUID, UUID, NUMERIC, NUMERIC, DATE, INTEGER, BOOLEAN, TEXT, NUMERIC),
  public.renew_investment(UUID, NUMERIC, DATE, NUMERIC, INTEGER, TEXT, NUMERIC),
  public.record_investment_payout(UUID, UUID, NUMERIC, DATE),
  public.undo_investment_payout(UUID)
TO authenticated;

COMMIT;
