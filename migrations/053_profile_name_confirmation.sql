ALTER TABLE public.market_profiles
  ADD COLUMN confirmed_name text,
  ADD CONSTRAINT market_profiles_confirmed_name_length
    CHECK (confirmed_name IS NULL OR char_length(confirmed_name) BETWEEN 2 AND 60);
