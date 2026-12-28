CREATE TABLE public.market_adult_attestations (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  accepted_at timestamptz NOT NULL DEFAULT now()
);
-- statement
ALTER TABLE public.market_adult_attestations ENABLE ROW LEVEL SECURITY;
-- statement
CREATE FUNCTION public.market_prohibited_adult_text(content text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT normalize(content, NFKC) ~* '(^|[^[:alnum:]])(s(e|3)[[:space:]_.-]*x[[:space:]_.-]*toys?|s(e|3)ks[[:space:]_.-]*speel(tjes?|goed)|erotisch(e)?[[:space:]_.-]+speelgoed|dildo(''s|s)?|(wand|seks|sex|intiem(e)?)[[:space:]_.-]+vibrator(en|s)?|butt[[:space:]_.-]*plugs?|masturbator(en|s)?|(s(e|3)x|seks)[[:space:]_.-]*(pop(pen)?|dolls?)|pornografie|pornography|pornografisch(e)?([[:space:]_.-]+(films?|video''?s?|materiaal|beelden))?|porn[[:space:]_.-]+(videos?|movies?|dvds?))([^[:alnum:]]|$)'
$$;
-- statement
CREATE OR REPLACE FUNCTION public.safe_market_query(q text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT NOT public.market_prohibited_adult_text(q)
    AND normalize(q,NFKC) !~* '(@|https?://|www[.]|wa[.]me|t[.]me/|[[:alnum:]-]+[.](com|sr|net|org|nl|io|app)([^[:alpha:]]|$)|[0-9]([ ().+-]*[0-9]){6}|[[:alpha:]]+[[:space:]]+(at|apenstaartje)[[:space:]]+[[:alpha:]]+)'
$$;
-- statement
CREATE FUNCTION public.enforce_adult_listing_policy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'active' AND public.market_prohibited_adult_text(concat_ws(' ', NEW.title, NEW.description, NEW.seller_note)) THEN
    RAISE EXCEPTION USING ERRCODE = 'PBA07', MESSAGE = 'Prohibited adult marketplace content';
  END IF;
  RETURN NEW;
END
$$;
-- statement
CREATE TRIGGER market_adult_listing_policy
BEFORE INSERT OR UPDATE OF title, description, seller_note, status ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.enforce_adult_listing_policy();
-- statement
CREATE OR REPLACE FUNCTION public.review_listing_text() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  content text := lower(concat_ws(' ', NEW.title, NEW.description, NEW.seller_note));
  flag text;
BEGIN
  IF NEW.is_example OR NEW.status='removed' THEN RETURN NEW; END IF;
  flag := CASE
    WHEN normalize(content, NFKC) ~ '(intie(m|me)[[:space:]_.-]+massage(apparaat|toestel)|adult[[:space:]_.-]+novelt(y|ies)|18[+][[:space:]_.-]+speelgoed|(^|[^[:alnum:]])vibrator(en|s)?([^[:alnum:]]|$))' THEN 'Mogelijk verboden 18+-artikel'
    WHEN content ~ '(bit[.]ly/|tinyurl[.]com/|t[.]me/|wa[.]me/)' THEN 'Externe doorverwijzing'
    WHEN content ~ '(stuur|geef|deel|send|share).{0,35}(pincode|otp|verificatiecode|wachtwoord|password)' THEN 'Mogelijk verzoek om een geheime code'
    WHEN content ~ '(betaal eerst|eerst overmaken|pay upfront|guaranteed profit|gegarandeerde winst)' THEN 'Mogelijk misleidend betaalverzoek'
    WHEN NEW.title ~ '(.)\1{8,}' THEN 'Herhaalde tekens in titel'
  END;
  IF flag IS NOT NULL THEN
    INSERT INTO public.listing_reports(listing_id,reporter_id,reason,details)
    VALUES (NEW.id,'00000000-0000-0000-0000-000000000000','anders','Automatische controle · ' || flag)
    ON CONFLICT(listing_id,reporter_id) DO UPDATE SET details=excluded.details,created_at=now(),
     decision=null,reviewed_by=null,reviewed_at=null;
  END IF;
  RETURN NEW;
END
$$;
-- statement
CREATE OR REPLACE FUNCTION public.matches_search_request(r public.search_requests, l public.listings)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT r.closed_as IS NULL AND r.expires_at > now() AND l.status = 'active' AND NOT l.is_example
    AND public.safe_market_query(r.query)
    AND r.owner_id <> l.owner_id
    AND (r.category = '' OR r.category = l.category)
    AND (r.district = '' OR r.district = l.district)
    AND public.market_search_matches(concat_ws(' ', l.title, l.category, l.subcategory, l.description), r.query)
$$;
