import { isSellerModule } from '../src/sellerModules.js';
import { raffleCode } from '../src/raffle.js';
import { handleModuleRequest, pendingSellerModules } from './seller-modules.js';
import { waitUntil } from '@vercel/functions';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';
import { markRegistrationsRead, registrationPage } from './admin-registrations.js';
import { siteTraffic, storeTraffic } from './site-traffic.js';
import { manualCmeRate, saveCmeRate } from './exchange-rate.js';
import { cleanPhotos } from './accounts.js';
import { accountNotificationStatus } from './admin-notification-status.js';
import { addAdminWork, adminWork, managementRole, setSupportRole } from './admin-work.js';
import { isReminderKind } from '../src/adminReminders.js';
import { verificationReminder } from './verification-reminders.js';

type Sql = NeonQueryFunction<false, false>;
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const fail = (message: string, status: number) => respond({ message }, status);

async function listingSummary(sql: Sql, owner: string) {
  const [metrics] = await sql`
    SELECT count(*) FILTER (WHERE status='active')::int AS active,
           count(*) FILTER (WHERE status='sold')::int AS sold,
           count(*) FILTER (WHERE status='paused')::int AS paused,
           count(*)::int AS total, coalesce(sum(view_count),0)::float8 AS views
    FROM public.listings WHERE owner_id=${owner} AND status<>'removed' AND NOT is_example
  `;
  return metrics;
}

export async function profileDashboard(request: Request, sql: Sql) {
  if (request.method !== 'GET') return fail('Ongeldige aanvraag.', 405);
  const user = await currentUser(request);
  if (!user) return fail('Log in om je profiel te bekijken.', 401);
  const [metrics, listings, roles] = await Promise.all([
    listingSummary(sql, user.id),
    sql`SELECT id, title, status, price, currency, price_mode, view_count FROM public.listings
         WHERE owner_id=${user.id} AND status<>'removed' AND NOT is_example
         ORDER BY created_at DESC, id DESC LIMIT 4`,
    managementRole(sql, user.id),
  ]);
  return respond({ metrics, listings, admin: !!roles });
}

