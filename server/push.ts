import { moduleEventLabels, sellerModules, type ModuleEvent, type SellerModule } from '../src/sellerModules.js';
import { isRegistrationAdmin, recoverRegistrations } from './admin-registrations.js';
import { wakeAndroid } from './firebase.js';
import { labels } from './alerts.js';
import { cleanPhotos } from './accounts.js';
import { timingSafeEqual } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import webpush from 'web-push';
import { categories } from '../src/catalog.js';
import { currentUser } from './auth.js';
import { sukufeniMailConfigured } from './sukufeni-mail.js';

type Sql = NeonQueryFunction<false, false>;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const hosts = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'web.push.apple.com', 'notify.windows.com'];
function validEndpoint(input: unknown): input is string {
  if (typeof input !== 'string' || input.length > 2048) return false;
  try {
    const url = new URL(input);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash &&
      hosts.some(host => url.hostname === host || (host !== 'fcm.googleapis.com' && url.hostname.endsWith('.' + host)));
  } catch {
    return false;
  }
}

function config() {
  const { PUSH_PUBLIC_KEY: publicKey, PUSH_PRIVATE_KEY: privateKey } = process.env;
  return publicKey && privateKey ? { publicKey, privateKey, subject: 'https://mts-baiseri.vercel.app' } : null;
}

function send(endpoint: string, p256dh: string, auth: string, kind: string, tag: string, thread?: string, extra?: { body: string; target: 'registrations' | 'module-notices' | 'admin-modules' | 'orders' | 'opportunities' | 'listing' }) {
  const details = config();
  if (!details) throw Error('Push configuration missing');
  const body = extra?.body ?? labels[kind] ?? labels.message;
  return webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify({
    body, tag, thread, target: extra?.target ?? (thread ? 'chats' : kind === 'opportunity' ? 'opportunities' : 'notifications'),
  }), { vapidDetails: details, TTL: 3600, timeout: 4500 });
}

export function notifyModuleEvent(sql: Sql, eventId: string, sellerId: string, module: SellerModule, kind: ModuleEvent) {
  if (!config()) return;
  waitUntil((async () => {
    const devices = await sql`
      SELECT d.endpoint, d.p256dh, d.auth_key
      FROM public.push_devices d JOIN neon_auth."user" u ON u.id::text=d.owner_id
      WHERE NOT coalesce(u.banned,false) AND d.endpoint LIKE 'https://%'
        AND (CASE WHEN ${kind}='requested' THEN u."emailVerified" AND
          EXISTS (SELECT 1 FROM public.market_admins a WHERE a.user_id=u.id)
          ELSE u.id=${sellerId}::uuid END)
    `;
    const body = moduleEventLabels[kind] + ' · ' + sellerModules[module].label;
    await Promise.allSettled(devices.filter(device => validEndpoint(device.endpoint)).map(device =>
      send(device.endpoint, device.p256dh, device.auth_key, kind, 'module:' + eventId, undefined, { body, target: kind === 'requested' ? 'admin-modules' : 'module-notices' })));
  })().catch(() => console.error('Module web push unavailable')));
}

