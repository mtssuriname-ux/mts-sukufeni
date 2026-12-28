ALTER TABLE public.market_pos_items ADD COLUMN archived_at timestamptz;
-- statement
ALTER TABLE public.market_pos_items ADD CONSTRAINT market_pos_archived_service_check
  CHECK (archived_at IS NULL OR (kind='service' AND NOT active AND source_listing_id IS NULL AND NOT shared AND NOT online_ordering));
-- statement
CREATE TABLE public.market_pickup_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.market_pickup_orders(id) ON DELETE CASCADE,
  recipient uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  side text NOT NULL CHECK (side IN ('buyer','seller')),
  kind text NOT NULL CHECK (kind IN ('order-reserved','order-collected','order-cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (order_id, recipient, kind)
);
-- statement
ALTER TABLE public.market_pickup_notices ENABLE ROW LEVEL SECURITY;
-- statement
CREATE INDEX market_pickup_notice_unread_idx ON public.market_pickup_notices (recipient, created_at DESC, id DESC)
  WHERE read_at IS NULL;
-- statement
ALTER TABLE public.push_queue DROP CONSTRAINT push_queue_kind_check,
  ADD CONSTRAINT push_queue_kind_check CHECK (kind IN ('match','opportunity','chat','registration','pickup'));
-- statement
CREATE FUNCTION public.notify_market_pickup() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.status=NEW.status THEN RETURN NEW; END IF;
  WITH deliveries (recipient,side,kind) AS (
    SELECT NEW.seller,'seller','order-reserved' WHERE NEW.status='reserved'
    UNION ALL SELECT NEW.buyer,'buyer','order-collected' WHERE NEW.status='collected'
    UNION ALL SELECT NEW.buyer,'buyer','order-cancelled' WHERE NEW.status='cancelled'
    UNION ALL SELECT NEW.seller,'seller','order-cancelled' WHERE NEW.status='cancelled'
  ), notices AS (
    INSERT INTO public.market_pickup_notices (order_id,recipient,side,kind)
    SELECT NEW.id,recipient,side,kind FROM deliveries ON CONFLICT DO NOTHING RETURNING id,recipient
  )
  INSERT INTO public.push_queue (endpoint,owner_id,kind,source_id)
  SELECT d.endpoint,d.owner_id,'pickup',n.id FROM notices n
  JOIN public.push_devices d ON d.owner_id=n.recipient::text AND d.chat_alerts
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END
$$;
-- statement
CREATE TRIGGER market_pickup_notice AFTER INSERT OR UPDATE OF status ON public.market_pickup_orders
  FOR EACH ROW EXECUTE FUNCTION public.notify_market_pickup();
