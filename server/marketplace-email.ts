import { waitUntil } from '@vercel/functions';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';
import { labels } from './alerts.js';
import { listingLink, marketplaceUrl } from '../src/listingLink.js';
import { sendSukuFeniMail, sukufeniMailConfigured } from './sukufeni-mail.js';

type Sql = NeonQueryFunction<false, false>;
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const topics = ['activity', 'favorites', 'matches', 'opportunities'] as const;

export async function marketplaceEmailSettings(request: Request, sql: Sql) {
  const user = await currentUser(request);
  if (!user) return reply({ message: 'Log in om je e-mailmeldingen in te stellen.' }, 401);
  if (request.method === 'GET') {
    const [preferences] = await sql`
      SELECT coalesce(p.activity,false) AS activity, coalesce(p.favorites,false) AS favorites,
        coalesce(p.matches,false) AS matches, coalesce(o.email_enabled,true) AS opportunities
      FROM neon_auth."user" u LEFT JOIN public.market_email_preferences p ON p.user_id=u.id
      LEFT JOIN public.market_opportunity_preferences o ON o.user_id=u.id WHERE u.id=${user.id}::uuid
    `;
    return reply({ preferences, verified: user.emailVerified, available: sukufeniMailConfigured() });
  }
  if (request.method !== 'POST') return reply({ message: 'Ongeldige aanvraag.' }, 405);
  const body = await request.json().catch(() => null);
  if (!body || !topics.every(topic => typeof body[topic] === 'boolean'))
    return reply({ message: 'Controleer je meldingsvoorkeuren.' }, 400);
  const { activity, favorites, matches, opportunities } = body;
  if (topics.some(topic => body[topic]) && !user.emailVerified)
    return reply({ message: 'Bevestig je e-mailadres voordat je e-mailmeldingen aanzet.' }, 403);
  await sql.transaction([
    sql`INSERT INTO public.market_email_preferences (user_id,activity,favorites,matches)
      VALUES (${user.id}::uuid,${activity},${favorites},${matches})
      ON CONFLICT (user_id) DO UPDATE SET activity=EXCLUDED.activity,favorites=EXCLUDED.favorites,matches=EXCLUDED.matches`,
    sql`INSERT INTO public.market_opportunity_preferences (user_id,email_enabled) VALUES (${user.id}::uuid,${opportunities})
      ON CONFLICT (user_id) DO UPDATE SET email_enabled=EXCLUDED.email_enabled`,
    sql`DELETE FROM public.market_notification_email_queue WHERE recipient=${user.id}::uuid AND sent_at IS NULL AND
      NOT CASE kind WHEN 'favorite' THEN ${favorites}::boolean WHEN 'match' THEN ${matches}::boolean ELSE ${activity}::boolean END`,
  ]);
  return reply({ ok: true });
}

export async function drainMarketplaceEmail(sql: Sql) {
  if (!sukufeniMailConfigured()) return;
  const jobs = await sql`
    WITH pending AS (
      SELECT q.id,u.email,coalesce(m.alert_type,m.offer_action,'message') AS chat_kind,
        m.conversation_id,n.kind AS pickup_kind,'pickup:'||n.side||':'||n.order_id::text AS pickup_thread,
        f.kind AS favorite_kind,f.listing_id
      FROM public.market_notification_email_queue q
      JOIN neon_auth."user" u ON u.id=q.recipient
      JOIN public.market_email_preferences p ON p.user_id=q.recipient
      LEFT JOIN public.listing_messages m ON q.kind='chat' AND m.id=q.source_id
      LEFT JOIN public.listing_conversations c ON c.id=m.conversation_id
      LEFT JOIN public.market_pickup_notices n ON q.kind='pickup' AND n.id=q.source_id
      LEFT JOIN public.search_match_notifications m2 ON q.kind='match' AND m2.id=q.source_id
      LEFT JOIN public.search_requests r ON r.id=m2.request_id
      LEFT JOIN public.listings matched ON matched.id=m2.listing_id
      LEFT JOIN public.market_favorite_notices f ON q.kind='favorite' AND f.id=q.source_id
      LEFT JOIN public.listings favorited ON favorited.id=f.listing_id
      WHERE q.sent_at IS NULL AND q.attempts<5 AND q.available_at<=now()
        AND q.created_at>now()-interval '20 hours' AND u."emailVerified" AND NOT coalesce(u.banned,false)
        AND CASE q.kind
          WHEN 'chat' THEN p.activity AND m.read_at IS NULL AND m.sender_id<>u.id::text
            AND u.id::text IN (c.buyer_id,c.seller_id) AND NOT public.market_chat_blocked(c.buyer_id,c.seller_id)
          WHEN 'pickup' THEN p.activity AND n.recipient=u.id AND n.read_at IS NULL
          WHEN 'match' THEN p.matches AND r.owner_id=u.id::text AND m2.read_at IS NULL AND public.matches_search_request(r,matched)
          WHEN 'favorite' THEN p.favorites AND f.recipient=u.id AND favorited.owner_id=u.id::text
            AND favorited.status='active' AND NOT public.market_chat_blocked(f.actor::text,u.id::text)
        END
      ORDER BY q.available_at LIMIT 16 FOR UPDATE OF q SKIP LOCKED
    )
    UPDATE public.market_notification_email_queue q SET attempts=q.attempts+1,available_at=now()+interval '15 minutes'
    FROM pending p WHERE q.id=p.id
    RETURNING q.id,q.kind,p.email,p.chat_kind,p.conversation_id,p.pickup_kind,p.pickup_thread,p.favorite_kind,p.listing_id
  `;
  await Promise.all(jobs.map(async job => {
    const url = new URL(marketplaceUrl);
    const settings = new URL('?view=pushmeldingen', url);
    let body: string;
    if (job.kind === 'chat') {
      url.searchParams.set('view', 'chats');
      url.searchParams.set('thread', job.conversation_id);
      body = labels[job.chat_kind] ?? labels.message;
    } else if (job.kind === 'pickup') {
      url.searchParams.set('view', 'orders');
      url.searchParams.set('thread', job.pickup_thread);
      body = labels[job.pickup_kind];
    } else if (job.kind === 'match') {
      url.searchParams.set('view', 'notifications');
      body = labels.match;
    } else {
      url.href = listingLink(job.listing_id);
      body = labels[job.favorite_kind === 'seller' ? 'favorite-seller' : 'favorite-listing'];
    }
    if (!body) return;
    const result = await sendSukuFeniMail(job.email, {
      subject: body.replace(/\.$/, '') + ' op SukuFeni',
      text: body + '\n\nOpen SukuFeni: ' + url.href + '\n\nMeldingsvoorkeuren: ' + settings.href,
      html: '<p>' + body + '</p><p><a href="' + url.href.replaceAll('&','&amp;') + '">Open SukuFeni</a></p>' +
        '<p><a href="' + settings.href + '">Meldingsvoorkeuren</a></p>',
    }, 'marketplace-email/' + job.id);
    if (result.accepted) await sql`UPDATE public.market_notification_email_queue SET sent_at=now() WHERE id=${job.id}::uuid`;
  }));
}

export function flushMarketplaceEmail(sql: Sql) {
  if (sukufeniMailConfigured()) waitUntil(drainMarketplaceEmail(sql).catch(() => console.error('Marketplace email queue will retry')));
}
