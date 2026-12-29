-- Distinguish existing-account eligibility from a user's own confirmation.
ALTER TABLE public.market_adult_attestations
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'self_declared'
  CHECK (source IN ('self_declared', 'legacy_account'));
-- statement
-- Keep the cutoff fixed so reruns cannot grant eligibility to later signups.
INSERT INTO public.market_adult_attestations (user_id, source)
SELECT id, 'legacy_account'
FROM neon_auth."user"
WHERE "createdAt" <= TIMESTAMPTZ '2026-12-28 14:20:44.155+00'
ON CONFLICT (user_id) DO NOTHING;
