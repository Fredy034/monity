-- Run these statements together: if one fails, none is applied.
BEGIN;

-- Which version of each text a person accepted, and when.
CREATE TABLE IF NOT EXISTS public.user_acceptances (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document TEXT NOT NULL CHECK (document IN ('legal', 'ai_analysis')),
  version TEXT NOT NULL CHECK (char_length(version) BETWEEN 1 AND 40),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, document, version)
);

ALTER TABLE public.user_acceptances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_acceptances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_acceptances TO authenticated;
-- The date is always the one of the server.
GRANT INSERT (user_id, document, version) ON public.user_acceptances TO authenticated;
GRANT ALL ON public.user_acceptances TO service_role;

DROP POLICY IF EXISTS user_acceptances_select_own ON public.user_acceptances;
CREATE POLICY user_acceptances_select_own ON public.user_acceptances
  FOR SELECT TO authenticated USING (auth.uid() = user_id AND public.is_active_user());
DROP POLICY IF EXISTS user_acceptances_insert_own ON public.user_acceptances;
CREATE POLICY user_acceptances_insert_own ON public.user_acceptances
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id AND public.is_active_user());

-- Deletes a person and everything they saved. Some tables restrict deletes, so the order matters.
CREATE OR REPLACE FUNCTION public.delete_user_account(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  DELETE FROM public.recurring_expense_occurrences WHERE user_id = p_user_id;
  DELETE FROM public.transactions WHERE user_id = p_user_id;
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

-- Technical records that are no longer useful. It never deletes financial data or accounts.
CREATE OR REPLACE FUNCTION public.purge_technical_records()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_usage INTEGER;
  v_dismissals INTEGER;
BEGIN
  DELETE FROM public.ai_insight_usage WHERE window_start < now() - INTERVAL '30 days';
  GET DIAGNOSTICS v_usage = ROW_COUNT;
  DELETE FROM public.finance_reminder_dismissals WHERE dismissed_at < now() - INTERVAL '13 months';
  GET DIAGNOSTICS v_dismissals = ROW_COUNT;
  RETURN v_usage + v_dismissals;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.purge_technical_records() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_technical_records() TO service_role;

COMMIT;
