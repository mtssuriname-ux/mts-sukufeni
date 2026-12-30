ALTER TABLE public.market_cme_cash_rate
  ADD COLUMN retrieved_via text CHECK (retrieved_via = 'explore-suriname');

CREATE TABLE public.market_registration_email_queue (
  registration_id uuid REFERENCES public.market_admin_registrations(user_id) ON DELETE CASCADE,
  admin_id uuid REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  account_name text NOT NULL,
  total_users integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz,
  PRIMARY KEY (registration_id, admin_id)
);
ALTER TABLE public.market_registration_email_queue ENABLE ROW LEVEL SECURITY;
CREATE INDEX market_registration_email_pending
  ON public.market_registration_email_queue (available_at) WHERE sent_at IS NULL;

CREATE FUNCTION public.queue_new_registration_email()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.market_registration_email_queue (registration_id, admin_id, account_name, total_users)
  SELECT NEW.user_id, admin.user_id, coalesce(account.name, 'Een nieuw account'), NEW.total_users
  FROM neon_auth."user" account
  CROSS JOIN public.market_admins admin
  JOIN neon_auth."user" recipient ON recipient.id = admin.user_id
  WHERE account.id = NEW.user_id AND account."createdAt" > now() - interval '1 day'
    AND recipient."emailVerified" AND NOT coalesce(recipient.banned, false)
  ON CONFLICT (registration_id, admin_id) DO NOTHING;
  RETURN NEW;
END
$$;

CREATE TRIGGER market_queue_new_registration_email
  AFTER INSERT ON public.market_admin_registrations
  FOR EACH ROW EXECUTE FUNCTION public.queue_new_registration_email();
REVOKE ALL ON FUNCTION public.queue_new_registration_email() FROM PUBLIC;
