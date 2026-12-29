ALTER TABLE public.listings
  DROP CONSTRAINT listings_condition_check,
  ADD CONSTRAINT listings_condition_check CHECK (
    (category = 'Diensten' AND condition = 'Niet van toepassing')
    OR (category = 'Vastgoed' AND condition IN ('Nieuw', 'Gebruikt', 'Niet van toepassing'))
    OR (category NOT IN ('Diensten', 'Vastgoed') AND condition IN ('Nieuw', 'Gebruikt'))
  );
