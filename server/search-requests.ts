import type { NeonQueryFunction } from '@neondatabase/serverless';
import { categories, districts } from '../src/catalog.js';
import { requireAdult } from './market-rules.js';
import { prohibitedAdultOfferMessage, prohibitedTradeMessage } from '../src/marketRules.js';
import { isCurrency } from '../src/currency.js';
import { currentUser } from './auth.js';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function searchRequests(request: Request, sql: NeonQueryFunction<false, false>) {
  if (request.method !== 'GET' && request.method !== 'POST') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in om je zoekvragen te beheren.' }, 401);
  const columns = sql`id, query, district, category, expires_at, show_first_name, budget_amount::text AS budget_amount, budget_currency,
    COALESCE(closed_as, CASE WHEN expires_at <= now() THEN 'expired' ELSE 'active' END) AS status`;

  if (request.method === 'GET') {
    return json(await sql`
      SELECT ${columns} FROM public.search_requests WHERE owner_id = ${user.id} AND merged_into IS NULL
      ORDER BY (closed_as IS NULL) DESC, created_at DESC, id DESC
    `);
  }

  const body = await request.json().catch(() => null);
  const { id, operation } = body ?? {};
  if (operation === 'create' || operation === 'edit' || operation === 'reopen' || operation === 'extend' || (operation === 'visibility' && body.showFirstName === true)) {
    const gate = await requireAdult(sql, user.id);
    if (gate) return gate;
  }
  if (operation === 'create' || operation === 'edit') {
    if (operation === 'edit' && (typeof id !== 'string' || !uuid.test(id))) {
      return json({ message: 'Ongeldige zoekvraag.' }, 400);
    }
    const query = typeof body.query === 'string' ? body.query.trim().replace(/\s+/g, ' ') : '';
    const { district, category } = body;
    if (!query || query.length > 100 ||
      typeof district !== 'string' || (district !== '' && !districts.includes(district)) ||
      typeof category !== 'string' || (category !== '' && !Object.hasOwn(categories, category))) {
      return json({ message: 'Controleer je zoekterm, categorie en district.' }, 400);
    }
    const budgetAmount = typeof body.budgetAmount === 'string' ? body.budgetAmount.trim().replace(',', '.') : body.budgetAmount;
    const hasBudget = budgetAmount != null && budgetAmount !== '';
    if (hasBudget && (typeof budgetAmount !== 'string' || !/^[0-9]{1,9}(?:\.[0-9]{1,2})?$/.test(budgetAmount) ||
      Number(budgetAmount) <= 0 || !isCurrency(body.budgetCurrency))) {
      return json({ message: 'Vul een budget groter dan nul in met maximaal twee decimalen en kies SRD, USD of EUR.' }, 400);
    }

    const [check] = await sql`SELECT public.safe_market_query(${query}) AS safe,
      public.market_prohibited_adult_text(${query}) AS prohibited, public.market_prohibited_trade_text(${query}) AS goods`;
    if (check.prohibited) return json({ message: prohibitedAdultOfferMessage }, 422);
    if (check.goods) return json({ message: prohibitedTradeMessage }, 422);
    if (!check.safe) return json({ message: "Laat contactgegevens, links en lange nummers weg. Je zoekvraag is openbaar." }, 400);
    const budget = hasBudget ? budgetAmount : null;
    const currency = hasBudget ? body.budgetCurrency : null;
    if (operation === 'edit') {
      const visibility = typeof body.showFirstName === 'boolean' ? body.showFirstName : null;
      try {
        const [changed] = await sql`
          WITH updated AS (
            UPDATE public.search_requests r SET query=${query}, district=${district}, category=${category},
              budget_amount=${budget}, budget_currency=${currency},
              show_first_name=COALESCE(${visibility}::boolean,r.show_first_name)
            WHERE r.id=${id} AND r.owner_id=${user.id} AND r.merged_into IS NULL AND r.closed_as IS NULL
            RETURNING r AS updated_request, r.*
          ), matched AS (
            INSERT INTO public.search_match_notifications (request_id, listing_id)
            SELECT u.id,l.id FROM updated u
            JOIN public.listings l ON public.matches_search_request(u.updated_request,l)
            ON CONFLICT (request_id, listing_id) DO NOTHING
          )
          SELECT ${columns} FROM updated
        `;
        return changed ? json(changed) : json({ message: 'Deze zoekvraag kan niet worden aangepast.' }, 404);
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === '23505') {
          return json({ message: 'Je hebt al een zoekvraag met deze zoekterm.' }, 409);
        }
        throw error;
      }
    }
    const [saved] = await sql`
      INSERT INTO public.search_requests (owner_id, query, district, category, show_first_name, budget_amount, budget_currency)
      VALUES (${user.id}, ${query}, ${district}, ${category}, ${body.showFirstName === true},
        ${budget}, ${currency})
      ON CONFLICT (owner_id, query_key) WHERE closed_as IS NULL
      DO UPDATE SET budget_amount = COALESCE(EXCLUDED.budget_amount, search_requests.budget_amount),
        budget_currency = COALESCE(EXCLUDED.budget_currency, search_requests.budget_currency)
      RETURNING ${columns}
    `;
    return json(saved);
  }

  if (operation === 'visibility' && typeof id === 'string' && uuid.test(id) && typeof body.showFirstName === 'boolean') {
    const [changed] = await sql`
      UPDATE public.search_requests SET show_first_name = ${body.showFirstName}
      WHERE id = ${id} AND owner_id = ${user.id} AND merged_into IS NULL AND closed_as IS NULL
      RETURNING ${columns}`;
    return changed ? json(changed) : json({message:'Deze zoekvraag is niet meer beschikbaar.'},404);
  }
  if (operation === 'reopen' && typeof id === 'string' && uuid.test(id)) {
    try {
      const [reopened] = await sql`
        UPDATE public.search_requests SET closed_as = NULL,
          expires_at = CASE WHEN expires_at <= now() THEN now() + interval '720 hours' ELSE expires_at END
        WHERE owner_id = ${user.id} AND id = ${id} AND merged_into IS NULL AND public.safe_market_query(query)
          AND (closed_as = 'fulfilled' OR (closed_as IS NULL AND expires_at > now()))
        RETURNING ${columns}`;
      return reopened ? json(reopened) : json({ message: 'Deze zoekvraag kan niet worden heropend.' }, 404);
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === '23505') {
        return json({ message: 'Je hebt al een zoekvraag met dezelfde zoekterm. Gebruik die bij Mijn zoekvragen.' }, 409);
      }
      throw error;
    }
  }

  if (typeof id !== 'string' || !uuid.test(id) || !['extend', 'fulfilled', 'cancelled'].includes(operation)) {
    return json({ message: 'Ongeldige zoekvraag of actie.' }, 400);
  }
  // Repeated actions do not close a request differently or add extra time.
  const [updated] = await sql`
    UPDATE public.search_requests SET
      expires_at = CASE WHEN ${operation} = 'extend' AND expires_at <= now()
        THEN now() + interval '720 hours' ELSE expires_at END,
      closed_as = CASE WHEN ${operation} = 'extend' THEN closed_as ELSE ${operation} END
    WHERE owner_id = ${user.id} AND id = ${id} AND merged_into IS NULL AND (closed_as IS NULL OR closed_as = ${operation})
      AND (${operation} <> 'extend' OR public.safe_market_query(query))
    RETURNING ${columns}
  `;
  return updated ? json(updated) : json({ message: 'Deze zoekvraag is niet beschikbaar voor die actie.' }, 404);
}
