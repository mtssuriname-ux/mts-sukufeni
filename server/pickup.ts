import type { NeonQueryFunction } from '@neondatabase/serverless';
import { isCurrency } from '../src/currency.js';
import { isPosPayment } from '../src/pos.js';
import { requireAdult } from './market-rules.js';
import { currentUser } from './auth.js';

type Sql = NeonQueryFunction<false, false>;
const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const fail = (message: string, status: number) => reply({ message }, status);
const errors: Record<string,string> = {
  invalid: 'Controleer het aantal en de gekozen actie.',
  price: 'De prijs is intussen gewijzigd. Controleer de actuele prijs.',
  stock: 'Er is minder voorraad beschikbaar. Pas het aantal aan.',
  unavailable: 'Deze bestelling is niet meer beschikbaar.',
  conflict: 'Er is al een open bestelling of de status is intussen gewijzigd. Vernieuw het overzicht.',
};

export async function pickupOrders(request: Request, url: URL, sql: Sql) {
  const section = url.searchParams.get('section');
  if (request.method === 'GET' && section === 'offer') {
    const listing = url.searchParams.get('listing');
    if (!isId(listing)) return fail('Advertentie niet gevonden.',404);
    const [offer] = await sql`SELECT i.stock-i.reserved AS available, i.price_cents,i.currency,l.district
      FROM public.market_pos_items i
      JOIN public.listings l ON l.id=i.source_listing_id AND l.owner_id=i.owner_id::text
      JOIN public.market_seller_module_requests m ON m.user_id=i.owner_id AND m.module='inventory' AND m.decision='approved'
      JOIN public.market_business_profiles b ON b.user_id=i.owner_id
      JOIN neon_auth."user" u ON u.id=i.owner_id
      WHERE l.id=${listing}::uuid AND i.online_ordering AND i.active AND l.status='active' AND NOT l.is_example
        AND NOT coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires">now()), false)`;
    return reply({ offer: offer ?? null });
  }

  const user = await currentUser(request);
  if (!user) return fail('Log in om je bestellingen te bekijken of te plaatsen.',401);
  if (request.method === 'GET') {
    const seller = section === 'seller';
    const page = Math.max(0,Math.min(100000,Number.parseInt(url.searchParams.get('page') ?? '',10) || 0));
    const focus = url.searchParams.get('order');
    if (focus !== null && !isId(focus)) return fail('Bestelling niet gevonden.',404);
    const rows = await sql`SELECT o.id,o.listing_id,o.item_name,o.quantity,o.price_cents,o.currency,o.status,o.created_at,
        names.username AS contact_name, EXISTS (
          SELECT FROM public.market_pickup_notices n WHERE n.recipient=${user.id}::uuid AND n.order_id=o.id AND n.read_at IS NULL
        ) AS unread
      FROM public.market_pickup_orders o
      LEFT JOIN public.market_public_names names ON names.owner_id=(CASE WHEN ${seller} THEN o.buyer ELSE o.seller END)::text
      WHERE (CASE WHEN ${seller} THEN o.seller ELSE o.buyer END)=${user.id}::uuid
        AND (${focus}::uuid IS NULL OR o.id=${focus}::uuid)
      ORDER BY (o.status='reserved') DESC,o.created_at DESC,o.id LIMIT 21 OFFSET ${page*20}`;
    return reply({ orders: rows.slice(0,20), more: rows.length > 20 });
  }
  if (request.method !== 'POST') return fail('Ongeldige aanvraag.',405);
  const input = await request.json().catch(() => null);
  if (!isId(input?.id)) return fail('Controleer de bestelgegevens.',400);
  if (input.action === 'read') {
    await sql`UPDATE public.market_pickup_notices SET read_at=now()
      WHERE recipient=${user.id}::uuid AND order_id=${input.id}::uuid AND read_at IS NULL`;
    return reply({ ok: true });
  }
  if (input.action === 'reserve' || input.action === 'collected') {
    const gate = await requireAdult(sql, user.id);
    if (gate) return gate;
  }
  if (input.action === 'reserve') {
    if (!isId(input.listing) || !Number.isInteger(input.quantity) || input.quantity<1 || input.quantity>100 ||
      !Number.isInteger(input.price_cents) || input.price_cents<1 || input.price_cents>99999999 || !isCurrency(input.currency))
      return fail('Controleer het aantal en de prijs.',400);
    const [result] = await sql`SELECT public.market_reserve_pickup(${user.id}::uuid,${input.id}::uuid,${input.listing}::uuid,
      ${input.quantity}::integer,${input.price_cents}::integer,${input.currency}) AS status`;
    return result.status === 'ok' ? reply({ ok: true }) : fail(errors[result.status] ?? errors.unavailable,409);
  }
  if (input.action !== 'cancelled' && input.action !== 'collected') return fail('Controleer de gekozen actie.',400);
  if (input.action === 'collected' && !isPosPayment(input.payment)) return fail('Kies een betaalwijze.',400);
  const [result] = await sql`SELECT public.market_finish_pickup(${user.id}::uuid,${input.id}::uuid,
    ${input.action},${input.action === 'collected' ? input.payment : null}) AS status`;
  return result.status === 'ok' ? reply({ ok: true }) : fail(errors[result.status] ?? errors.unavailable,409);
}
