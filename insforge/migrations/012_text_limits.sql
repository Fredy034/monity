-- Run these statements together: if one fails, none is applied.
BEGIN;

-- Wider than the limits of the app, as a last barrier. NOT VALID leaves existing rows as they are
-- and checks every row that is written from now on.
ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_text_length CHECK (char_length(display_name) <= 200) NOT VALID;
ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_text_length CHECK (char_length(name) <= 200) NOT VALID;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_text_length CHECK (
    char_length(name) <= 200 AND char_length(color) <= 100 AND char_length(icon) <= 100
  ) NOT VALID;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_text_length CHECK (char_length(description) <= 2000) NOT VALID;
ALTER TABLE public.recurring_expenses
  ADD CONSTRAINT recurring_expenses_text_length CHECK (char_length(name) <= 200) NOT VALID;

COMMIT;
