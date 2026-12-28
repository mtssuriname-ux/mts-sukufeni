ALTER TABLE public.search_requests
  ADD COLUMN budget_amount numeric(11,2),
  ADD COLUMN budget_currency text,
  ADD CONSTRAINT search_requests_budget_pair_check CHECK (
    (budget_amount IS NULL AND budget_currency IS NULL) OR
    (budget_amount IS NOT NULL AND budget_amount > 0 AND budget_amount <= 999999999.99
      AND budget_currency IS NOT NULL AND budget_currency IN ('SRD', 'USD', 'EUR'))
  );
