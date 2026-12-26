import type { NeonQueryFunction } from '@neondatabase/serverless';
import { isSellerModule, moduleEventLabels, sellerModules, type ModuleEvent, type ModuleRequests, type SellerModule } from '../src/sellerModules.js';
import { notifyModuleEvent } from './push.js';
import { isRegistrationAdmin } from './admin-registrations.js';
import { currentUser } from './auth.js';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Sql = NeonQueryFunction<false, false>;
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function sellerModuleRequests(request: Request, sql: Sql) {
  if (request.method !== 'GET' && request.method !== 'POST') return reply({}, 405);
  const user = await currentUser(request);
  if (!user) return reply({ message: 'Log eerst in.' }, 401);

  const [business] = await sql`SELECT 1 FROM public.market_business_profiles b
    JOIN neon_auth."user" u ON u.id=b.user_id
    WHERE b.user_id=${user.id}::uuid
      AND NOT coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires">now()), false)`;
  if (!business) return reply({ message: 'Je hebt een bedrijfsprofiel nodig om modules aan te vragen.' }, 403);

  if (request.method === 'POST') {
    const input = await request.json().catch(() => null);
    if (!isSellerModule(input?.module)) return reply({ message: 'Kies een geldige module.' }, 400);
    const [event] = await sql`
      WITH submitted AS (
        INSERT INTO public.market_seller_module_requests (user_id, module)
        SELECT user_id, ${input.module} FROM public.market_business_profiles
        WHERE user_id=${user.id}::uuid ON CONFLICT (user_id, module) DO NOTHING
        RETURNING user_id, module
      )
      INSERT INTO public.market_seller_module_events (user_id, module, kind)
      SELECT user_id, module, 'requested' FROM submitted RETURNING id`;
    if (event) notifyModuleEvent(sql, event.id, user.id, input.module, 'requested');
  }

  const rows = await sql`SELECT module, reviewed_at, decision FROM public.market_seller_module_requests WHERE user_id=${user.id}::uuid`;
  const result: ModuleRequests = {};
  for (const row of rows) {
    if (isSellerModule(row.module)) {
      result[row.module] = row.decision ?? (row.reviewed_at ? 'reviewed' : 'pending');
    }
  }
  return reply(result);
}

export function pendingSellerModules(sql: Sql) {
  return sql`SELECT r.user_id AS id, r.module, b.business_name AS name, n.username, r.reviewed_at IS NOT NULL AS reviewed
    FROM public.market_seller_module_requests r
    JOIN public.market_business_profiles b ON b.user_id=r.user_id
    LEFT JOIN public.market_public_names n ON n.owner_id=r.user_id::text
    WHERE r.decision IS NULL ORDER BY r.requested_at, r.user_id, r.module LIMIT 100`;
}

export async function handleModuleRequest(sql: Sql, admin: string, seller: string, module: SellerModule,
  kind: Exclude<ModuleEvent, 'requested'>) {
  const decision = kind === 'viewed' ? null : kind;
  const [event] = await sql`
    WITH updated AS (
      UPDATE public.market_seller_module_requests r
      SET reviewed_at=coalesce(r.reviewed_at,now()), reviewer_id=coalesce(r.reviewer_id,${admin}::uuid),
        decision=${decision}, decided_at=CASE WHEN ${decision}::text IS NOT NULL THEN now() END,
        decided_by=CASE WHEN ${decision}::text IS NOT NULL THEN ${admin}::uuid END
      WHERE r.user_id=${seller}::uuid AND r.module=${module} AND r.decision IS NULL
        AND public.market_management_role(${admin}::uuid) IS NOT NULL
        AND (${kind} <> 'viewed' OR r.reviewed_at IS NULL)
        AND EXISTS (SELECT 1 FROM public.market_business_profiles b WHERE b.user_id=r.user_id)
      RETURNING r.user_id, r.module
    ), logged AS (
      INSERT INTO public.market_admin_work (actor, actor_name, kind, summary)
      SELECT a.id, a.name, 'module', left(concat(
        CASE ${kind}::text WHEN 'approved' THEN 'Module goedgekeurd: '
          WHEN 'declined' THEN 'Module afgewezen: ' ELSE 'Moduleaanvraag bekeken: ' END,
        e.module, ' · ', b.business_name), 500)
      FROM updated e JOIN public.market_business_profiles b ON b.user_id=e.user_id
      JOIN neon_auth."user" a ON a.id=${admin}::uuid
    )
    INSERT INTO public.market_seller_module_events (user_id, module, kind)
    SELECT user_id, module, ${kind} FROM updated RETURNING id`;
  if (event) notifyModuleEvent(sql, event.id, seller, module, kind);
}