export async function adminDashboard(request: Request, url: URL, sql: Sql) {
  const user = await currentUser(request);
  if (!user) return fail('Log eerst in.', 401);
  const role = await managementRole(sql, user.id);
  if (request.method === 'GET' && url.searchParams.get('access') === '1') return respond({ allowed: !!role, role });
  if (!role) return fail('Je hebt geen toegang tot het beheerdashboard.', 403);

  if (request.method === 'POST') {
    const input = await request.json().catch(() => null);
    if (input?.action === 'send-verification-reminder') {
      if (typeof input.id !== 'string' || !uuid.test(input.id) ||
          typeof input.contentKey !== 'string' || !/^[a-f0-9]{64}$/.test(input.contentKey))
        return fail('Open eerst het voorbeeld van de herinnering.', 400);
      const kind = input.kind ?? 'verification';
      if (!isReminderKind(kind)) return fail('Kies een herinnering.', 400);
      return verificationReminder(sql, input.id, user.id, kind, input.contentKey);
    }
    if (input?.action === 'save-work') {
      const summary = typeof input.summary === 'string' ? input.summary.trim() : '';
      if (!['website', 'issue', 'customer'].includes(input?.kind) || !summary || summary.length > 500 ||
          (input.minutes !== undefined && (!Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > 720)) ||
          typeof input.id !== 'string' || !uuid.test(input.id))
        return fail('Kies een taaktype en geef het resultaat op.', 400);
      return await addAdminWork(sql, user.id, input.kind, summary, input.id, input.minutes)
        ? respond({ ok: true }) : fail('Werkregistratie opslaan is niet gelukt.', 409);
    }
    if (input?.action === 'set-support-role') {
      if (role !== 'owner') return fail('Alleen de superbeheerder kan rollen wijzigen.', 403);
      if (typeof input.id !== 'string' || !uuid.test(input.id) || typeof input.grant !== 'boolean')
        return fail('Kies een gebruiker en rol.', 400);
      return await setSupportRole(sql, user.id, input.id, input.grant)
        ? respond({ ok: true }) : fail('Kies een bevestigd account dat niet geblokkeerd is.', 409);
    }
    if (input?.action === 'save-cme-rate') {
      if (role !== 'owner') return fail('Alleen de superbeheerder kan de koers aanpassen.', 403);
      const rate = manualCmeRate(input.usd, input.eur, input.observed);
      if (!rate) return fail('Controleer beide verkoopkoersen en het tijdstip van CME.', 400);
      if (!await saveCmeRate(sql, rate)) return fail('Er staat al een nieuwere CME-koers online.', 409);
      return respond({ rate });
    }
    if (input?.action === 'review-seller-module') {
      if (typeof input.id !== 'string' || !uuid.test(input.id) || !isSellerModule(input.module) ||
        (input.kind !== 'viewed' && input.kind !== 'approved' && input.kind !== 'declined')) {
        return fail('Ongeldige moduleaanvraag.', 400);
      }
      await handleModuleRequest(sql, user.id, input.id, input.module, input.kind);
      return respond(await pendingSellerModules(sql));
    }
    if (input?.action === 'read-registrations') {
      const ids: unknown = input.ids;
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 20 || !ids.every(id => typeof id === 'string' && uuid.test(id))) {
        return fail('Ongeldige registratiemeldingen.', 400);
      }
      await markRegistrationsRead(sql, user.id, ids);
      return respond({ ok: true });
    }
    if (role !== 'owner') return fail('Alleen de superbeheerder kan deze accountactie uitvoeren.', 403);
    if (typeof input?.id !== 'string' || !uuid.test(input.id) ||
      !['block','unblock','set-extra','delete'].includes(input.action) ||
      (input.action === 'delete' && input.confirm !== 'VERWIJDEREN') ||
      (input.pauseListings !== undefined && (input.action !== 'block' || typeof input.pauseListings !== 'boolean')) ||
      (input.action === 'set-extra' && (!Number.isInteger(input.extra) || input.extra < 0 || input.extra > 1000000)))
      return fail('Controleer de gekozen actie en de ingevulde gegevens.', 400);
    const [result] = await sql`WITH account_change AS MATERIALIZED (
      SELECT public.market_admin_change(${user.id}::uuid,${input.id}::uuid,
        ${input.action},${input.action === 'set-extra' ? input.extra : null}::integer) AS status
    ), paused AS (
      UPDATE public.listings SET status='paused'
      WHERE owner_id=${input.id} AND status='active' AND NOT is_example
        AND ${input.pauseListings === true} AND (SELECT status FROM account_change)='ok'
      RETURNING id
    ) SELECT status, (SELECT count(*)::int FROM paused) AS "pausedCount",
      CASE WHEN status='ok' AND ${input.action} IN ('block','unblock','delete')
      THEN public.market_raffle_capture(${raffleCode},${input.id}::uuid) END AS raffle_refresh FROM account_change`;
    if (result.status === 'missing') return fail('Dit account bestaat niet meer.', 404);
    if (result.status !== 'ok') return fail('Deze actie is niet toegestaan voor dit account.', 403);
    if (input.action === 'delete') waitUntil(cleanPhotos(sql).catch(() => console.error('Photo cleanup queued for retry')));
    return respond({ ok: true, pausedCount: result.pausedCount });
  }

  if (request.method !== 'GET') return fail('Ongeldige aanvraag.', 405);
  if (url.searchParams.get('section') === 'site-traffic') {
    return respond(await siteTraffic(sql, url.searchParams.get('days') === '30' ? 30 : 7));
  }
  const id = url.searchParams.get('id');
  const page = Math.min(100000, Math.max(0, Number.parseInt(url.searchParams.get('page') ?? '',10) || 0));
  if (url.searchParams.get('section') === 'verification-reminder') {
    const kind = url.searchParams.get('kind') ?? 'verification';
    if (!isReminderKind(kind)) return fail('Kies een herinnering.', 400);
    return id && uuid.test(id) ? verificationReminder(sql, id, user.id, kind) : fail('Account niet gevonden.', 404);
  }
  if (url.searchParams.get('section') === 'work') {
    const interval = url.searchParams.get('days');
    const days = interval === '7' ? 7 : interval === '90' ? 90 : 30;
    return respond(await adminWork(sql, user.id, role !== 'owner', days, page));
  }
  if (url.searchParams.get('section') === 'seller-modules') return respond(await pendingSellerModules(sql));
  if (url.searchParams.get('section') === 'registrations') return respond(await registrationPage(sql, user.id, page));
  if (url.searchParams.get('section') === 'reminder-history') {
    if (!id || !uuid.test(id)) return fail('Account niet gevonden.', 404);
    const rows = await sql`SELECT id,kind,actor_name,sent_at FROM public.market_reminder_history
      WHERE user_id=${id}::uuid ORDER BY sent_at DESC,id DESC LIMIT 21 OFFSET ${page*20}`;
    return respond({ items: rows.slice(0,20), more: rows.length > 20 });
  }
  if (url.searchParams.get('section') === 'notification-status') {
    if (!id || !uuid.test(id)) return fail('Account niet gevonden.', 404);
    const status = await accountNotificationStatus(sql, id);
    return status ? respond(status) : fail('Account niet gevonden.', 404);
  }
  if (id !== null) {
    if (!uuid.test(id)) return fail('Account niet gevonden.', 404);
    const [account] = await sql`
      SELECT u.id, u.name, u.email, u."emailVerified" AS verified,
      public.market_has_regular_push(u.id::text) AS "hasPushDevice",
      (appearance.avatar_path IS NOT NULL) AS "hasPhoto", coalesce(profile.confirmed_name=u.name,false) AS "nameConfirmed", coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires">now()),false) AS blocked,
        u."createdAt" AS registered, (a.user_id IS NOT NULL OR staff.user_id IS NOT NULL) AS admin,
        (SELECT public_name.username FROM public.market_public_names public_name WHERE public_name.owner_id=u.id::text) AS username,
        EXISTS (SELECT FROM public.market_adult_attestations age WHERE age.user_id=u.id) AS "adultConfirmed",
        staff.user_id IS NOT NULL AS "supportAdmin", a.user_id IS NOT NULL AS "superAdmin", coalesce(c.extra,0) AS extra, s.capacity, r.reminder,
        EXISTS (SELECT 1 FROM public.market_business_profiles b WHERE b.user_id=u.id) AS business
      FROM neon_auth."user" u LEFT JOIN public.market_admins a ON a.user_id=u.id
      LEFT JOIN public.market_support_admins staff ON staff.user_id=u.id
      LEFT JOIN public.market_profile_appearance appearance ON appearance.user_id=u.id
      LEFT JOIN public.market_profiles profile ON profile.owner_id=u.id::text
      LEFT JOIN public.seller_capacity c ON c.owner_id=u.id::text
      LEFT JOIN public.market_verification_reminder_status r ON r.user_id=u.id
      CROSS JOIN LATERAL public.seller_slots(u.id::text) s WHERE u.id=${id}::uuid
    `;
    if (!account) return fail('Account niet gevonden.', 404);
    const [metrics, listings, traffic] = await Promise.all([
      listingSummary(sql,id),
      sql`SELECT id,title,description,status,price,currency,price_mode,district,view_count,is_example,category,condition,payment,seller_note FROM public.listings
           WHERE owner_id=${id} AND status<>'removed'
           ORDER BY created_at DESC,id DESC LIMIT 21 OFFSET ${page*20}`,
      storeTraffic(sql, id),
    ]);
    return respond({ account, metrics, traffic, listings: listings.slice(0,20), more: listings.length > 20 });
  }

  const filter = url.searchParams.get('filter') ?? 'all';
  const sort = url.searchParams.get('sort') ?? 'default';
  const query = (url.searchParams.get('q') ?? '').trim().slice(0,100);
  const [stats, accounts] = await Promise.all([
    sql`SELECT (SELECT count(*)::int FROM neon_auth."user") AS users,
      (SELECT count(*)::int FROM neon_auth."user" WHERE banned AND ("banExpires" IS NULL OR "banExpires">now())) AS blocked,
      (SELECT count(*)::int FROM neon_auth."user" WHERE "emailVerified") AS verified,
      (SELECT count(*)::int FROM public.listings WHERE status='active' AND NOT is_example) AS active,
      (SELECT count(*)::int FROM public.listings WHERE status='sold' AND NOT is_example) AS sold,
      (SELECT coalesce(sum(view_count),0)::float8 FROM public.listings WHERE status<>'removed' AND NOT is_example) AS views`,
    sql`SELECT u.id,u.name,u.email,u."emailVerified" AS verified,
      public.market_has_regular_push(u.id::text) AS "hasPushDevice",
      (appearance.avatar_path IS NOT NULL) AS "hasPhoto", coalesce(profile.confirmed_name=u.name,false) AS "nameConfirmed",
      coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires">now()),false) AS blocked,
      (a.user_id IS NOT NULL OR staff.user_id IS NOT NULL) AS admin, r.reminder,
      ads.active AS "activeListings", ads.total AS "totalListings"
      FROM neon_auth."user" u LEFT JOIN public.market_admins a ON a.user_id=u.id
      LEFT JOIN public.market_support_admins staff ON staff.user_id=u.id
      LEFT JOIN public.market_profile_appearance appearance ON appearance.user_id=u.id
      LEFT JOIN public.market_profiles profile ON profile.owner_id=u.id::text
      LEFT JOIN public.market_verification_reminder_status r ON r.user_id=u.id
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS total,count(*) FILTER (WHERE status='active')::int AS active
        FROM public.listings WHERE owner_id=u.id::text AND NOT is_example AND status<>'removed'
      ) ads
      WHERE (strpos(lower(concat_ws(' ',u.name,u.email)),lower(${query}))>0 OR ${query}='')
        AND CASE ${filter}::text
          WHEN 'blocked' THEN u.banned AND (u."banExpires" IS NULL OR u."banExpires">now())
          WHEN 'verified' THEN u."emailVerified"
          WHEN 'unverified' THEN NOT u."emailVerified"
          WHEN 'no-photo' THEN appearance.avatar_path IS NULL
          WHEN 'incomplete-name' THEN u.name !~ '[[:alpha:]][^[:space:]]*[[:space:]]+[^[:space:]]*[[:alpha:]]'
          WHEN 'no-push' THEN NOT public.market_has_regular_push(u.id::text)
          WHEN 'unconfirmed-name' THEN NOT coalesce(profile.confirmed_name=u.name,false)
          WHEN 'admin' THEN (a.user_id IS NOT NULL OR staff.user_id IS NOT NULL)
          ELSE true END
      ORDER BY CASE WHEN ${sort}::text='default' THEN (a.user_id IS NOT NULL OR staff.user_id IS NOT NULL) END DESC,
        CASE WHEN ${sort}::text='name' THEN lower(u.name) END,
        CASE WHEN ${sort}::text='old' THEN u."createdAt" END,
        u."createdAt" DESC,u.id LIMIT 21 OFFSET ${page*20}`,
  ]);
  return respond({ stats: stats[0], accounts: accounts.slice(0,20), more: accounts.length > 20 });
}