export async function drainPushQueue(sql: Sql) {
  if (!config()) return;
  const jobs = await sql`
    WITH available AS (
      SELECT q.id FROM public.push_queue q
      WHERE q.delivered_at IS NULL AND q.attempts < 4 AND q.available_at <= now()
        AND q.created_at > now() - interval '2 days'
      ORDER BY q.available_at LIMIT 16 FOR UPDATE SKIP LOCKED
    )
    UPDATE public.push_queue q SET attempts = q.attempts + 1, available_at = now() + interval '15 minutes'
    FROM available a WHERE q.id = a.id RETURNING q.id, q.endpoint, q.owner_id, q.kind, q.source_id
  `;
  await Promise.allSettled(jobs.map(async job => {
    const [device] = await sql`
      SELECT d.p256dh, d.auth_key, coalesce(m.alert_type,m.offer_action,'message') AS event_type,m.conversation_id,
        r.total_users, names.username, order_notice.kind AS pickup_kind,
        favorite.kind AS favorite_kind, favorite.listing_id AS favorite_listing,
        'pickup:'||order_notice.side||':'||order_notice.order_id::text AS pickup_thread
      FROM public.push_devices d
      LEFT JOIN public.listing_messages m ON m.id=${job.source_id} AND ${job.kind}='chat'
      LEFT JOIN public.listing_conversations c ON c.id=m.conversation_id
      LEFT JOIN public.market_pickup_notices order_notice ON ${job.kind}='pickup' AND order_notice.id=${job.source_id}
      LEFT JOIN public.market_favorite_notices favorite ON ${job.kind}='favorite' AND favorite.id=${job.source_id}
      LEFT JOIN public.listings favorited ON favorited.id=favorite.listing_id
      LEFT JOIN public.market_admin_registrations r ON ${job.kind}='registration' AND r.user_id=${job.source_id}
      LEFT JOIN public.market_public_names names ON names.owner_id=r.user_id::text
      WHERE d.endpoint = ${job.endpoint} AND d.owner_id = ${job.owner_id} AND (
        (${job.kind}='registration' AND d.registration_alerts AND r.user_id IS NOT NULL
          AND d.endpoint LIKE 'https://%' AND r.created_at > now() - interval '1 day'
          AND EXISTS (SELECT FROM public.market_admins a JOIN neon_auth."user" u ON u.id=a.user_id
            WHERE a.user_id::text=d.owner_id AND u."emailVerified" AND NOT coalesce(u.banned,false))
          AND NOT EXISTS (SELECT FROM public.market_admin_registration_reads seen
            WHERE seen.registration_id=r.user_id AND seen.admin_id::text=d.owner_id)) OR
        (${job.kind}='pickup' AND d.chat_alerts AND order_notice.recipient::text=d.owner_id AND order_notice.read_at IS NULL
          AND EXISTS (SELECT FROM neon_auth."user" u WHERE u.id=order_notice.recipient AND NOT coalesce(u.banned,false))) OR
        (${job.kind}='favorite' AND d.favorite_alerts AND favorite.recipient::text=d.owner_id
          AND favorited.owner_id=d.owner_id AND favorited.status='active'
          AND NOT public.market_chat_blocked(favorite.actor::text,d.owner_id)
          AND EXISTS (SELECT FROM neon_auth."user" u WHERE u.id=favorite.recipient AND NOT coalesce(u.banned,false))) OR
        (${job.kind}='chat' AND d.chat_alerts AND m.read_at IS NULL AND d.owner_id IN(c.buyer_id,c.seller_id)
          AND m.sender_id<>d.owner_id AND NOT public.market_chat_blocked(c.buyer_id,c.seller_id)) OR
        (${job.kind} = 'match' AND d.buyer_matches AND EXISTS (
          SELECT 1 FROM public.search_match_notifications n JOIN public.search_requests r ON r.id = n.request_id
          JOIN public.listings l ON l.id = n.listing_id
          WHERE n.id = ${job.source_id} AND n.read_at IS NULL AND r.owner_id = d.owner_id AND public.matches_search_request(r,l)
        )) OR (${job.kind}='opportunity-digest' AND d.seller_opportunities AND EXISTS (
          SELECT FROM public.market_opportunity_digests digest
          JOIN neon_auth."user" u ON u.id=digest.user_id
          JOIN public.search_requests r ON r.id=ANY(digest.request_ids)
          WHERE digest.id=${job.source_id} AND digest.user_id::text=d.owner_id AND digest.read_at IS NULL
          AND NOT coalesce(u.banned,false)
          AND (cardinality(d.categories)=0 OR r.category=ANY(d.categories))
          AND public.market_digest_eligible(r,d.owner_id)
        )))
    `;
    if (!device || !(job.endpoint.startsWith('fcm:') || validEndpoint(job.endpoint))) {
      await sql`UPDATE public.push_queue SET attempts=4, outcome='skipped' WHERE id=${job.id}`;
      return;
    }
    if (job.endpoint.startsWith('fcm:')) {
      if (!process.env.FCM_SERVICE_ACCOUNT_JSON) return;
      try {
        if (!await wakeAndroid(job.endpoint.slice(4))) {
          await sql`DELETE FROM public.push_devices WHERE endpoint=${job.endpoint} AND owner_id=${job.owner_id}`;
          return;
        }
      } catch { console.error('Android delivery will retry'); return; }
    } else {
      try {
        if (job.kind === 'registration') {
          const count = new Intl.NumberFormat('nl-SR').format(device.total_users);
          const account = device.username ? 'Nieuw account: @' + device.username : 'Nieuw account';
          await send(job.endpoint, device.p256dh, device.auth_key, job.kind, 'registration:' + job.source_id,
            undefined, { body: account + '. Totaal: ' + count + ' accounts.', target: 'registrations' });
        } else if (job.kind === 'favorite') {
          const kind = device.favorite_kind === 'seller' ? 'favorite-seller' : 'favorite-listing';
          await send(job.endpoint, device.p256dh, device.auth_key, kind, 'favorite:' + job.source_id,
            device.favorite_listing, { body: labels[kind], target: 'listing' });
        } else if (job.kind === 'opportunity-digest') {
          await send(job.endpoint, device.p256dh, device.auth_key, job.kind, 'opportunity-digest:' + job.source_id,
            undefined, { body: 'Je dagoverzicht met nieuwe verkoopkansen staat klaar.', target: 'opportunities' });
        } else if (job.kind === 'pickup') {
          await send(job.endpoint, device.p256dh, device.auth_key, device.pickup_kind, 'pickup:' + job.source_id,
            device.pickup_thread, { body: labels[device.pickup_kind], target: 'orders' });
        } else {
          await send(job.endpoint, device.p256dh, device.auth_key, job.kind === 'chat' ? device.event_type : job.kind, job.id, device.conversation_id);
        }
      } catch (error) {
        if (error instanceof webpush.WebPushError && [404, 410].includes(error.statusCode)) {
          await sql`DELETE FROM public.push_devices WHERE endpoint = ${job.endpoint} AND owner_id = ${job.owner_id}`;
          return;
        }
        console.error(job.kind === 'registration' ? 'Registration web push will retry' : 'Push delivery will retry',
          error instanceof webpush.WebPushError ? error.statusCode : 'connection');
        return;
      }
    }
    await sql`UPDATE public.push_queue SET delivered_at = now(), outcome = 'accepted' WHERE id = ${job.id}`;
  }));
}

