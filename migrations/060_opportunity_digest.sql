CREATE TABLE public.market_opportunity_preferences (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  email_enabled boolean NOT NULL DEFAULT true,
  app_enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE public.market_opportunity_digests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  day date NOT NULL,
  request_ids uuid[] NOT NULL CHECK (cardinality(request_ids) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  email_attempts integer NOT NULL DEFAULT 0,
  email_retry_at timestamptz NOT NULL DEFAULT now(),
  email_sent_at timestamptz,
  UNIQUE (user_id,day)
);

ALTER TABLE public.market_opportunity_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_opportunity_digests ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.market_digest_eligible(r public.search_requests, seller text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog,public AS $$
  SELECT r.closed_as IS NULL AND r.expires_at > now() AND r.owner_id <> seller
    AND public.safe_market_query(r.query)
    AND NOT public.market_chat_blocked(r.owner_id,seller)
    AND NOT EXISTS (SELECT FROM public.opportunity_skips s WHERE s.request_id=r.id AND s.seller_id=seller)
    AND NOT EXISTS (SELECT FROM public.listing_conversations c WHERE c.request_id=r.id AND c.seller_id=seller)
    AND NOT EXISTS (
      SELECT FROM public.search_match_notifications n JOIN public.listings l ON l.id=n.listing_id
      WHERE n.request_id=r.id AND l.owner_id=seller AND public.matches_search_request(r,l)
    );
$$;

ALTER TABLE public.push_queue DROP CONSTRAINT push_queue_kind_check,
  ADD CONSTRAINT push_queue_kind_check CHECK (kind IN ('match','opportunity','chat','registration','pickup','opportunity-digest'));

CREATE OR REPLACE FUNCTION public.queue_seller_push()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog,public AS $$
BEGIN
  -- Daily digests now queue seller notifications after checking eligibility.
  RETURN NEW;
END
$$;
