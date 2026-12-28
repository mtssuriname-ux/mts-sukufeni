import type { NeonQueryFunction } from '@neondatabase/serverless';

type Sql = NeonQueryFunction<false, false>;
export type ManagementRole = 'owner' | 'support';

export async function managementRole(sql: Sql, id: string): Promise<ManagementRole | null> {
  const [row] = await sql`SELECT public.market_management_role(${id}::uuid) AS role`;
  return row?.role ?? null;
}

export async function setSupportRole(sql: Sql, actor: string, target: string, grant: boolean) {
  const [row] = await sql`
    WITH eligible AS MATERIALIZED (
      SELECT u.id, u.name FROM neon_auth."user" u
      WHERE u.id = ${target}::uuid AND u.id <> ${actor}::uuid
        AND NOT EXISTS (SELECT FROM public.market_admins a WHERE a.user_id = u.id)
        AND (NOT ${grant} OR (u."emailVerified" AND NOT coalesce(u.banned, false)))
        AND public.market_management_role(${actor}::uuid) = 'owner'
      FOR UPDATE OF u
    ), granted AS (
      INSERT INTO public.market_support_admins (user_id, granted_by)
      SELECT id, ${actor}::uuid FROM eligible WHERE ${grant}
      ON CONFLICT DO NOTHING RETURNING user_id
    ), withdrawn AS (
      DELETE FROM public.market_support_admins s USING eligible e
      WHERE s.user_id = e.id AND NOT ${grant} RETURNING s.user_id
    ), changed AS (
      SELECT user_id FROM granted UNION ALL SELECT user_id FROM withdrawn
    ), logged AS (
      INSERT INTO public.market_admin_work (actor, actor_name, kind, summary)
      SELECT a.id, a.name, 'role',
        left(CASE WHEN ${grant} THEN 'Beheerder toegevoegd: ' ELSE 'Beheerdersrol ingetrokken: ' END || e.name, 500)
      FROM changed c JOIN eligible e ON e.id=c.user_id
      JOIN neon_auth."user" a ON a.id = ${actor}::uuid
    )
    SELECT EXISTS (SELECT FROM eligible) AS allowed`;
  return row?.allowed === true;
}

export async function addAdminWork(sql: Sql, actor: string, kind: string, summary: string, id: string, minutes?: number) {
  const [row] = await sql`
    INSERT INTO public.market_admin_work (id, actor, actor_name, kind, summary, minutes)
    SELECT ${id}::uuid, u.id, u.name, ${kind}, ${summary}, ${minutes ?? null}
    FROM neon_auth."user" u WHERE u.id = ${actor}::uuid AND public.market_management_role(u.id) IS NOT NULL
    ON CONFLICT (id) DO NOTHING RETURNING id`;
  return !!row || !!(await sql`SELECT 1 FROM public.market_admin_work WHERE id=${id}::uuid
    AND actor=${actor}::uuid AND kind=${kind} AND summary=${summary} AND minutes IS NOT DISTINCT FROM ${minutes ?? null}::integer`).length;
}

export async function adminWork(sql: Sql, actor: string, onlyOwn: boolean, days: number, page: number) {
  const rows = await sql`
    WITH bounds AS (
      SELECT (date_trunc('day', now() AT TIME ZONE 'America/Paramaribo') - make_interval(days => ${days}::integer - 1))
        AT TIME ZONE 'America/Paramaribo' AS since
    ), entries AS (
      SELECT id::text, actor, actor_name, kind, summary, created_at
      FROM public.market_admin_work, bounds
      WHERE created_at >= since AND (NOT ${onlyOwn} OR actor = ${actor}::uuid)
    ), totals AS (
      SELECT actor, coalesce(max(u.name), (array_agg(actor_name ORDER BY created_at DESC))[1]) AS name,
        count(*)::int AS actions
      FROM entries e LEFT JOIN neon_auth."user" u ON u.id=e.actor GROUP BY actor
    ), counts AS (
      SELECT actor,jsonb_object_agg(kind, amount) AS breakdown
      FROM (SELECT actor,kind,count(*)::int AS amount FROM entries GROUP BY actor,kind) grouped GROUP BY actor
    ), people AS (
      SELECT totals.*, counts.breakdown FROM totals JOIN counts USING (actor)
    ), page AS (
      SELECT * FROM entries ORDER BY created_at DESC, id DESC LIMIT 26 OFFSET ${page * 25}
    )
    SELECT coalesce((SELECT json_agg(page ORDER BY created_at DESC, id DESC) FROM page), '[]') AS items,
           coalesce((SELECT json_agg(people ORDER BY name, actor) FROM people), '[]') AS totals`;
  return { items: rows[0].items.slice(0, 25), more: rows[0].items.length > 25, totals: rows[0].totals };
}
