import { get, put, del } from '@vercel/blob';
import { waitUntil } from '@vercel/functions';
import { cleanPhotos } from './accounts.js';
import { isMarketPhoto, marketPhotoImage } from './market-image.js';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { isCurrency } from '../src/currency.js';
import { isPosPayment, posMaxLines, posPageSize, surinameDay, type PosPaymentPart } from '../src/pos.js';
import { isPosPeriod, posSalesWindow } from '../src/posPeriods.js';
import { requireAdult } from './market-rules.js';
import { prohibitedAdultOfferMessage, prohibitedTradeMessage } from '../src/marketRules.js';
import { currentUser } from './auth.js';

type Sql = NeonQueryFunction<false, false>;
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const isId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const fail = (message: string, status: number) => reply({ message }, status);

export async function sellerPos(request: Request, url: URL, sql: Sql) {
  const user = await currentUser(request);
  if (!user) return fail('Log eerst in.', 401);
  const seller = user.id;
  const [access] = await sql`SELECT 1 FROM public.market_seller_module_requests r
    JOIN public.market_business_profiles b ON b.user_id=r.user_id
    WHERE r.user_id=${seller}::uuid AND r.module='inventory' AND r.decision='approved'`;
  if (!access) return fail('Je hebt toestemming nodig voor Voorraad & kassa.', 403);

  const page = Math.max(0, Math.min(100000, Number.parseInt(url.searchParams.get('page') ?? '', 10) || 0));
  const limit = posPageSize + 1;
  const offset = page * posPageSize;

  if (request.method === 'GET') {
    const section = url.searchParams.get('section') ?? 'items';
    if (section === 'photo') {
      const id = url.searchParams.get('id');
      if (!isId(id)) return fail('Foto niet gevonden.', 404);
      const [item] = await sql`SELECT photo_path FROM public.market_pos_items WHERE owner_id=${seller}::uuid AND id=${id}::uuid AND archived_at IS NULL`;
      if (!item?.photo_path) return fail('Foto niet gevonden.', 404);
      const blob = await get(item.photo_path, { access: 'private' });
      if (!blob || blob.statusCode !== 200) return fail('Foto niet gevonden.', 404);
      return new Response(blob.stream, { headers: { 'content-type': 'image/webp', 'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff' } });
    }
    const query = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
    const filter = url.searchParams.get('kind');
    const kind = filter === 'product' || filter === 'service' ? filter : null;
    if (section === 'items') {
      const includeInactive = url.searchParams.get('inventory') === '1';
      const rows = await sql`SELECT i.id,i.name,i.price_cents,i.currency,i.stock,i.active,i.revision,i.kind,i.source_listing_id,i.shared,i.online_ordering,i.reserved,i.batch_size,
          i.photo_path IS NOT NULL AS has_photo, l.status AS listing_status, coalesce(l.photo_path LIKE 'listings/%',false) AS has_source_photo
        FROM public.market_pos_items i LEFT JOIN public.listings l
          ON l.id=i.source_listing_id AND l.owner_id=i.owner_id::text AND l.status<>'removed'
        WHERE i.owner_id=${seller}::uuid AND i.archived_at IS NULL AND (${includeInactive} OR i.active)
          AND (NOT ${url.searchParams.get('linkable') === '1'} OR i.source_listing_id IS NULL)
          AND (${kind}::text IS NULL OR i.kind=${kind})
          AND (strpos(lower(i.name),lower(${query}))>0 OR strpos(lower(l.title),lower(${query}))>0)
        ORDER BY i.active DESC,lower(i.name),i.id LIMIT ${limit} OFFSET ${offset}`;
      return reply({ items: rows.slice(0, posPageSize), more: rows.length > posPageSize });
    }
    if (section === 'catalog') {
      const rows = await sql`
        SELECT l.id,l.title AS name,l.currency,
          CASE WHEN l.category='Diensten' THEN 'service' ELSE 'product' END AS kind,
          CASE WHEN l.price_mode='fixed' AND l.price BETWEEN 0 AND 999999.99 THEN (l.price * 100)::int END AS price_cents,
          l.photo_path LIKE 'listings/%' AS has_photo, l.status AS listing_status,
          CASE WHEN i.id IS NOT NULL THEN jsonb_build_object('id',i.id,'name',i.name,'kind',i.kind,'currency',i.currency,
            'price_cents',i.price_cents,'stock',i.stock,'active',i.active,'revision',i.revision,
            'shared',i.shared,'online_ordering',i.online_ordering,'reserved',i.reserved,'batch_size',i.batch_size,
            'source_listing_id',i.source_listing_id,'listing_status',l.status,'has_photo',i.photo_path IS NOT NULL,'has_source_photo',l.photo_path LIKE 'listings/%') END AS item
        FROM public.listings l LEFT JOIN public.market_pos_items i ON i.owner_id=${seller}::uuid AND i.source_listing_id=l.id
        WHERE l.owner_id=${seller} AND l.status IN ('active','paused') AND NOT l.is_example
          AND (${kind}::text IS NULL OR (l.category='Diensten')=(${kind}='service'))
          AND (strpos(lower(l.title),lower(${query}))>0 OR strpos(lower(i.name),lower(${query}))>0)
        ORDER BY lower(l.title),l.id LIMIT ${limit} OFFSET ${offset}`;
      return reply({ items: rows.slice(0, posPageSize), more: rows.length > posPageSize });
    }
    if (section === 'today') {
      const [items, movements] = await sql.transaction([
        sql`SELECT id,name,stock,reserved,batch_size,revision FROM public.market_pos_items
          WHERE owner_id=${seller}::uuid AND kind='product' AND active ORDER BY lower(name),id LIMIT ${limit} OFFSET ${offset}`,
        sql`SELECT m.id,i.name,m.kind,m.quantity FROM public.market_stock_movements m
          JOIN public.market_pos_items i ON i.id=m.item_id
          WHERE m.seller=${seller}::uuid AND m.created_at >= date_trunc('day',now() AT TIME ZONE 'America/Paramaribo') AT TIME ZONE 'America/Paramaribo'
          ORDER BY m.created_at DESC,m.id LIMIT 12`,
      ]);
      return reply({ items: items.slice(0, posPageSize), more: items.length > posPageSize, movements });
    }
    if (section === 'sales') {
      const period = url.searchParams.get('period') ?? 'day';
      if (!isPosPeriod(period)) return fail('Kies een geldige periode.', 400);
      const day = url.searchParams.get('day') ?? surinameDay();
      const dates = period === 'all' ? null : posSalesWindow(day, period);
      if (period !== 'all' && !dates) return fail('Kies een geldige datum.', 400);
      const owner = sql`owner_id=${seller}::uuid`;
      const window = dates ? sql`${owner}
        AND created_at >= ${dates.start.toISOString().split('T')[0]}::date::timestamp AT TIME ZONE 'America/Paramaribo'
        AND created_at < ${dates.end.toISOString().split('T')[0].replace(/^\+0*/, '')}::date::timestamp AT TIME ZONE 'America/Paramaribo'` : owner;
      const [sales, totals] = await sql.transaction([
        sql`SELECT id,created_at,voided_at,payment,currency,total_cents,lines,payments
          FROM public.market_pos_sales WHERE ${window} ORDER BY created_at DESC,id DESC LIMIT ${limit} OFFSET ${offset}`,
        sql`SELECT currency,part.payment,sum(part.amount_cents)::text AS total_cents,count(*)::int AS count
          FROM public.market_pos_sales sale
          CROSS JOIN LATERAL jsonb_to_recordset(coalesce(sale.payments,
            jsonb_build_array(jsonb_build_object('payment',sale.payment,'amount_cents',sale.total_cents))))
            AS part(payment text, amount_cents bigint)
          WHERE ${window} AND voided_at IS NULL GROUP BY currency,part.payment ORDER BY currency,part.payment`,
      ], { isolationLevel: 'RepeatableRead', readOnly: true });
      return reply({ sales: sales.slice(0, posPageSize), more: sales.length > posPageSize, totals });
    }
    return fail('Kies een geldig overzicht.', 400);
  }
  if (request.method !== 'POST') return fail('Ongeldige aanvraag.', 405);

  const form = request.headers.get('content-type')?.startsWith('multipart/form-data')
    ? await request.formData().catch(() => null) : null;
  const input = form
    ? await new Response(String(form.get('item') ?? '')).json().catch(() => null)
    : await request.json().catch(() => null);
  if (!isId(input?.id)) return fail('Ongeldige aanvraag.', 400);
  if (input.action === 'archive-service') {
    if (!integer(input.revision,0,2147483646) || typeof input.removeListing !== 'boolean')
      return fail('Open de dienst opnieuw voordat je die verwijdert.',400);
    const [, rows] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${seller}::text,4510))`,
      sql`WITH item AS MATERIALIZED (
        SELECT id,source_listing_id,archived_at,revision FROM public.market_pos_items
        WHERE owner_id=${seller}::uuid AND id=${input.id}::uuid AND kind='service' FOR UPDATE
      ), archived AS (
        UPDATE public.market_pos_items i SET archived_at=now(),active=false,source_listing_id=NULL,
          shared=false,online_ordering=false, revision=i.revision+1
        FROM item WHERE i.id=item.id AND item.archived_at IS NULL AND item.revision=${input.revision}
        RETURNING item.source_listing_id
      ), listing AS (
        UPDATE public.listings l SET status='removed'
        FROM archived WHERE ${input.removeListing} AND l.id=archived.source_listing_id AND l.owner_id=${seller}
          AND l.category='Diensten' AND NOT l.is_example AND l.status IN ('active','paused')
        RETURNING l.id
      ) SELECT EXISTS (SELECT FROM archived) OR EXISTS (SELECT FROM item WHERE archived_at IS NOT NULL) AS archived,
        EXISTS (SELECT FROM listing) AS "listingRemoved"`,
    ]);
    return rows[0]?.archived ? reply({ ok: true, listingRemoved: rows[0].listingRemoved })
      : fail('De dienst is intussen gewijzigd of bestaat niet meer. Vernieuw het overzicht.',409);
  }
  if (input.action === 'movement') {
    if (!isId(input.itemId) || !['prepare','carry','write-off'].includes(input.kind) ||
        (input.kind === 'prepare' ? !integer(input.quantity,1,10000) : !integer(input.revision,0,2147483646)))
      return fail('Controleer het artikel en de voorraadhandeling.', 400);
    const [result] = await sql`SELECT public.market_apply_stock_movement(${seller}::uuid,${input.id}::uuid,${input.itemId}::uuid,
      ${input.kind},${input.quantity ?? null}::integer,${input.revision ?? null}::integer) AS status`;
    return result.status === 'ok' ? reply({ ok: true }) : fail('De voorraad is gewijzigd. Vernieuw het overzicht en probeer opnieuw.',409);
  }
  if (input.action === 'save-item') {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const photo = form?.get('photo') ?? null;
    const source = input.source_listing_id ?? null;
    if (!name || name.length > 100 || !integer(input.price_cents, 0, 99999999) || !isCurrency(input.currency)
      || !integer(input.stock, 0, 99999999) || typeof input.active !== 'boolean'
      || (input.revision !== null && !integer(input.revision, 0, 2147483646))
      || (input.kind !== undefined && input.kind !== 'product' && input.kind !== 'service')
      || (source !== null && !isId(source))) return fail('Controleer de naam, prijs en voorraad.', 400);
    if (photo !== null && !isMarketPhoto(photo)) return fail('Kies een JPG-, PNG- of WebP-foto van maximaal 2,5 MB.', 400);

    const [existing] = input.revision === null ? [] : await sql`SELECT kind,source_listing_id,shared,online_ordering,batch_size,reserved
      FROM public.market_pos_items WHERE owner_id=${seller}::uuid AND id=${input.id}::uuid AND revision=${input.revision} AND archived_at IS NULL`;
    if (input.revision !== null && !existing) return fail('Dit artikel is intussen gewijzigd. Open het opnieuw.', 409);
    if (existing?.source_listing_id && source && source !== existing.source_listing_id)
      return fail('Dit artikel is al gekoppeld aan een andere advertentie.', 409);
    const link = existing?.source_listing_id ?? source;
    const shared = !!link && (existing?.shared === true || input.shared === true);
    const online = input.online_ordering ?? existing?.online_ordering ?? false;
    const batch = input.batch_size === undefined ? existing?.batch_size ?? null : input.batch_size;
    if (typeof online !== 'boolean' || (batch !== null && !integer(batch,1,10000)))
      return fail('Controleer de besteloptie en het aantal per bereiding.',400);
    const [listing] = link ? await sql`SELECT category,status,price_mode FROM public.listings
      WHERE id=${link}::uuid AND owner_id=${seller} AND NOT is_example` : [];
    if (link && !existing?.source_listing_id && (!listing || !['active','paused'].includes(listing.status)))
      return fail('Deze advertentie staat niet meer in je aanbod.', 404);
    const itemKind = existing?.kind ?? (listing ? listing.category === 'Diensten' ? 'service' : 'product' : input.kind ?? 'product');
    if (shared && (name.length<2 || input.price_cents<1 || (listing && listing.status!=='removed' &&
      (listing.price_mode!=='fixed' || (listing.category==='Diensten')!==(itemKind==='service')))))
      return fail('Kies een vaste prijs boven nul en een advertentie van hetzelfde soort.',400);
    if (online && (!shared || itemKind!=='product' || !listing || listing.status==='removed'))
      return fail('Koppel een productadvertentie om online afhalen aan te zetten.',400);
    if (online && input.active) {
      const gate = await requireAdult(sql, seller);
      if (gate) return gate;
      const [restricted] = await sql`SELECT public.market_prohibited_adult_text(${name}) AS prohibited,
        public.market_prohibited_trade_text(${name}) AS goods`;
      if (restricted.prohibited) return fail(prohibitedAdultOfferMessage, 422);
      if (restricted.goods) return fail(prohibitedTradeMessage, 422);
    }
    const stock = itemKind === 'service' ? 0 : input.stock;
    if (stock < (existing?.reserved ?? 0)) return fail('De voorraad kan niet lager zijn dan het gereserveerde aantal.',409);

    let path: string | null = null;
    if (isMarketPhoto(photo)) {
      const image = await marketPhotoImage(photo).catch(() => null);
      if (!image) return fail('Deze foto kan niet worden geopend. Kies een andere foto.', 400);
      path = (await put(`pos-items/${input.id}.webp`, image, { access: 'private', addRandomSuffix: true, contentType: 'image/webp' })).pathname;
    }
    const remove = input.remove_photo === true;
    try {
      const [saved] = input.revision === null
        ? await sql`INSERT INTO public.market_pos_items (id,owner_id,name,price_cents,currency,stock,active,kind,source_listing_id,photo_path,shared,online_ordering,batch_size)
            VALUES (${input.id}::uuid,${seller}::uuid,${name},${input.price_cents},${input.currency},${stock},${input.active},
              ${itemKind},${link}::uuid,${path},${shared},${online},${itemKind === 'product' ? batch : null}) ON CONFLICT DO NOTHING RETURNING id`
        : await sql`UPDATE public.market_pos_items SET name=${name},price_cents=${input.price_cents},currency=${input.currency},
            stock=${stock},active=${input.active},revision=revision+1,source_listing_id=${link}::uuid,
            shared=${shared},online_ordering=${online},batch_size=${itemKind === 'product' ? batch : null},
            photo_path=CASE WHEN ${path}::text IS NOT NULL OR ${remove} THEN ${path} ELSE photo_path END
            WHERE owner_id=${seller}::uuid AND id=${input.id}::uuid AND revision=${input.revision} AND archived_at IS NULL AND reserved<=${stock} RETURNING id`;
      if (!saved) {
        if (path) await del(path).catch(() => console.error('Unused POS photo cleanup failed'));
        return fail('Dit artikel is intussen gewijzigd of staat al in je kassalijst. Open het opnieuw.', 409);
      }
      if ((path || remove) && existing) waitUntil(cleanPhotos(sql).catch(() => console.error('POS photo cleanup queued for retry')));
      return reply({ ok: true });
    } catch (error) {
      if (path) {
        // A lost database reply can follow a successful save. Never delete a file that is still referenced.
        const rows = await sql`SELECT photo_path FROM public.market_pos_items WHERE owner_id=${seller}::uuid AND id=${input.id}::uuid`.catch(() => null);
        if (rows && rows[0]?.photo_path === path) return reply({ ok: true });
        if (rows) await del(path).catch(() => console.error('Unused POS photo cleanup failed'));
      }
      throw error;
    }
  }
  if (input.action === 'checkout') {
    const gate = await requireAdult(sql, seller);
    if (gate) return gate;
    const split = input.payment === 'split';
    if ((!split && !isPosPayment(input.payment)) || !isCurrency(input.currency) || !Array.isArray(input.lines)
      || !input.lines.length || input.lines.length > posMaxLines) return fail('Controleer de artikelen en betaalwijze.', 400);
    const lines: { id: string; quantity: number; price_cents: number }[] = [];
    for (const line of input.lines) {
      if (!isId(line?.id) || !integer(line.quantity, 1, 10000) || !integer(line.price_cents, 0, 99999999))
        return fail('Controleer de aantallen en prijzen.', 400);
      lines.push({ id: line.id.toLowerCase(), quantity: line.quantity, price_cents: line.price_cents });
    }
    lines.sort((a, b) => a.id.localeCompare(b.id));
    if (new Set(lines.map(line => line.id)).size !== lines.length) return fail('Elk artikel mag één keer voorkomen.', 400);
    let payments: PosPaymentPart[] | null = null;
    if (split) {
      const expected = lines.reduce((sum, line) => sum + line.price_cents * line.quantity, 0);
      if (!Array.isArray(input.payments) || input.payments.length < 2 || input.payments.length > 4)
        return fail('Vul bedragen in voor minstens twee betaalwijzen.', 400);
      const parts: PosPaymentPart[] = [];
      for (const part of input.payments) {
        if (!isPosPayment(part?.payment) || !integer(part.amount_cents, 1, expected))
          return fail('Controleer de bedragen per betaalwijze.', 400);
        parts.push({ payment: part.payment, amount_cents: part.amount_cents });
      }
      if (new Set(parts.map(part => part.payment)).size !== parts.length
        || parts.reduce((sum, part) => sum + part.amount_cents, 0) !== expected)
        return fail('De deelbetalingen moeten samen gelijk zijn aan het totaal.', 400);
      payments = parts;
    }
    const [result] = await sql`SELECT public.market_pos_checkout(${seller}::uuid,${input.id}::uuid,
      ${payments?.[0].payment ?? input.payment},${input.currency},${JSON.stringify(lines)}::jsonb,
      ${payments ? JSON.stringify(payments) : null}::jsonb) AS status`;
    if (result.status === 'ok') {
      const [sale] = await sql`SELECT id,created_at,voided_at,payment,currency,total_cents,lines,payments
        FROM public.market_pos_sales WHERE owner_id=${seller}::uuid AND id=${input.id}::uuid`;
      return reply({ ok: true, sale });
    }
    const messages: Record<string, string> = {
      payment: 'De deelbetalingen moeten samen gelijk zijn aan het totaal.',
      stock: 'Onvoldoende voorraad. Controleer het aantal in de verkoop.',
      unavailable: 'Een artikel is niet meer beschikbaar. Verwijder het uit de verkoop.',
      price: 'Een prijs of valuta is gewijzigd. Verwijder het artikel en voeg het opnieuw toe.',
      conflict: 'Deze verkoopreferentie is al gebruikt. Controleer het overzicht Verkopen.',
    };
    return fail(messages[result.status] ?? 'Controleer de artikelen in de verkoop.', result.status === 'invalid' ? 400 : 409);
  }
  if (input.action === 'void') {
    const [sale] = await sql`SELECT public.market_pos_void(${seller}::uuid,${input.id}::uuid) AS status`;
    return sale.status === 'ok' ? reply({ ok: true }) : fail('Verkoop niet gevonden.', 404);
  }
  return fail('Ongeldige aanvraag.', 400);
}
