CREATE TABLE public.market_invitation_codes (
  owner uuid PRIMARY KEY,
  code text NOT NULL UNIQUE DEFAULT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  CHECK (code ~ '^[0-9A-F]{12}$')
);
ALTER TABLE public.market_invitation_codes ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.market_invited_signups (
  member uuid PRIMARY KEY,
  inviter uuid NOT NULL CHECK (inviter <> member)
);
ALTER TABLE public.market_invited_signups ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.market_referrals DROP CONSTRAINT market_referrals_source_kind_check,
  ADD CONSTRAINT market_referrals_source_kind_check CHECK (source_kind IN ('listing', 'profile', 'code'));

CREATE OR REPLACE FUNCTION public.seller_slots(seller text)
RETURNS TABLE(used integer, capacity integer, verified boolean, pending boolean, declined boolean)
LANGUAGE sql VOLATILE AS $$
  SELECT
    (SELECT count(*)::int FROM public.listings
      WHERE owner_id = seller AND status = 'active' AND NOT is_example),
    50 + CASE WHEN u."emailVerified" THEN 25 ELSE 0 END
       + CASE WHEN a.avatar_path IS NOT NULL THEN 5 ELSE 0 END
       + CASE WHEN a.cover_path IS NOT NULL THEN 10 ELSE 0 END
       + CASE WHEN u."emailVerified" AND i.member IS NOT NULL THEN 10 ELSE 0 END
       + coalesce(c.extra, 0),
    coalesce(u."emailVerified", false),
    c.requested_at IS NOT NULL AND c.reviewed_at IS NULL,
    c.approved IS FALSE AND c.reviewed_at > now() - interval '24 hours'
  FROM (SELECT seller AS id) s
  LEFT JOIN neon_auth."user" u ON u.id::text = s.id
  LEFT JOIN public.market_profile_appearance a ON a.user_id = u.id
  LEFT JOIN public.market_invited_signups i ON i.member = u.id
  LEFT JOIN public.seller_capacity c ON c.owner_id = s.id
$$;
