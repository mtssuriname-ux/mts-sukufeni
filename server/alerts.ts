import { unansweredOpportunity } from './opportunities.js';
import { orderNoticeLabels } from '../src/orderNotices.js';
import { raffleEnabled } from './raffle.js';
import { raffleCode } from '../src/raffle.js';
import { latestModuleNotification } from './seller-modules.js';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { isRegistrationAdmin, latestRegistration } from './admin-registrations.js';
import { currentUser } from './auth.js';

type AlertRow = {
  id: string; tab: string; kind: string; total: number; thread: string | null; created_at: string;
};

export const labels:Record<string,string>={
  message:'Je hebt een nieuw bericht.', offer:'Je hebt een nieuw bod.', counter:'Je hebt een tegenbod.',
  accept:'Je bod is geaccepteerd.', decline:'Je bod is geweigerd.', withdraw:'Een bod is ingetrokken.',
  'deal-request':'De verkoper vraagt je de ontvangst te bevestigen.', 'deal-confirm':'De koper heeft de ontvangst bevestigd.',
  'deal-cancel':'De aanvraag voor deze verkoop is gesloten.', review:'Je hebt een nieuwe beoordeling.',
  match:'Er is een passende advertentie voor je zoekvraag.', opportunity:'Ontdek een nieuwe verkoopkans.',
  ...orderNoticeLabels, test:'Pushmeldingen werken op dit apparaat.'
};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
export async function alerts(request:Request,sql:NeonQueryFunction<false,false>, registrationPending?: () => void){
  const user=await currentUser(request);
  if(!user)return json({message:'Log eerst in.'},401);
  if(request.method==='POST'){
    const ids=(await request.json().catch(()=>null))?.seen;
    if(!Array.isArray(ids)||ids.length>50||!ids.every(id=>typeof id==='string'&&/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)))return json({},400);
    await sql`INSERT INTO public.seen_opportunities(viewer,request_id)
      SELECT ${user.id},r.id FROM public.search_requests r WHERE r.id=ANY(${ids}::uuid[]) AND r.owner_id<>${user.id}
      ON CONFLICT DO NOTHING`;
    return json({ok:true});
  }
  if(request.method!=='GET')return json({},405);
  const preview = new URL(request.url).searchParams.get("preview") === "1";
  const rows=await sql`
    WITH incoming AS (
      SELECT DISTINCT ON (c.id) 'chats' AS tab,m.id,m.created_at,coalesce(m.alert_type,m.offer_action,'message') AS kind,c.id AS thread
      FROM public.listing_conversations c JOIN public.listing_messages m ON m.conversation_id=c.id
      WHERE ${user.id} IN(c.buyer_id,c.seller_id) AND m.sender_id<>${user.id} AND m.read_at IS NULL
        AND NOT public.market_chat_blocked(c.buyer_id,c.seller_id)
      ORDER BY c.id,m.created_at DESC,m.id DESC
    ), events AS (
      SELECT * FROM incoming
      UNION ALL
      SELECT 'matches',n.id,n.created_at,'match',NULL FROM public.search_match_notifications n
        JOIN public.search_requests r ON r.id=n.request_id JOIN public.listings l ON l.id=n.listing_id
        WHERE r.owner_id=${user.id} AND n.read_at IS NULL AND public.matches_search_request(r,l)
      UNION ALL
      SELECT 'opportunities',r.id,r.created_at,'opportunity',NULL FROM public.search_requests r
        WHERE r.owner_id<>${user.id} AND r.closed_as IS NULL AND r.expires_at>now() AND public.safe_market_query(r.query)
        AND NOT EXISTS(SELECT FROM public.opportunity_skips s WHERE s.seller_id=${user.id} AND s.request_id=r.id)
        AND NOT EXISTS(SELECT FROM public.seen_opportunities v WHERE v.viewer=${user.id} AND v.request_id=r.id)
        AND NOT public.market_chat_blocked(r.owner_id,${user.id})
        AND ${unansweredOpportunity(sql, user.id)}
    ), latest AS (
      SELECT DISTINCT ON(tab) tab,id,kind,thread,created_at,count(*) OVER(PARTITION BY tab)::int AS total
        FROM events ORDER BY tab,created_at DESC,id DESC
    )
    SELECT a.*,
      CASE WHEN subject_request.id IS NULL OR m.sender_id<>c.buyer_id OR subject_request.show_first_name THEN sender.username END AS sender_name,
      coalesce(l.title,subject_request.query,matched.title,opportunity.query) AS subject,
      CASE WHEN a.kind='message' THEN left(m.body,180) END AS excerpt
    FROM latest a
    LEFT JOIN public.listing_messages m ON ${preview} AND a.tab='chats' AND m.id=a.id
    LEFT JOIN public.market_public_names sender ON sender.owner_id=m.sender_id
    LEFT JOIN public.listing_conversations c ON c.id=a.thread AND ${preview}
    LEFT JOIN public.listings l ON l.id=c.listing_id
    LEFT JOIN public.search_requests subject_request ON subject_request.id=c.request_id
    LEFT JOIN public.search_match_notifications n ON ${preview} AND a.tab='matches' AND n.id=a.id
    LEFT JOIN public.listings matched ON matched.id=n.listing_id
    LEFT JOIN public.search_requests opportunity ON ${preview} AND a.tab='opportunities' AND opportunity.id=a.id`;
  const options = new URL(request.url).searchParams;
  const wantsRegistrations = options.get('adminRegistrations') === '1';
  const wantsModuleNotices = options.get('moduleNotices') === '1';
  const admin = (wantsRegistrations || wantsModuleNotices) && !!(await isRegistrationAdmin(sql, user.id));
  const [registration, moduleNotice, raffleNotices, orders] = await Promise.all([
    wantsRegistrations && admin ? latestRegistration(sql, user.id) : null,
    wantsModuleNotices ? latestModuleNotification(sql, user.id, admin) : null,
    options.get('raffleNotices') === '1' && raffleEnabled() ? sql`
      SELECT n.id,n.created_at, 'raffle' AS tab, 'raffle-prize' AS kind,1 AS total,
        'Je hebt een prijs gewonnen. Bekijk je persoonlijke uitslag bij Kerstloting.' AS text
      FROM public.market_raffle_notices n JOIN public.market_raffles c ON c.code=n.code
      JOIN public.market_raffle_awards a ON a.code=n.code AND a.user_id=n.user_id AND a.stage NOT IN ('expired','unclaimed')
      WHERE n.code=${raffleCode} AND n.user_id=${user.id}::uuid AND n.read_at IS NULL
      AND c.status='published' AND public.market_raffle_is_approved(c)` : [],

    sql`SELECT DISTINCT ON (n.side) n.id,n.kind,n.created_at,'order-'||n.side AS tab,
      'pickup:'||n.side||':'||n.order_id::text AS thread,count(*) OVER (PARTITION BY n.side)::int AS total,
      names.username AS sender, o.item_name AS subject
      FROM public.market_pickup_notices n JOIN public.market_pickup_orders o ON o.id=n.order_id
      LEFT JOIN public.market_public_names names ON names.owner_id=(CASE WHEN n.side='seller' THEN o.buyer ELSE o.seller END)::text
      WHERE n.recipient=${user.id}::uuid AND n.read_at IS NULL ORDER BY n.side,n.created_at DESC,n.id DESC`,
  ]);
  if (registration) registrationPending?.();
  const items = (rows as (AlertRow & { sender_name: string | null; subject: string | null; excerpt: string | null })[]).map(({sender_name,subject,excerpt,...row})=>({
    ...row,text:labels[row.kind],
    ...(preview ? {sender:sender_name,subject,excerpt} : {})
  }));
  const notices = (orders as (AlertRow & { sender: string | null; subject: string })[]).map(({ sender, subject, ...row }) => ({
    ...row, text: labels[row.kind], ...(preview ? { sender, subject } : {}),
  }));
  if (preview && notices.length) {
    // Existing Android releases subscribe to the chat preference and return the destination in thread.
    const latest = notices.reduce((first, next) => Date.parse(next.created_at) > Date.parse(first.created_at) ? next : first);
    const chat = items.find(item => item.tab === 'chats');
    if (!chat || Date.parse(latest.created_at) >= Date.parse(chat.created_at)) {
      return json({ owner: user.id, items: [...items.filter(item => item.tab !== 'chats'), { ...latest, tab: 'chats' }] });
    }
    return json({ owner: user.id, items });
  }
  return json({owner:user.id,items:[...items, ...notices, ...[registration, moduleNotice].filter(Boolean), ...raffleNotices]});
}
