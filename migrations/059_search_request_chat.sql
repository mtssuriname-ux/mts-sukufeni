ALTER TABLE public.listing_conversations
  ADD COLUMN request_id uuid REFERENCES public.search_requests(id) DEFERRABLE INITIALLY DEFERRED,
  ALTER COLUMN listing_id DROP NOT NULL,
  ADD CONSTRAINT listing_conversations_one_subject CHECK ((listing_id IS NULL) <> (request_id IS NULL)),
  ADD CONSTRAINT listing_conversations_request_seller_key UNIQUE (request_id, seller_id);
