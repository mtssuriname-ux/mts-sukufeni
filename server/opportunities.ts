import type { NeonQueryFunction } from '@neondatabase/serverless';
import { categories } from '../src/catalog.js';
import { currentUser } from './auth.js';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function opportunities(request: Request, url: URL, sql: NeonQueryFunction<false, false>) {
  const user = await currentUser(request);
  const active = sql`public.safe_market_query(r.query) AND r.closed_as IS NULL AND r.expires_at > now() AND r.owner_id IS DISTINCT FROM ${user?.id ?? null}::text
    AND NOT public.market_chat_blocked(r.owner_id, ${user?.id ?? null}::text)`;

  if (request.method === 'GET') {
    if (url.searchParams.get('view') === 'count') {
      const [row] = await sql`SELECT count(*)::int AS total FROM public.search_requests r WHERE ${active}
        AND NOT EXISTS (SELECT FROM public.opportunity_skips s WHERE s.request_id=r.id AND s.seller_id=${user?.id ?? null})`;
      return json({ total: row.total });
    }
    const category = url.searchParams.get('category') ?? '';
    const skipped = url.searchParams.get('view') === 'skipped';
    if (category && !Object.hasOwn(categories, category)) return json({ message: 'Kies een geldige categorie.' }, 400);
    const [entries, count] = await Promise.all([
      sql`
        SELECT r.id, r.query, r.category, r.district,
          CASE WHEN r.show_first_name AND ${!!user} THEN n.username END AS "firstName"
        FROM public.search_requests r
        LEFT JOIN public.market_public_names n ON r.show_first_name AND n.owner_id=r.owner_id
        WHERE ${active} AND (${category} = '' OR r.category = ${category})
          AND EXISTS (SELECT 1 FROM public.opportunity_skips s WHERE s.request_id = r.id AND s.seller_id = ${user?.id ?? null}) = ${skipped}
        ORDER BY r.created_at DESC, r.id DESC LIMIT 50
      `,
      sql`
        SELECT count(*)::int AS total FROM public.opportunity_skips s
        JOIN public.search_requests r ON r.id = s.request_id
        WHERE s.seller_id = ${user?.id ?? null} AND ${active}
      `,
    ]);
    return json({ entries, skippedCount: count[0].total });
  }

  if (request.method !== 'POST') return json({ message: 'Ongeldige aanvraag.' }, 405);
  if (!user) return json({ message: 'Log in om verkoopkansen te beheren.' }, 401);
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== 'string' || !uuid.test(body.id) || typeof body.skipped !== 'boolean') {
    return json({ message: 'Ongeldige aanvraag.' }, 400);
  }
  if (!body.skipped) {
    await sql`DELETE FROM public.opportunity_skips WHERE seller_id = ${user.id} AND request_id = ${body.id}`;
    return json({ skipped: false });
  }
  const [target] = await sql`
    WITH target AS (SELECT r.id FROM public.search_requests r WHERE r.id = ${body.id} AND ${active}),
    inserted AS (
      INSERT INTO public.opportunity_skips (seller_id, request_id)
      SELECT ${user.id}, id FROM target ON CONFLICT DO NOTHING
    )
    SELECT id FROM target
  `;
  return target ? json({ skipped: true }) : json({ message: 'Deze zoekvraag is gesloten.' }, 404);
}
