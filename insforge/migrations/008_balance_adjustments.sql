ALTER TABLE public.transactions
  DROP CONSTRAINT transactions_type_check,
  DROP CONSTRAINT transactions_amount_check,
  DROP CONSTRAINT transactions_transfer_fields_check,
  ADD CONSTRAINT transactions_type_check CHECK (type IN ('income', 'expense', 'transfer', 'adjustment')),
  ADD CONSTRAINT transactions_amount_check CHECK (amount > 0 OR (type = 'adjustment' AND amount < 0)),
  ADD CONSTRAINT transactions_transfer_fields_check CHECK (
    (type = 'transfer'
      AND category_id IS NULL
      AND transfer_account_id IS NOT NULL AND transfer_account_id <> account_id
      AND transfer_amount IS NOT NULL AND transfer_amount > 0
      AND exchange_rate IS NOT NULL AND exchange_rate > 0
      AND transfer_source_currency IS NOT NULL AND transfer_source_currency ~ '^[A-Z]{3}$'
      AND transfer_destination_currency IS NOT NULL AND transfer_destination_currency ~ '^[A-Z]{3}$')
    OR
    (transfer_account_id IS NULL AND transfer_amount IS NULL AND exchange_rate IS NULL
      AND transfer_source_currency IS NULL AND transfer_destination_currency IS NULL
      AND ((type IN ('income', 'expense') AND category_id IS NOT NULL)
        OR (type = 'adjustment' AND category_id IS NULL
          AND recurring_expense_id IS NULL AND recurring_occurrence_id IS NULL
          AND description IS NOT NULL AND btrim(description) <> '')))
  );
