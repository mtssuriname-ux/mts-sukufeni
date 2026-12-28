import type { NeonQueryFunction } from '@neondatabase/serverless';
import { categories, districts } from '../src/catalog.js';
import { currentUser } from './auth.js';

type Sql = NeonQueryFunction<false, false>;
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export function unansweredOpportunity(sql: Sql, seller: string | null) {
  // The buyer already sees this seller's matching active listing under Passende advertenties.
  return sql`NOT EXISTS (
    SELECT FROM public.search_match_notifications n
    JOIN public.listings l ON l.id=n.listing_id
    WHERE n.request_id=r.id AND l.owner_id=${seller}::text AND public.matches_search_request(r,l)
  )`;
}

export async function opportunities(request: Request, url: URL, sql: Sql) {
  const user = await currentUser(request);
  const seller = user?.id ?? null;
  const active = sql`public.safe_market_query(r.query) AND r.closed_as IS NULL AND r.expires_at > now()
    AND r.owner_id IS DISTINCT FROM ${seller}::text AND NOT public.market_chat_blocked(r.owner_id, ${seller}::text)
    AND ${unansweredOpportunity(sql, seller)}`;
  const skippedBySeller = sql`EXISTS (
    SELECT FROM public.opportunity_skips s WHERE s.request_id=r.id AND s.seller_id=${seller}::text
  )`;

  if (request.method === 'GET') {
    if (url.searchParams.get('view') === 'featured') {
      const [entry] = await sql`
        SELECT r.id,r.query,r.district,r.budget_amount::text AS budget_amount,r.budget_currency
        FROM public.search_requests r
        WHERE ${active} AND NOT ${skippedBySeller}
        ORDER BY (r.budget_amount IS NOT NULL) DESC,r.created_at DESC,r.id DESC LIMIT 1`;
      return json(entry ?? null);
    }
    if (url.searchParams.get('view') === 'count') {
      const [row] = await sql`SELECT count(*)::int AS total FROM public.search_requests r
        WHERE ${active} AND NOT ${skippedBySeller}`;
      return json({ total: row.total });
    }
    const category = url.searchParams.get('category') ?? '';
    const district = url.searchParams.get('district') ?? '';
    const query = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
    const page = Math.min(10000, Math.max(0, Number.parseInt(url.searchParams.get('page') ?? '',10) || 0));
    const requested = url.searchParams.get('request');
    const featured = requested && uuid.test(requested) ? requested : null;
    const skipped = url.searchParams.get('view') === 'skipped';
    if (category && !Object.hasOwn(categories, category)) return json({ message: 'Kies een geldige categorie.' }, 400);
    if (district && !districts.includes(district)) return json({ message: 'Kies een geldig district.' }, 400);

    const [row] = await sql`
      WITH eligible AS (
        SELECT r.id,r.query,r.category,r.district,r.created_at,r.owner_id,r.show_first_name,r.budget_amount,r.budget_currency,${skippedBySeller} AS skipped
        FROM public.search_requests r WHERE ${active}
      ), filtered AS (
        SELECT * FROM eligible WHERE skipped=${skipped}
          AND (${category}='' OR category=${category}) AND (${district}='' OR district=${district})
          AND (${query}='' OR strpos(lower(query),lower(${query}))>0)
      ), entries AS (
        SELECT r.id,r.query,r.category,r.district,r.created_at,r.budget_amount::text AS budget_amount,r.budget_currency,
          CASE WHEN r.show_first_name AND ${!!user} THEN n.username END AS "firstName",
          CASE WHEN a.avatar_path IS NOT NULL THEN a.revision END AS avatar_revision
        FROM filtered r
        LEFT JOIN public.market_public_names n ON ${!!user} AND r.show_first_name AND n.owner_id=r.owner_id
        LEFT JOIN public.market_profile_appearance a ON a.user_id::text=n.owner_id
        ORDER BY (r.id=${featured}::uuid) DESC NULLS LAST,r.created_at DESC,r.id DESC LIMIT 50 OFFSET ${page*50}
      )
      SELECT (SELECT count(*)::int FROM eligible WHERE skipped) AS "skippedCount",
        (SELECT count(*)::int FROM eligible WHERE NOT skipped) AS "availableCount",
        (SELECT count(*)::int FROM filtered) AS total,
        coalesce((SELECT json_agg(entries ORDER BY (id=${featured}::uuid) DESC NULLS LAST,created_at DESC,id DESC) FROM entries),'[]'::json) AS entries`;
    return json(row);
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
  return target ? json({ skipped: true }) : json({ message: 'Deze zoekvraag is niet meer beschikbaar.' }, 404);
}
