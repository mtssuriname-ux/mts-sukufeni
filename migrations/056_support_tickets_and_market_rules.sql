CREATE TABLE public.market_reminder_history (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  actor uuid,
  actor_name text,
  kind text NOT NULL,
  sent_at timestamptz NOT NULL
);
-- statement
ALTER TABLE public.market_reminder_history ENABLE ROW LEVEL SECURITY;
-- statement
CREATE INDEX market_reminder_history_account_idx ON public.market_reminder_history (user_id, sent_at DESC, id DESC);
-- statement
INSERT INTO public.market_reminder_history (id, user_id, actor, actor_name, kind, sent_at)
SELECT r.attempt_id, r.user_id, r.actor, coalesce(w.actor_name, a.name), r.kind, r.sent_at
FROM public.market_verification_reminders r
LEFT JOIN neon_auth."user" a ON a.id=r.actor
LEFT JOIN public.market_admin_work w ON w.id=r.attempt_id
WHERE r.sent_at >= r.attempt_started_at;
-- statement
CREATE TABLE public.market_support_tickets (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('question','request','complaint')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 100),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- statement
ALTER TABLE public.market_support_tickets ENABLE ROW LEVEL SECURITY;
-- statement
CREATE INDEX market_support_tickets_owner_idx ON public.market_support_tickets (owner_id, updated_at DESC, id DESC);
-- statement
CREATE INDEX market_support_tickets_queue_idx ON public.market_support_tickets (status, updated_at DESC, id DESC);
-- statement
CREATE TABLE public.market_support_messages (
  id uuid PRIMARY KEY,
  ticket_id uuid NOT NULL REFERENCES public.market_support_tickets(id) ON DELETE CASCADE,
  author_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  staff boolean NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- statement
ALTER TABLE public.market_support_messages ENABLE ROW LEVEL SECURITY;
-- statement
CREATE INDEX market_support_messages_ticket_idx ON public.market_support_messages (ticket_id, created_at, id);
-- statement
CREATE FUNCTION public.market_prohibited_trade_text(content text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT regexp_replace(normalize(content, NFKC),
    '(weed[[:space:]_-]+(killers?|trimmers?|eaters?|whackers?|control)|(kit|lijm|verf|water|schuim|vet)[[:space:]_-]+pistool)', '', 'gi')
    ~* '(^|[^[:alnum:]])(wapen(s)?|firearms?|handguns?|vuur[[:space:]_-]*wapen(s)?|hand[[:space:]_-]*vuurwapen(s)?|vuurwapenonderdelen|pistool|pistolen|revolver(s)?|geweer|geweren|shotgun(s)?|rifle(s)?|handgun(s)?|vuurwapenmunitie|patroonmunitie|munitie|ammunition|kogels|boksbeugel(s)?|valmes|valmessen|pepperspray|pepper[[:space:]_-]+spray|taser(s)?|stun[[:space:]_-]+guns?|airsoft[[:space:]_-]*(geweer|pistool|guns?)|(replica|namaak)[[:space:]_-]+(pistool|pistolen|geweer|geweren|vuurwapens?|guns?)|cannabis|wiet|weed|mar(i|y)juana|marihuana|hasj|hashish|hero[iï]ne|heroin|coca[iï]ne|cocaine|crack[[:space:]_-]+cocaine|xtc|mdma|methamfetamine|methamphetamine|lsd|thc([[:space:]_-]+(olie|oil|gummies|edibles?))?|space[[:space:]_-]*cake|magic[[:space:]_-]+mushrooms|paddo(''s|s)?|drugs|handgrana(at|ten)|explosieven)([^[:alnum:]]|$)'
$$;
-- statement
CREATE OR REPLACE FUNCTION public.safe_market_query(q text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT NOT public.market_prohibited_adult_text(q) AND NOT public.market_prohibited_trade_text(q)
   AND normalize(q,NFKC) !~* '(@|https?://|www[.]|wa[.]me|t[.]me/|[[:alnum:]-]+[.](com|sr|net|org|nl|io|app)([^[:alpha:]]|$)|[0-9]([ ().+-]*[0-9]){6}|[[:alpha:]]+[[:space:]]+(at|apenstaartje)[[:space:]]+[[:alpha:]]+)'
$$;
-- statement
CREATE OR REPLACE FUNCTION public.enforce_adult_listing_policy() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE content text := concat_ws(' ', NEW.title, NEW.description, NEW.seller_note);
BEGIN
  IF NEW.status = 'active' THEN
    IF public.market_prohibited_adult_text(content) THEN
      RAISE EXCEPTION USING ERRCODE = 'PBA07', MESSAGE = 'Prohibited adult marketplace content';
    END IF;
    IF public.market_prohibited_trade_text(content) THEN
      RAISE EXCEPTION USING ERRCODE = 'PBA08', MESSAGE = 'Prohibited marketplace goods';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
-- statement
ALTER TABLE public.market_admin_work DROP CONSTRAINT IF EXISTS market_admin_work_kind_check,
  DROP CONSTRAINT IF EXISTS market_admin_work_kind_check1;
-- statement
ALTER TABLE public.market_admin_work ADD CONSTRAINT market_admin_work_task_kind_check
  CHECK (kind IN ('website','issue','customer','email','role','moderation','module','ticket_reply','ticket_close'));
