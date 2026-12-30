-- One row per month, account, category and type, returned as a single JSON value.
-- A single value is not cut by the limit of rows per response of the Data API.
CREATE OR REPLACE FUNCTION public.finance_monthly_movements()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT COALESCE(jsonb_agg(to_jsonb(movement)), '[]'::jsonb)
  FROM (
    SELECT
      to_char(t.transaction_date, 'YYYY-MM') || '-01' AS transaction_date,
      t.account_id,
      t.category_id,
      t.type,
      t.transfer_account_id,
      t.transfer_source_currency,
      t.transfer_destination_currency,
      SUM(t.amount) AS amount,
      SUM(t.transfer_amount) AS transfer_amount
    FROM public.transactions t
    WHERE t.user_id = (SELECT auth.uid())
    GROUP BY 1, 2, 3, 4, 5, 6, 7
  ) movement;
$$;

REVOKE ALL ON FUNCTION public.finance_monthly_movements() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_monthly_movements() TO authenticated;
