ALTER TABLE public.market_verification_reminders
  DROP CONSTRAINT market_verification_reminders_kind_check,
  ADD CONSTRAINT market_verification_reminders_kind_check
    CHECK (kind IN ('verification','photo','campaign','combined','push','name'));
