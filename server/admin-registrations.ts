import type { NeonQueryFunction } from '@neondatabase/serverless';

type Sql = NeonQueryFunction<false, false>;

export async function isRegistrationAdmin(sql: Sql, id: string) {
  const [role] = await sql`SELECT 1 FROM public.market_admins a JOIN neon_auth."user" u ON u.id = a.user_id
    WHERE a.user_id = ${id}::uuid AND u."emailVerified" AND NOT coalesce(u.banned,false)`;
  return !!role;
}

export async function recordRegistration(sql: Sql, id: string) {
  const [event] = await sql`
    INSERT INTO public.market_admin_registrations (user_id, total_users)
    SELECT u.id, (SELECT count(*)::int FROM neon_auth."user")
    FROM neon_auth."user" u WHERE u.id = ${id}::uuid
    ON CONFLICT (user_id) DO NOTHING
    RETURNING user_id, total_users`;
  return event;
}

export function recoverRegistrations(sql: Sql) {
  return sql`
    INSERT INTO public.market_admin_registrations (user_id, total_users)
    SELECT u.id, (SELECT count(*)::int FROM neon_auth."user")
    FROM neon_auth."user" u CROSS JOIN public.market_registration_tracking settings
    WHERE u."createdAt" >= settings.started_at
      AND NOT EXISTS (SELECT FROM public.market_admin_registrations e WHERE e.user_id = u.id)
    ON CONFLICT (user_id) DO NOTHING
    RETURNING user_id, total_users`;
}

export async function registrationPage(sql: Sql, admin: string, page: number) {
  const rows = await sql`
    SELECT e.user_id AS id, u.name, p.username, e.total_users, e.created_at, u."emailVerified" AS verified,
      public.market_has_regular_push(u.id::text) AS "hasPushDevice",
      (appearance.avatar_path IS NOT NULL) AS "hasPhoto", coalesce(profile.confirmed_name=u.name,false) AS "nameConfirmed",
      coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires" > now()), false) AS blocked, r.admin_id IS NULL AS unread, status.reminder
    FROM public.market_admin_registrations e
    JOIN neon_auth."user" u ON u.id = e.user_id
    LEFT JOIN public.market_public_names p ON p.owner_id = e.user_id::text
    LEFT JOIN public.market_profile_appearance appearance ON appearance.user_id=u.id
    LEFT JOIN public.market_profiles profile ON profile.owner_id=u.id::text
    LEFT JOIN public.market_admin_registration_reads r ON r.registration_id = e.user_id AND r.admin_id = ${admin}::uuid
    LEFT JOIN public.market_verification_reminder_status status ON status.user_id = e.user_id
    ORDER BY e.created_at DESC, e.user_id DESC LIMIT 21 OFFSET ${page * 20}`;
  return { items: rows.slice(0, 20), more: rows.length > 20 };
}

export async function latestRegistration(sql: Sql, admin: string) {
  const [row] = await sql`
    SELECT e.user_id AS id, e.created_at, e.total_users, u.name, count(*) OVER ()::int AS total
    FROM public.market_admin_registrations e JOIN neon_auth."user" u ON u.id = e.user_id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.market_admin_registration_reads r WHERE r.admin_id = ${admin}::uuid AND r.registration_id = e.user_id
    )
    ORDER BY e.created_at DESC, e.user_id DESC LIMIT 1`;
  if (!row) return null;
  const total = new Intl.NumberFormat('nl-SR').format(row.total_users);
  return { id: row.id, created_at: row.created_at, total: row.total, tab: 'registrations', kind: 'registration',
    text: `${row.name} heeft zich geregistreerd. Totaal: ${total} accounts.` };
}

export function markRegistrationsRead(sql: Sql, admin: string, ids: string[]) {
  return sql`INSERT INTO public.market_admin_registration_reads (admin_id, registration_id)
    SELECT ${admin}::uuid, user_id FROM public.market_admin_registrations WHERE user_id = ANY(${ids}::uuid[])
    ON CONFLICT DO NOTHING`;
}