export function flushPush(sql: Sql) {
  if (config()) waitUntil(drainPushQueue(sql).catch(() => console.error('Push queue unavailable')));
}

export async function pushCron(request: Request, sql: Sql) {
  const expected = process.env.CRON_SECRET;
  const header = request.headers.get('authorization') ?? '';
  const value = Buffer.from('Bearer ' + expected);
  const actual = Buffer.from(header);
  if (!expected || !config() || actual.length !== value.length || !timingSafeEqual(actual, value)) {
    return json({ message: 'Niet toegestaan.' }, 401);
  }
  if (request.method !== 'GET') return json({ message: 'Ongeldige aanvraag.' }, 405);
  await sql`DELETE FROM public.account_throttle WHERE latest < now() - interval '1 day'`;
  await cleanPhotos(sql).catch(() => console.error("Photo cleanup will retry"));
  try {
    await recoverRegistrations(sql);
  } catch { console.error('Admin registration recovery will retry'); }
  for (let batch = 0; batch < 4; batch++) await drainPushQueue(sql);
  await sql`DELETE FROM public.push_queue WHERE created_at < now() - interval '14 days'`;
  return json({ ok: true });
}

export async function pushSettings(request: Request, sql: Sql) {
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in om pushmeldingen in te stellen.' }, 401);
  const details = config();
  const registrationAccess = await isRegistrationAdmin(sql, user.id);
  if (request.method === 'GET') return json({
    publicKey: details?.publicKey ?? null,
    registrationAccess,
    registrationEmail: registrationAccess && sukufeniMailConfigured(),
  });
  if (request.method !== 'POST') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const body = await request.json().catch(() => null);
  if (body?.operation==='android') {
    const {token,chats,matches,opportunities,owner}=body;
    if (owner!==user.id || typeof token!=='string' || !/^[A-Za-z0-9_:-]{60,1024}$/.test(token)
        || ![chats,matches,opportunities].every(v=>typeof v==='boolean')) return json({},400);
    const address='fcm:'+token;
    if (!chats&&!matches&&!opportunities) {
      await sql`DELETE FROM public.push_devices WHERE endpoint=${address} AND owner_id=${user.id}`;
      return json({enabled:false});
    }
    await sql`INSERT INTO public.push_devices(endpoint,owner_id,p256dh,auth_key,chat_alerts,buyer_matches,seller_opportunities)
      VALUES(${address},${user.id},'','',${chats},${matches},${opportunities})
      ON CONFLICT(endpoint) DO UPDATE SET owner_id=EXCLUDED.owner_id,chat_alerts=EXCLUDED.chat_alerts,
      buyer_matches=EXCLUDED.buyer_matches,seller_opportunities=EXCLUDED.seller_opportunities,updated_at=now()`;
    return json({enabled:!!process.env.FCM_SERVICE_ACCOUNT_JSON});
  }
  const endpoint = body?.endpoint;
  if (!validEndpoint(endpoint)) return json({ message: 'Dit apparaat heeft geen ondersteunde pushverbinding.' }, 400);

  if (body.operation === 'disable') {
    await sql`DELETE FROM public.push_devices WHERE endpoint = ${endpoint} AND owner_id = ${user.id}`;
    return json({ enabled: false });
  }
  if (body.operation === 'status' || body.operation === 'test' || body.operation === 'test-registration') {
    const [device] = await sql`SELECT p256dh, auth_key, chat_alerts, buyer_matches, seller_opportunities, categories, registration_alerts, favorite_alerts
      FROM public.push_devices WHERE endpoint = ${endpoint} AND owner_id = ${user.id}`;
    if (body.operation === 'status') {
      if (device?.registration_alerts && registrationAccess) flushPush(sql);
      return json(device ? {
        enabled: true, chatAlerts: device.chat_alerts, buyerMatches: device.buyer_matches,
        sellerOpportunities: device.seller_opportunities, categories: device.categories,
        registrationAlerts: registrationAccess && device.registration_alerts,
        favoriteAlerts: device.favorite_alerts,
      } : { enabled: false });
    }
    if (body.operation === 'test-registration' && !registrationAccess) return json({ message: 'Je hebt geen toegang tot deze melding.' }, 403);
    if (body.operation === 'test-registration' && device && !device.registration_alerts)
      return json({ message: 'Vink Nieuwe aanmeldingen aan en sla je voorkeuren op.' }, 409);
    if (!details) return json({ message: 'Pushmeldingen zijn tijdelijk niet beschikbaar.' }, 503);
    if (!device) return json({ code: 'PUSH_DEVICE_MISSING', message: 'Schakel pushmeldingen eerst in.' }, 409);
    const [allowed] = await sql`
      UPDATE public.push_devices SET last_test_at = now()
      WHERE endpoint = ${endpoint} AND owner_id = ${user.id}
        AND (last_test_at IS NULL OR last_test_at < now() - interval '30 seconds')
      RETURNING endpoint
    `;
    if (!allowed) return json({ message: 'Wacht 30 seconden tussen testmeldingen.' }, 429);
    try {
      const testRegistration = body.operation === 'test-registration';
      await send(endpoint, device.p256dh, device.auth_key, 'test', testRegistration ? 'registration-test' : 'baiseri-test',
        undefined, testRegistration ? { body: 'Testmelding voor nieuwe aanmeldingen.', target: 'registrations' } : undefined);
      return json({ accepted: true });
    } catch (error) {
      if (error instanceof webpush.WebPushError && [404, 410].includes(error.statusCode)) {
        await sql`DELETE FROM public.push_devices WHERE endpoint = ${endpoint} AND owner_id = ${user.id}`;
        return json({ code: 'PUSH_DEVICE_EXPIRED', message: 'Je pushverbinding is verlopen.' }, 409);
      }
      console.warn('Web push test rejected', error instanceof webpush.WebPushError ? error.statusCode : 'connection');
      return json({ message: 'De pushdienst accepteerde de testmelding niet. Probeer opnieuw.' }, 502);
    }
  }

  const { keys, chatAlerts=false, buyerMatches, sellerOpportunities, categoryKeys, registrationAlerts, favoriteAlerts } = body;
  const wantsRegistrations = registrationAccess && registrationAlerts !== false;
  if (body.operation !== 'enable' || !details || typeof buyerMatches !== 'boolean' || typeof sellerOpportunities !== 'boolean' ||
      (registrationAlerts !== undefined && typeof registrationAlerts !== 'boolean') ||
      (favoriteAlerts !== undefined && typeof favoriteAlerts !== 'boolean') ||
      typeof chatAlerts !== 'boolean' || (!chatAlerts && !buyerMatches && !sellerOpportunities && !wantsRegistrations && !favoriteAlerts) || !Array.isArray(categoryKeys) || categoryKeys.length > Object.keys(categories).length ||
      categoryKeys.some(key => typeof key !== 'string' || !Object.hasOwn(categories, key)) ||
      typeof keys?.p256dh !== 'string' || !/^B[A-Za-z0-9_-]{86}$/.test(keys.p256dh) ||
      typeof keys?.auth !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(keys.auth)) {
    return json({ message: 'Controleer je meldingsvoorkeuren en probeer opnieuw.' }, 400);
  }
  const [saved] = await sql`
    INSERT INTO public.push_devices AS d (endpoint, owner_id, p256dh, auth_key, chat_alerts, buyer_matches, seller_opportunities, categories, registration_alerts,favorite_alerts)
    VALUES (${endpoint}, ${user.id}, ${keys.p256dh}, ${keys.auth}, ${chatAlerts}, ${buyerMatches}, ${sellerOpportunities}, ${[...new Set(categoryKeys)]}::text[], ${wantsRegistrations}, ${favoriteAlerts ?? false})
    ON CONFLICT (endpoint) DO UPDATE SET owner_id = EXCLUDED.owner_id, p256dh = EXCLUDED.p256dh, auth_key = EXCLUDED.auth_key,
      chat_alerts = EXCLUDED.chat_alerts, buyer_matches = EXCLUDED.buyer_matches, seller_opportunities = EXCLUDED.seller_opportunities, categories = EXCLUDED.categories,
      registration_alerts = CASE WHEN ${registrationAccess && registrationAlerts === undefined} AND d.owner_id=EXCLUDED.owner_id
        THEN d.registration_alerts ELSE EXCLUDED.registration_alerts END,
      favorite_alerts = CASE WHEN ${favoriteAlerts === undefined} AND d.owner_id=EXCLUDED.owner_id
        THEN d.favorite_alerts ELSE EXCLUDED.favorite_alerts END,
      updated_at = now()
    RETURNING registration_alerts
  `;
  if (saved.registration_alerts) {
    await sql`SELECT public.queue_registration_push(NULL,${endpoint})`;
    flushPush(sql);
  }
  return json({ enabled: true });
}
