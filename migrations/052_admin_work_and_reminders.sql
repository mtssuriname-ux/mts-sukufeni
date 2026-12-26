CREATE TABLE public.market_support_admins (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  granted_by uuid NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.market_support_admins ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.market_management_role(account uuid) RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT CASE
    WHEN lower(u.email) = 'mtssuriname@gmail.com' AND a.user_id IS NOT NULL THEN 'owner'
    WHEN s.user_id IS NOT NULL THEN 'support'
  END
  FROM neon_auth."user" u
  LEFT JOIN public.market_admins a ON a.user_id = u.id
  LEFT JOIN public.market_support_admins s ON s.user_id = u.id
  WHERE u.id = account AND u."emailVerified" AND NOT coalesce(u.banned, false)
$$;
REVOKE ALL ON FUNCTION public.market_management_role(uuid) FROM PUBLIC;

CREATE TABLE public.market_admin_work (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor uuid NOT NULL,
  actor_name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('website','issue','customer','email','role')),
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 500),
  minutes integer CHECK (minutes BETWEEN 1 AND 720),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.market_admin_work ENABLE ROW LEVEL SECURITY;
CREATE INDEX market_admin_work_date_idx ON public.market_admin_work (created_at DESC, id DESC);
CREATE INDEX market_admin_work_actor_idx ON public.market_admin_work (actor, created_at DESC, id DESC);

ALTER TABLE public.market_verification_reminders
  ADD COLUMN kind text NOT NULL DEFAULT 'verification'
    CHECK (kind IN ('verification','photo','campaign','combined')),
  ADD COLUMN actor uuid;

ALTER TABLE public.market_seller_module_requests
  DROP CONSTRAINT market_seller_module_requests_reviewer_id_fkey,
  DROP CONSTRAINT market_seller_module_requests_decided_by_fkey,
  ADD FOREIGN KEY (reviewer_id) REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  ADD FOREIGN KEY (decided_by) REFERENCES neon_auth."user"(id) ON DELETE SET NULL;

ALTER TABLE public.market_admin_work DROP CONSTRAINT market_admin_work_kind_check,
  ADD CHECK (kind IN ('website','issue','customer','email','role','moderation','module'));
