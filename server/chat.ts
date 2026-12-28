import type { NeonQueryFunction } from '@neondatabase/serverless';
import { requireAdult } from './market-rules.js';
import { currentUser } from './auth.js';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);
const json = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { 'cache-control': 'no-store' },
});
const missing = () => json({ message: 'Gesprek of advertentie niet beschikbaar.' }, 404);

export async function chat(request: Request, url: URL, sql: NeonQueryFunction<false, false>) {
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in om je berichten te bekijken.' }, 401);
  const id = url.searchParams.get('id');

  const listingId = url.searchParams.get('listingId');
  const requestId = url.searchParams.get('requestId');

  if (request.method === 'GET' && id === null && listingId === null && requestId === null) {
    const term = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
    const unreadOnly = url.searchParams.get('unread') === '1';
    return json(await sql`
      SELECT c.id, coalesce(l.title,r.query) AS title, latest.created_at,
        partner.username AS partner, CASE WHEN appearance.avatar_path IS NOT NULL THEN appearance.revision END AS avatar_revision,
        left(latest.body, 180) AS preview, latest.sender_id = ${user.id} AS latest_mine,
        left(found.body, 180) AS search_preview, found.sender_id = ${user.id} AS search_mine,
        unread.count AS unread_count, unread.count > 0 AS unread, unread.offer AS unread_offer
      FROM public.listing_conversations c
      LEFT JOIN public.listings l ON l.id = c.listing_id
      LEFT JOIN public.search_requests r ON r.id = c.request_id
      LEFT JOIN public.market_public_names partner
        ON partner.owner_id = CASE WHEN c.buyer_id = ${user.id} THEN c.seller_id
          WHEN r.id IS NULL OR r.show_first_name THEN c.buyer_id END
      LEFT JOIN public.market_profile_appearance appearance ON appearance.user_id::text=partner.owner_id
      JOIN LATERAL (
        SELECT id, created_at, body, sender_id FROM public.listing_messages
        WHERE conversation_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1
      ) latest ON true
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS count, coalesce(bool_or(m.offer_action IS NOT NULL), false) AS offer
        FROM public.listing_messages m
        WHERE m.conversation_id = c.id AND m.sender_id <> ${user.id} AND m.read_at IS NULL
      ) unread
      LEFT JOIN LATERAL (
        SELECT m.id, m.body, m.sender_id FROM public.listing_messages m
        WHERE ${term} <> '' AND m.conversation_id = c.id AND strpos(lower(m.body), lower(${term})) > 0
        ORDER BY m.created_at DESC, m.id DESC LIMIT 1
      ) found ON true
      WHERE ${user.id} IN (c.buyer_id, c.seller_id)
        AND (NOT ${unreadOnly} OR unread.count > 0)
        AND (${term} = '' OR found.id IS NOT NULL
          OR strpos(lower(coalesce(l.title,r.query)), lower(${term})) > 0
          OR strpos(lower(coalesce(partner.username,'')), lower(${term})) > 0)
      ORDER BY latest.created_at DESC, c.id DESC LIMIT 100
    `);
  }

  if (request.method === 'GET') {
    if (!isId(id) && !isId(listingId) && !isId(requestId)) return missing();
    const [thread] = await sql`
      SELECT c.id, coalesce(l.title,rq.query) AS title, coalesce(l.status,'request') AS status, c.buyer_id = ${user.id} AS buyer,
        public.market_chat_blocked(c.buyer_id, c.seller_id) AS blocked,
        EXISTS (SELECT 1 FROM public.market_blocks b WHERE b.blocker_id = ${user.id}
          AND b.blocked_id = CASE WHEN c.buyer_id = ${user.id} THEN c.seller_id ELSE c.buyer_id END) AS blocked_by_me,
        CASE WHEN d.conversation_id<>c.id THEN 'other' WHEN d.confirmed_at IS NOT NULL THEN 'confirmed'
          WHEN d.conversation_id=c.id THEN 'pending' END AS deal,
        EXISTS(SELECT FROM public.listing_messages m WHERE m.conversation_id=c.id AND m.offer_status='accepted') AS own_offer,
        (SELECT r.stars FROM public.market_reviews r WHERE r.conversation_id=c.id AND r.author=${user.id}) AS rating,
        (SELECT json_build_object('stars',r.stars,'comment',r.comment) FROM public.market_reviews r
          WHERE r.conversation_id=c.id AND r.recipient=${user.id}) AS received,
        (SELECT round(avg(r.stars),1)::float FROM public.market_reviews r WHERE r.recipient=
          CASE WHEN c.buyer_id=${user.id} THEN c.seller_id ELSE c.buyer_id END
          AND r.seller_review=(c.buyer_id=${user.id})) AS partner_rating,
        (SELECT username FROM public.market_public_names
          WHERE owner_id=CASE WHEN c.buyer_id=${user.id} THEN c.seller_id
            WHEN rq.id IS NULL OR rq.show_first_name THEN c.buyer_id END) AS partner,
        EXISTS (
          SELECT 1 FROM public.listing_conversations other
          JOIN public.listing_messages agreement ON agreement.conversation_id = other.id
          WHERE other.listing_id = l.id AND agreement.offer_status = 'accepted'
        ) AS agreed, COALESCE((
        SELECT json_agg(m ORDER BY m.created_at, m.id) FROM (
          SELECT id, body, created_at, read_at, sender_id = ${user.id} AS mine,
            offer_amount::text, offer_status, offer_action, attachment_listing_id,
            (SELECT json_build_object('id', item.id, 'title', item.title, 'price', item.price, 'currency', item.currency, 'price_mode', item.price_mode)
              FROM public.listings item WHERE item.id = listing_messages.attachment_listing_id
                AND item.status = 'active' AND NOT item.is_example AND item.owner_id = listing_messages.sender_id
            ) AS attachment
          FROM public.listing_messages WHERE conversation_id = c.id
          ORDER BY (offer_status IS NOT DISTINCT FROM 'pending') DESC, created_at DESC, id DESC LIMIT 100
        ) m
      ), '[]'::json) AS messages
      FROM public.listing_conversations c LEFT JOIN public.listings l ON l.id = c.listing_id
      LEFT JOIN public.search_requests rq ON rq.id=c.request_id
      LEFT JOIN public.market_deals d ON d.listing_id=l.id
      WHERE (c.id = ${id} OR (c.listing_id = ${listingId} AND c.buyer_id = ${user.id})
        OR (c.request_id = ${requestId} AND c.seller_id = ${user.id}))
        AND ${user.id} IN (c.buyer_id, c.seller_id)
    `;
    if (thread) return json(thread);
    if (isId(requestId)) {
      const [opportunity] = await sql`
        SELECT r.query AS title, CASE WHEN r.show_first_name THEN n.username END AS partner
        FROM public.search_requests r LEFT JOIN public.market_public_names n ON n.owner_id=r.owner_id
        WHERE r.id=${requestId} AND r.owner_id<>${user.id} AND r.closed_as IS NULL AND r.expires_at>now()
          AND public.safe_market_query(r.query) AND NOT public.market_chat_blocked(r.owner_id,${user.id})`;
      return opportunity ? json({ ...opportunity, id: null, status: 'request', buyer: false, messages: [] }) : missing();
    }
    if (!isId(listingId)) return missing();
    const [listing] = await sql`
      SELECT l.title, l.status, public.market_chat_blocked(l.owner_id, ${user.id}) AS blocked, EXISTS (
        SELECT 1 FROM public.listing_conversations c JOIN public.listing_messages m ON m.conversation_id = c.id
        WHERE c.listing_id = l.id AND m.offer_status = 'accepted'
      ) AS agreed FROM public.listings l
      WHERE l.id = ${listingId} AND owner_id <> ${user.id} AND status = 'active' AND NOT is_example
    `;
    return listing ? json({ ...listing, id: null, buyer: true, messages: [] }) : missing();
  }

  if (request.method !== 'POST') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const input = await request.json().catch(() => null);
  const safetyAction = input?.action === 'block' || input?.action === 'read' ||
    (input?.action === 'offer' && ['decline', 'withdraw'].includes(input.operation)) ||
    (input?.action === 'deal' && input.operation === 'cancel');
  if (!safetyAction) {
    const gate = await requireAdult(sql, user.id);
    if (gate) return gate;
  }
  if (input?.action === 'block') {
    if (!isId(id) || typeof input.blocked !== 'boolean') return missing();
    const [other] = await sql`
      SELECT CASE WHEN buyer_id = ${user.id} THEN seller_id ELSE buyer_id END AS id
      FROM public.listing_conversations
      WHERE id = ${id} AND ${user.id} IN (buyer_id, seller_id)
    `;
    if (!other) return missing();
    if (input.blocked) {
      await sql`INSERT INTO public.market_blocks VALUES (${user.id}, ${other.id}) ON CONFLICT DO NOTHING`;
    } else {
      await sql`DELETE FROM public.market_blocks WHERE blocker_id = ${user.id} AND blocked_id = ${other.id}`;
    }
    return json({ ok: true });
  }

  if (input?.action === 'deal') {
    if (!isId(id) || !['request','confirm','cancel'].includes(input.operation)) return missing();
    const [row] = await sql`SELECT public.deal_action(${id},${user.id},${input.operation}) AS result`;
    return row.result===input.operation ? json({ok:true}) :
      json({message:row.result==='other'?'Gebruik het gesprek met het geaccepteerde bod.':'Deze verkoop kan nu niet worden bijgewerkt.'},409);
  }
  if (input?.action === 'rate') {
    const comment = typeof input.comment==='string' ? input.comment.trim() : '';
    if (!isId(id) || !Number.isInteger(input.stars) || input.stars<1 || input.stars>5 || comment.length>300)
      return json({message:'Kies 1 tot 5 sterren en gebruik maximaal 300 tekens.'},400);
    const [rating]=await sql`
      INSERT INTO public.market_reviews(conversation_id,author,recipient,seller_review,stars,comment)
      SELECT c.id,${user.id},CASE WHEN c.buyer_id=${user.id} THEN c.seller_id ELSE c.buyer_id END,
        c.buyer_id=${user.id},${input.stars},${comment}
      FROM public.listing_conversations c JOIN public.market_deals d ON d.conversation_id=c.id
      WHERE c.id=${id} AND ${user.id} IN (c.buyer_id,c.seller_id) AND d.confirmed_at IS NOT NULL
        AND NOT public.market_chat_blocked(c.buyer_id,c.seller_id)
      ON CONFLICT DO NOTHING RETURNING stars`;
    return rating?json(rating):json({message:'Je kunt één keer beoordelen na bevestiging door beide partijen.'},409);
  }

  if (input?.action === 'read') {
    if (!isId(id) || !Array.isArray(input.ids) || input.ids.length > 100 || !input.ids.every(isId)) {
      return json({ message: 'Ongeldige berichten.' }, 400);
    }
    await sql`
      UPDATE public.listing_messages m SET read_at = now()
      FROM public.listing_conversations c
      WHERE c.id = ${id} AND m.conversation_id = c.id AND ${user.id} IN (c.buyer_id, c.seller_id)
        AND m.sender_id <> ${user.id} AND m.id = ANY(${input.ids}::uuid[]) AND m.read_at IS NULL
    `;
    return json({ ok: true });
  }

  if (input?.action === 'offer') {
    const { operation, messageId, offerId, listingId } = input;
    const setsAmount = operation === 'offer' || operation === 'counter';
    const amount = typeof input.amount === 'string' ? input.amount.trim().replace(',', '.') : '';
    if (!['offer', 'counter', 'accept', 'decline', 'withdraw'].includes(operation) || !isId(messageId) ||
      (operation !== 'offer' && !isId(offerId)) ||
      (setsAmount && (!/^\d{1,9}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0))) {
      return json({ message: 'Controleer het bod. Vul een bedrag groter dan SRD 0 in, met maximaal twee decimalen.' }, 400);
    }
    if ((id !== null && !isId(id)) || (id === null && (operation !== 'offer' || !isId(listingId)))) return missing();

    if (id === null) {
      const [example] = await sql`SELECT 1 FROM public.listings WHERE id = ${listingId} AND is_example`;
      if (example) return json({ message: 'Deze voorbeeldadvertentie is niet te koop.' }, 409);
    }

    const [result] = await sql`
      SELECT * FROM public.act_on_listing_offer(
        ${user.id}, ${id}, ${id === null ? listingId : null}, ${messageId}, ${operation},
        ${setsAmount ? amount : null}, ${operation === 'offer' ? null : offerId}
      )
    `;
    switch (result.outcome) {
      case 'ok': return json({ id: result.id });
      case 'missing': return missing();
      case 'forbidden': return json({ message: 'Je kunt deze actie niet uitvoeren.' }, 403);
      case 'closed': return json({ message: 'Deze advertentie staat niet open voor biedingen.' }, 409);
      case 'agreed': return json({ message: 'Voor deze advertentie is al een bod geaccepteerd.' }, 409);
      case 'pending': return json({ message: 'Er staat al een bod open in dit gesprek.' }, 409);
      default: return json({ message: 'Dit bod is intussen gewijzigd. Bekijk de bijgewerkte status.' }, 409);
    }
  }

  const attachment = input?.attachmentListingId ?? null;
  if (attachment !== null && !isId(attachment)) return missing();
  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  if (!isId(input?.messageId) || (!body && !attachment) || body.length > 2000) {
    return json({ message: 'Schrijf een bericht van maximaal 2000 tekens.' }, 400);
  }
  const messageId = input.messageId;
  if (id === null && !isId(input.listingId) && !isId(input.requestId)) return missing();
  if (id !== null && !isId(id)) return missing();

  const thread = id === null && isId(input.requestId)
    ? sql`
      INSERT INTO public.listing_conversations (request_id, buyer_id, seller_id)
      SELECT r.id, r.owner_id, ${user.id} FROM public.search_requests r
      WHERE r.id=${input.requestId} AND r.owner_id<>${user.id} AND r.closed_as IS NULL AND r.expires_at>now()
        AND public.safe_market_query(r.query) AND NOT public.market_chat_blocked(r.owner_id,${user.id})
      ON CONFLICT (request_id, seller_id) DO UPDATE SET seller_id = EXCLUDED.seller_id
      RETURNING id
    `
    : id === null ? sql`
      INSERT INTO public.listing_conversations (listing_id, buyer_id, seller_id)
      SELECT id, ${user.id}, owner_id FROM public.listings
      WHERE id = ${input.listingId} AND owner_id <> ${user.id} AND status = 'active' AND NOT is_example
      ON CONFLICT (listing_id, buyer_id) DO UPDATE SET buyer_id = EXCLUDED.buyer_id
      RETURNING id
    `
    : sql`
      SELECT c.id FROM public.listing_conversations c LEFT JOIN public.listings l ON l.id = c.listing_id
      WHERE c.id = ${id} AND ${user.id} IN (c.buyer_id, c.seller_id)
        AND (c.request_id IS NOT NULL OR l.status <> 'removed')
    `;
  const [saved] = await sql`
    WITH thread AS (${thread})
    INSERT INTO public.listing_messages (id, conversation_id, sender_id, body, attachment_listing_id)
    SELECT ${messageId}, id, ${user.id}, ${body || 'Advertentie gedeeld'}, ${attachment} FROM thread
    WHERE ${attachment}::uuid IS NULL OR EXISTS (
      SELECT 1 FROM public.listings WHERE id = ${attachment} AND owner_id = ${user.id}
        AND status = 'active' AND NOT is_example
    )
    ON CONFLICT (id) DO UPDATE SET body = listing_messages.body
      WHERE listing_messages.conversation_id = EXCLUDED.conversation_id
        AND listing_messages.sender_id = EXCLUDED.sender_id AND listing_messages.body = EXCLUDED.body
        AND listing_messages.attachment_listing_id IS NOT DISTINCT FROM EXCLUDED.attachment_listing_id
    RETURNING conversation_id AS id
  `;
  return saved ? json(saved) : attachment
    ? json({message:'Kies een actieve advertentie uit je eigen aanbod en probeer opnieuw.'}, 404)
    : missing();
}
