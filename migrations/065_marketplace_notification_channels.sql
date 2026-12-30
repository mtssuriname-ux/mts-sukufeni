ALTER TABLE public.push_devices ADD COLUMN favorite_alerts boolean NOT NULL DEFAULT false;
-- statement
ALTER TABLE public.push_queue DROP CONSTRAINT push_queue_kind_check,
  ADD CONSTRAINT push_queue_kind_check CHECK (kind IN ('match','opportunity','chat','registration','pickup','opportunity-digest','favorite'));
-- statement
CREATE FUNCTION public.market_has_regular_push(account text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT EXISTS (SELECT FROM public.push_devices d WHERE d.owner_id=account
    AND (d.chat_alerts OR d.buyer_matches OR d.seller_opportunities OR d.favorite_alerts))
$$;
-- statement
CREATE TABLE public.market_email_preferences (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  activity boolean NOT NULL DEFAULT false,
  favorites boolean NOT NULL DEFAULT false,
  matches boolean NOT NULL DEFAULT false
);
-- statement
ALTER TABLE public.market_email_preferences ENABLE ROW LEVEL SECURITY;
-- statement
CREATE TABLE public.market_favorite_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  recipient uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('listing','seller')),
  target_id uuid NOT NULL,
  UNIQUE (actor,kind,target_id),
  CHECK (actor<>recipient)
);
-- statement
ALTER TABLE public.market_favorite_notices ENABLE ROW LEVEL SECURITY;
-- statement
CREATE TABLE public.market_notification_email_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('chat','pickup','match','favorite')),
  source_id uuid NOT NULL,
  available_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz,
  UNIQUE (recipient,kind,source_id)
);
-- statement
ALTER TABLE public.market_notification_email_queue ENABLE ROW LEVEL SECURITY;
-- statement
CREATE INDEX market_email_queue_pending ON public.market_notification_email_queue (available_at) WHERE sent_at IS NULL;
-- statement
CREATE FUNCTION public.market_queue_notification_email() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE recipient_id text; event_kind text;
BEGIN
  IF TG_TABLE_NAME='listing_messages' THEN
    event_kind:='chat';
    SELECT CASE WHEN NEW.sender_id=c.buyer_id THEN c.seller_id ELSE c.buyer_id END INTO recipient_id
    FROM public.listing_conversations c
    WHERE c.id=NEW.conversation_id AND NEW.sender_id IN (c.buyer_id,c.seller_id)
      AND NOT public.market_chat_blocked(c.buyer_id,c.seller_id);
  ELSIF TG_TABLE_NAME='search_match_notifications' THEN
    event_kind:='match';
    SELECT owner_id INTO recipient_id FROM public.search_requests WHERE id=NEW.request_id;
  ELSE
    recipient_id:=NEW.recipient::text;
    event_kind:=CASE WHEN TG_TABLE_NAME='market_pickup_notices' THEN 'pickup' ELSE 'favorite' END;
  END IF;
  INSERT INTO public.market_notification_email_queue (recipient,kind,source_id)
  SELECT p.user_id,event_kind,NEW.id
  FROM public.market_email_preferences p JOIN neon_auth."user" u ON u.id=p.user_id
  WHERE p.user_id::text=recipient_id AND u."emailVerified" AND NOT coalesce(u.banned,false)
    AND CASE event_kind WHEN 'favorite' THEN p.favorites WHEN 'match' THEN p.matches ELSE p.activity END
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END
$$;
-- statement
CREATE TRIGGER market_chat_email AFTER INSERT ON public.listing_messages FOR EACH ROW EXECUTE FUNCTION public.market_queue_notification_email();
-- statement
CREATE TRIGGER market_pickup_email AFTER INSERT ON public.market_pickup_notices FOR EACH ROW EXECUTE FUNCTION public.market_queue_notification_email();
-- statement
CREATE TRIGGER market_match_email AFTER INSERT ON public.search_match_notifications FOR EACH ROW EXECUTE FUNCTION public.market_queue_notification_email();
-- statement
CREATE TRIGGER market_favorite_email AFTER INSERT ON public.market_favorite_notices FOR EACH ROW EXECUTE FUNCTION public.market_queue_notification_email();
-- statement
CREATE FUNCTION public.market_queue_favorite_notice() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE favorite_kind text;
BEGIN
  favorite_kind:=CASE WHEN TG_TABLE_NAME='saved_listings' THEN 'listing' ELSE 'seller' END;
  WITH created AS (
    INSERT INTO public.market_favorite_notices (actor,recipient,listing_id,kind,target_id)
    SELECT actor.id,owner.id,l.id,favorite_kind,CASE WHEN favorite_kind='listing' THEN l.id ELSE owner.id END
    FROM public.listings l JOIN neon_auth."user" owner ON owner.id::text=l.owner_id
    JOIN neon_auth."user" actor ON actor.id::text=NEW.user_id
    WHERE l.id=NEW.listing_id AND l.status='active' AND NOT l.is_example
      AND actor.id<>owner.id AND NOT coalesce(owner.banned,false)
      AND NOT public.market_chat_blocked(NEW.user_id,l.owner_id)
    ON CONFLICT DO NOTHING RETURNING id,recipient
  )
  INSERT INTO public.push_queue (endpoint,owner_id,kind,source_id)
  SELECT d.endpoint,d.owner_id,'favorite',n.id FROM created n
  JOIN public.push_devices d ON d.owner_id=n.recipient::text AND d.favorite_alerts
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END
$$;
-- statement
CREATE TRIGGER market_listing_favorite_notice AFTER INSERT ON public.saved_listings FOR EACH ROW EXECUTE FUNCTION public.market_queue_favorite_notice();
-- statement
CREATE TRIGGER market_seller_favorite_notice AFTER INSERT ON public.saved_sellers FOR EACH ROW EXECUTE FUNCTION public.market_queue_favorite_notice();
-- statement
REVOKE ALL ON FUNCTION public.market_queue_notification_email(),public.market_queue_favorite_notice() FROM PUBLIC;
