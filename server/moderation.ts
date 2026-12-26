import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export async function moderation(request: Request, url: URL, sql: NeonQueryFunction<false, false>) {
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in om verder te gaan.' }, 401);
  const [role] = await sql`SELECT 1 FROM public.market_moderators WHERE user_id = ${user.id}
    UNION ALL SELECT 1 WHERE public.market_management_role(${user.id}::uuid) IS NOT NULL`;
  if (request.method === 'GET' && url.searchParams.get('access') === '1') return json({ allowed: !!role });
  if (!role) return json({ message: 'Je hebt geen toegang tot moderatie.' }, 403);

  if (request.method === 'GET') {
    const reviewed = url.searchParams.get('reviewed') === '1';
    return json(await sql`
      SELECT r.listing_id, r.reporter_id, r.reason, r.details, r.created_at, r.decision,
        r.reviewed_at, r.reviewed_by, l.title, l.description, l.seller_note, l.status
      FROM public.listing_reports r JOIN public.listings l ON l.id = r.listing_id
      WHERE (r.decision IS NOT NULL) = ${reviewed}
      ORDER BY CASE WHEN ${reviewed} THEN -extract(epoch FROM r.reviewed_at) ELSE extract(epoch FROM r.created_at) END,
        r.listing_id, r.reporter_id
      LIMIT 50
    `);
  }

  if (request.method !== 'POST') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const input = await request.json().catch(() => null);
  if (typeof input?.listingId !== 'string' || !uuid.test(input.listingId) ||
    typeof input.reporterId !== 'string' || !uuid.test(input.reporterId) ||
    !['dismissed', 'hidden'].includes(input.decision)) {
    return json({ message: 'Ongeldige moderatieactie.' }, 400);
  }

  const [review] = await sql`
    WITH reviewed AS (
      UPDATE public.listing_reports SET decision = ${input.decision}, reviewed_by = ${user.id}, reviewed_at = now()
      WHERE listing_id = ${input.listingId} AND reporter_id = ${input.reporterId} AND decision IS NULL
      RETURNING listing_id, decision
    ), hidden AS (
      UPDATE public.listings l SET status = 'removed' FROM reviewed r
      WHERE l.id = r.listing_id AND r.decision = 'hidden' AND l.status <> 'removed'
    ), logged AS (
      INSERT INTO public.market_admin_work (actor, actor_name, kind, summary)
      SELECT a.id, a.name, 'moderation', left(concat(
        CASE WHEN r.decision = 'hidden' THEN 'Advertentie verborgen: ' ELSE 'Melding afgehandeld: ' END,
        l.title), 500)
      FROM reviewed r JOIN public.listings l ON l.id = r.listing_id
      JOIN neon_auth."user" a ON a.id = ${user.id}::uuid
    )
    SELECT listing_id FROM reviewed
  `;
  return review ? json({ ok: true }) : json({ message: 'Deze melding is al afgehandeld of bestaat niet.' }, 409);
}