function visibleModuleEvents(sql: Sql, user: string, admin: boolean) {
  return sql`(${admin} AND e.kind='requested') OR (e.user_id=${user}::uuid AND e.kind<>'requested')`;
}

export async function moduleNotifications(request: Request, sql: Sql) {
  const user = await currentUser(request);
  if (!user) return reply({ message: 'Log eerst in.' }, 401);
  const admin = !!(await isRegistrationAdmin(sql, user.id));
  const visible = visibleModuleEvents(sql, user.id, admin);
  if (request.method === 'POST') {
    const body = await request.json().catch(() => null);
    const ids: unknown = body?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 30 || !ids.every(id => typeof id === 'string' && uuid.test(id))) {
      return reply({ message: 'Ongeldige modulemeldingen.' }, 400);
    }
    await sql`INSERT INTO public.market_seller_module_event_reads (user_id, event_id)
      SELECT ${user.id}::uuid, e.id FROM public.market_seller_module_events e
      WHERE e.id=ANY(${ids}::uuid[]) AND (${visible}) ON CONFLICT DO NOTHING`;
    return reply({ ok: true });
  }
  if (request.method !== 'GET') return reply({}, 405);
  const page = Math.min(1000, Math.max(0, Number.parseInt(new URL(request.url).searchParams.get('page') ?? '', 10) || 0));
  const rows = await sql`
    SELECT e.id, e.module, e.kind, e.created_at, r.event_id IS NULL AS unread,
      CASE WHEN e.kind='requested' THEN coalesce(b.business_name,n.username) END AS name
    FROM public.market_seller_module_events e
    LEFT JOIN public.market_business_profiles b ON b.user_id=e.user_id
    LEFT JOIN public.market_public_names n ON n.owner_id=e.user_id::text
    LEFT JOIN public.market_seller_module_event_reads r ON r.event_id=e.id AND r.user_id=${user.id}::uuid
    WHERE (${visible}) ORDER BY e.created_at DESC, e.id DESC LIMIT 26 OFFSET ${page * 25}`;
  return reply({ items: rows.slice(0,25), more: rows.length > 25 });
}

export async function latestModuleNotification(sql: Sql, user: string, admin: boolean) {
  const [row] = await sql`
    SELECT e.id, e.module, e.kind, e.created_at, count(*) OVER()::int AS total,
      CASE WHEN e.kind='requested' THEN b.business_name END AS name
    FROM public.market_seller_module_events e LEFT JOIN public.market_business_profiles b ON b.user_id=e.user_id
    WHERE (${visibleModuleEvents(sql, user, admin)})
      AND NOT EXISTS (SELECT 1 FROM public.market_seller_module_event_reads r WHERE r.event_id=e.id AND r.user_id=${user}::uuid)
    ORDER BY e.created_at DESC, e.id DESC LIMIT 1`;
  if (!row || !isSellerModule(row.module)) return null;
  const detail = sellerModules[row.module].label + (row.name ? ' · ' + row.name : '');
  return { id: row.id, created_at: row.created_at, total: row.total, tab: 'module-notices', kind: row.kind,
    text: moduleEventLabels[row.kind as ModuleEvent] + ' · ' + detail };
}
