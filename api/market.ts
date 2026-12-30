import { support } from '../server/support.js';
import { declareAdult, requireAdult } from '../server/market-rules.js';
import { prohibitedAdultOfferMessage, prohibitedTradeMessage } from '../src/marketRules.js';
import { managementRole } from '../server/admin-work.js';
import { sellerPos } from '../server/pos.js';
import { pickupOrders } from '../server/pickup.js';
import { raffleMedia } from '../src/raffle-media.js';
import { siteCopyRequest } from '../server/site-copy.js';
import { moduleNotifications, sellerModuleRequests } from '../server/seller-modules.js';
import { exchangeRateResponse } from '../server/exchange-rate.js';
import { isCurrency } from '../src/currency.js';
import { storefrontCategories } from '../server/storefront-categories.js';
import { storefrontCategoryId } from '../src/marketplace.js';
import { serviceArtwork } from '../src/serviceArtwork.js';
import { profileAppearance, profilePhoto } from '../server/profile-appearance.js';
import { businessDirectory, publicProfile } from '../server/business-profiles.js';
import { photoMarket } from '../server/photo-market.js';
import { recentSiteTraffic, recordSiteView } from '../server/site-traffic.js';
import { adminDashboard, profileDashboard } from '../server/admin-dashboard.js';
import { appRelease } from '../src/appRelease.js';
import { reports } from '../server/reports.js';
import { createHash } from 'node:crypto';
import { accounts } from '../server/accounts.js';
import { verification } from '../server/verification.js';
import { capacity, full } from '../server/capacity.js';
import { moderation } from '../server/moderation.js';
import { recordListingView } from '../server/engagement.js';
import { listingWithSeller, sellerCardFields, sellerJoins } from '../server/listing-names.js';
import { alerts } from '../server/alerts.js';
import { chat } from '../server/chat.js';
import { profile } from '../server/profile.js';
import { recordRegistration } from '../server/admin-registrations.js';
import { flushRegistrationNotifications } from '../server/registration-notifications.js';
import { flushMarketplaceEmail, marketplaceEmailSettings } from '../server/marketplace-email.js';
import { referralRequest } from '../server/referrals.js';
import { flushPush, pushSettings } from '../server/push.js';
import { neon } from '@neondatabase/serverless';
import { del, get, put } from '@vercel/blob';
import { isMarketPhoto, marketPhotoImage } from '../server/market-image.js';
import { auth, currentUser } from '../server/auth.js';
import { opportunityDigest } from '../server/opportunity-digest.js';
import { opportunities } from '../server/opportunities.js';
import { notifications } from '../server/notifications.js';
import { searchRequests } from '../server/search-requests.js';
import { discovery } from '../server/discovery.js';
import { saved } from '../server/saved.js';
import { categories, conditions, districts, listingHasCondition, payments } from '../src/catalog.js';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const publicListingJson = (data: unknown) => Response.json(data, {
  headers: { 'cache-control': 'no-store', 'x-baiseri-offline': 'public' },
});
const fail = (message: string, status: number) => json({ message }, status);
const database = () => neon(process.env.DATABASE_URL!);

const examplePhoto = (path: string) => /^example-photos\/([a-z]+)\/[a-f0-9-]+\.webp$/.exec(path)?.[1];

async function saveListing(request: Request, editing: boolean) {
  const user = await currentUser(request);
  if (!user) return fail('Log in om je advertentie op te slaan.', 401);
  const sql = database();
  const underageGate = await requireAdult(sql, user.id);
  if (underageGate) return underageGate;
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) return fail('Ongeldig formulier.', 415);
  const form = await request.formData();
  const value = (key: string) => String(form.get(key) ?? '').trim();
  const id = value('id');
  const title = value('title');
  const category = value('category');
  const subcategory = value('subcategory');
  const service = category === 'Diensten';
  const priceMode = value('price_mode') || 'fixed';
  const hasCurrency = form.has('currency');
  const currency = hasCurrency ? value('currency') : 'SRD';
  const price = priceMode === 'quote' ? null : value('price').replace(',', '.');
  const hasCondition = listingHasCondition(category);
  const condition = hasCondition ? value('condition') : 'Niet van toepassing';
  const district = value('district');
  const payment = value('payment');
  if (!uuid.test(id) || title.length < 2 || title.length > 100 || !Object.hasOwn(categories, category) || !isCurrency(currency) ||
    (categories[category].length ? !categories[category].includes(subcategory) : subcategory !== '') ||
    !(service ? ['fixed', 'from', 'quote'] : ['fixed']).includes(priceMode) ||
    (price !== null && (!/^\d{1,9}(\.\d{1,2})?$/.test(price) || Number(price) <= 0)) ||
    (hasCondition && !conditions.includes(condition)) || !districts.includes(district) ||
    ((!service || payment) && !payments.includes(payment))) {
    return fail('Controleer de naam, categorie, prijs en overige gegevens.', 400);
  }
  const storefrontCategory = value('storefront_category_id') || null;
  if (storefrontCategory && (!service || !storefrontCategoryId.test(storefrontCategory))) {
    return fail('Kies een geldige categorie op je profiel.', 400);
  }
  const ownerId = user.id;
  const posItem = editing ? '' : value('pos_item');
  const posRevision = value('pos_revision');
  if (posItem && (!uuid.test(posItem) || service || priceMode !== 'fixed' || Number(price) > 999999.99 ||
    !/^\d{1,10}$/.test(posRevision) || Number(posRevision) > 2147483646))
    return fail('Controleer het gekoppelde kassa-artikel en de vaste prijs.',400);
  const targetRequest = editing ? '' : value('targetRequest');
  if (targetRequest && !uuid.test(targetRequest)) return fail('Zoekvraag niet gevonden.', 400);
  const description = form.has('description') ? value('description').replace(/\r\n?/g, '\n') : null;
  const sellerNote = !service && form.has('seller_note') ? value('seller_note').replace(/\r\n?/g, '\n') : null;
  if (sellerNote && sellerNote.length > 1000) return fail('Gebruik maximaal 1000 tekens voor de notitie.', 400);
  if (description && description.length > 1000) return fail('Gebruik maximaal 1000 tekens voor extra details.', 400);

  if (storefrontCategory) {
    const [owned] = await sql`SELECT 1 FROM public.market_service_categories
      WHERE user_id = ${ownerId}::uuid AND id = ${storefrontCategory}::uuid`;
    if (!owned) return fail('Kies een dienstcategorie uit je eigen profiel.', 400);
  }
  const [existing] = await sql`SELECT owner_id, photo_path, status, currency, description, seller_note FROM public.listings WHERE id = ${id}`;
  if (editing && (existing?.owner_id !== user.id || existing.status === 'removed')) {
    return fail('Advertentie niet gevonden.', 404);
  }
  if (editing && !hasCurrency && existing && existing.currency !== 'SRD') return fail('Vernieuw SukuFeni om de valuta van deze advertentie te behouden.', 409);
  if (!editing && existing) {
    return existing.owner_id === user.id && existing.status !== 'removed' ? json({ id }) : fail('Advertentie niet gevonden.', 404);
  }

  const content = [title, description ?? existing?.description ?? '', service ? '' : sellerNote ?? existing?.seller_note ?? ''].join(' ');
  const [restricted] = await sql`SELECT public.market_prohibited_adult_text(${content}) AS adult,
    public.market_prohibited_trade_text(${content}) AS goods`;
  if (restricted.adult) return fail(prohibitedAdultOfferMessage, 422);
  if (restricted.goods) return fail(prohibitedTradeMessage, 422);

  const targetMatches = targetRequest ? sql`EXISTS (
    SELECT FROM public.search_requests r
    WHERE r.id=${targetRequest}::uuid AND public.safe_market_query(r.query)
      AND NOT public.market_chat_blocked(r.owner_id,${ownerId})
      AND public.matches_search_request(r,jsonb_populate_record(NULL::public.listings,${JSON.stringify({
        owner_id: ownerId, title, category, subcategory, district, description, status:'active', is_example:false,
      })}::jsonb))
  )` : sql`true`;
  const targetError = 'Dit aanbod past niet meer bij de zoekvraag. Controleer de titel, categorie en het district.';
  if (targetRequest) {
    const [match] = await sql`SELECT 1 WHERE ${targetMatches}`;
    if (!match) return fail(targetError,409);
  }
  if (!editing) {
    const [slots] = await sql`SELECT * FROM public.seller_slots(${user.id})`;
    if (slots.used >= slots.capacity) return full();
  }

  let digest: string | null = null;
  async function updateListing(photoPath: string | null) {
    const [updated] = await sql`
      UPDATE public.listings SET title = ${title}, category = ${category}, subcategory = ${subcategory},
        price = ${price}, currency = ${currency}, price_mode = ${priceMode}, negotiable = ${value('negotiable') === 'on'}, condition = ${condition},
        district = ${district}, payment = ${payment}, description = COALESCE(${description}, description),
        seller_note = CASE WHEN ${service} THEN '' ELSE COALESCE(${sellerNote}, seller_note) END,
        storefront_category_id = CASE WHEN ${service} AND NOT ${form.has('storefront_category_id')}
          THEN storefront_category_id ELSE ${storefrontCategory}::uuid END,
        photo_digest = COALESCE(${digest}, photo_digest), photo_path = COALESCE(${photoPath}, photo_path)
      WHERE id = ${id} AND owner_id = ${ownerId} AND status <> 'removed'
        AND (${hasCurrency} OR currency = 'SRD')
        AND (${photoPath}::text IS NULL OR photo_path = ${existing?.photo_path ?? null})
      RETURNING id
    `;
    return updated;
  }

  function insertListing(photoPath: string) {
    return sql`
      INSERT INTO public.listings (id, owner_id, title, category, subcategory, price, currency, price_mode, negotiable, condition, district, payment, photo_path, photo_digest, description, seller_note, storefront_category_id)
      SELECT ${id}::uuid, ${ownerId}, ${title}, ${category}, ${subcategory}, ${price}::numeric, ${currency}, ${priceMode}, ${value('negotiable') === 'on'}::boolean, ${condition}, ${district}, ${payment}, ${photoPath}, ${digest}, COALESCE(${description}::text, ''), COALESCE(${sellerNote}::text, ''), ${storefrontCategory}::uuid
      WHERE ${targetMatches}
      ON CONFLICT (id) DO NOTHING RETURNING id
    `;
  }

  async function publishListing(photoPath: string) {
    if (!posItem) return insertListing(photoPath);
    const [, inserted] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${ownerId}::text,4510))`,
      insertListing(photoPath),
      sql`SELECT public.market_publish_stock_link(${ownerId}::uuid,${posItem}::uuid,${id}::uuid,${posRevision}::integer)
        WHERE NOT EXISTS (SELECT FROM public.market_pos_items WHERE id=${posItem}::uuid AND owner_id=${ownerId}::uuid AND source_listing_id=${id}::uuid)`,
    ]);
    return inserted;
  }

  const photo = form.get('photo');
  if (editing && photo === null) {
    const updated = await updateListing(null);
    return updated ? json(updated) : fail('Advertentie niet gevonden.', 404);
  }
  if (service && !editing && photo === null) {
    const [inserted] = await insertListing(`service-no-photo/${id}`);
    if (inserted) return json({ id }, 201);
    const [winner] = await sql`SELECT owner_id FROM public.listings WHERE id = ${id}`;
    return winner?.owner_id === ownerId ? json({ id })
      : targetRequest ? fail(targetError, 409) : fail('Advertentie niet gevonden.', 404);
  }
  if (!isMarketPhoto(photo)) {
    return fail('Kies een JPG-, PNG- of WebP-foto van maximaal 2,5 MB.', 400);
  }
  let image: Buffer;
  try {
    image = await marketPhotoImage(photo);
  } catch {
    return fail('Deze foto kan niet worden geopend. Kies een andere foto.', 400);
  }

  digest = createHash('sha256').update(image).digest('hex');
  const [duplicate]=await sql`SELECT 1 FROM public.listings WHERE owner_id=${user.id} AND id<>${id}
    AND status='active' AND photo_digest=${digest} AND lower(btrim(title))=lower(${title})`;
  if (duplicate) return fail('Deze foto en titel staan al online. Bewerk je bestaande advertentie.',409);
  const blob = await put(`listings/${id}.webp`, image, { access: 'private', addRandomSuffix: true, contentType: 'image/webp' });
  if (editing) {
    // Keep both blobs if the database outcome is unknown. Either may still be referenced.
    const updated = await updateListing(blob.pathname).catch(async error => {
      if (error?.code==='23505' || error?.code==='PBA03' || error?.code==='PBA07' || error?.code==='PBA08' || error?.constraint==='listing_storefront_category_owner') await del(blob.pathname).catch(()=>{});
      throw error;
    });
    if (!updated) {
      await del(blob.pathname).catch(() => console.error('Unused photo cleanup failed'));
      return fail('Deze advertentie is intussen gewijzigd. Open ze opnieuw en probeer nog eens.', 409);
    }
    if (existing.photo_path.startsWith('listings/')) {
      await del(existing.photo_path).catch(() => console.error('Previous photo cleanup failed'));
    }
    return json(updated);
  }
  try {
    const inserted = await publishListing(blob.pathname);
    if (inserted.length) return json({ id }, 201);
    await del(blob.pathname).catch(() => console.error('Duplicate photo cleanup failed'));
    const [winner] = await sql`SELECT owner_id FROM public.listings WHERE id = ${id}`;
    return winner?.owner_id === user.id ? json({ id }) : targetRequest ? fail(targetError,409) : fail('Advertentie niet gevonden.', 404);
  } catch (error) {
    // A failed response can follow a committed insert. Check the file reference before cleanup.
    const [saved] = await sql`SELECT photo_path FROM public.listings WHERE id = ${id}`;
    if (saved?.photo_path === blob.pathname) return json({ id });
    await del(blob.pathname).catch(() => console.error('Photo cleanup failed'));
    throw error;
  }
}

async function changeStatus(request: Request) {
  const user = await currentUser(request);
  if (!user) return fail('Log in om je advertentie te beheren.', 401);
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== 'string' || !uuid.test(body.id) ||
    !['active', 'paused', 'sold', 'removed'].includes(body.status)) {
    return fail('Ongeldige advertentie of status.', 400);
  }
  const sql = database();
  if (body.status === 'active' || body.status === 'sold') {
    const underageGate = await requireAdult(sql, user.id);
    if (underageGate) return underageGate;
  }
  const [updated] = await sql`
    UPDATE public.listings SET status = ${body.status}
    WHERE id = ${body.id} AND owner_id = ${user.id}
      AND (status <> 'removed' OR ${body.status} = 'removed')
      AND (NOT is_example OR ${body.status} <> 'sold')
    RETURNING id, status
  `;
  return updated ? json(updated) : fail('Advertentie niet gevonden.', 404);
}

export default {
  async fetch(request: Request) {
    try {
      const url = new URL(request.url);
      if (request.method === 'POST' && request.headers.get('origin') !== url.origin) return fail('Ongeldige aanvraag.', 403);
      const action = url.searchParams.get('action');
      if (action === 'raffle-preview' && request.method === 'GET') return json(
        { allowed:process.env.VERCEL_ENV==='preview',mediaReady:raffleMedia });
      const campaignPreview = process.env.VERCEL_ENV === 'preview' &&
        process.env.VERCEL_GIT_COMMIT_REF === 'codex/sukufeni-kerstloting-preview';
      if (campaignPreview && action !== 'raffle') return fail('Gebruik de geïsoleerde kerstlotingpreview.',404);
      if (action === 'raffle') {
        const mode=url.searchParams.get('mode');
        if (request.method==='GET' && mode==='access') return json({allowed:false});
        if (request.method==='GET' && (!mode || mode==='summary')) return json({status:'draft'});
        return fail('De campagne is nog niet beschikbaar.',404);
      }
      if (action && ['forgot','reset-password','delete-account'].includes(action)) return await accounts(request,action,database());
      if (action === 'adult-confirmation') {
        if (request.method !== 'POST') return fail('Ongeldige aanvraag.', 405);
        const user = await currentUser(request);
        if (!user) return fail('Log eerst in.', 401);
        return await declareAdult(request, database(), user.id);
      }
      if (action === 'verification') return await verification(request, database());
      if (action === 'referrals') return await referralRequest(request, url, database());
      if (action === 'slots' || action === 'slot-requests') return await capacity(request, database(), action === 'slot-requests');
      if (action && ['session', 'register', 'login', 'logout'].includes(action)) {
        const response = await auth(request, action);
        if (action === 'register' && response.ok) {
          try {
            const { user } = await response.clone().json();
            if (typeof user?.id === 'string' && uuid.test(user.id)) {
              const sql = database();
              const event = await recordRegistration(sql, user.id);
              if (event) flushRegistrationNotifications(sql);
            }
          } catch { console.error('Admin registration notification could not be recorded'); }
        }
        return response;
      }
      if (request.method === 'POST' && (action === 'publish' || action === 'edit')) {
        const response = await saveListing(request, action === 'edit');
        if (response.ok) { const sql = database(); flushPush(sql); flushMarketplaceEmail(sql); }
        return response;
      }
      if (request.method === 'POST' && action === 'listing-view') return await recordListingView(request, database());
      if (request.method === 'POST' && action === 'report-listing') {
        const user = await currentUser(request);
        if (!user) return fail('Log in om een advertentie te melden.', 401);
        const report = await request.json().catch(() => null);
        if (typeof report?.id !== 'string' || !uuid.test(report.id) ||
          !['fraude', 'verboden', 'misleidend', 'anders'].includes(report.reason) ||
          typeof report.details !== 'string' || report.details.length > 500) return fail('Controleer je melding.', 400);
        const [target] = await database()`
          WITH target AS (
            SELECT id FROM public.listings WHERE id = ${report.id} AND status = 'active'
              AND NOT is_example AND owner_id <> ${user.id}
          ), saved AS (
            INSERT INTO public.listing_reports (listing_id, reporter_id, reason, details)
            SELECT id, ${user.id}, ${report.reason}, ${report.details.trim()} FROM target
            ON CONFLICT DO NOTHING
          )
          SELECT id FROM target
        `;
        return target ? json({ ok: true }) : fail('Advertentie niet beschikbaar.', 404);
      }
      if (action === 'user-reports') return await reports(request,database());
      if (action === 'site-copy') return await siteCopyRequest(request, url, database());
      if (action === 'site-view') return await recordSiteView(request, url, database());
      if (action === 'support') return await support(request, url, database());
      if (action === 'admin-dashboard') return await adminDashboard(request, url, database());
      if (action === 'photo-market-check') return await photoMarket(request, url, database());
      if (action === 'profile-dashboard') return await profileDashboard(request, database());
      if (action === 'moderation') return await moderation(request, url, database());
      if (action === 'alerts') {
        const sql = database();
        return await alerts(request, sql, () => flushPush(sql));
      }
      if (action === 'chat') {
        const sql = database();
        const response=await chat(request,url,sql);
        if (response.ok && request.method==='POST') { flushPush(sql); flushMarketplaceEmail(sql); }
        return response;
      }
      if (action === 'profile') return await profile(request, database());
      if (action === 'module-notices') return await moduleNotifications(request, database());
      if (action === 'pickup-orders' || action === 'seller-pos') {
        const sql = database();
        const response = action === 'pickup-orders' ? await pickupOrders(request, url, sql) : await sellerPos(request, url, sql);
        if (response.ok && request.method === 'POST') { flushPush(sql); flushMarketplaceEmail(sql); }
        return response;
      }
      if (action === 'seller-modules') return await sellerModuleRequests(request, database());
      if (action === 'storefront-categories') return await storefrontCategories(request, database());
      if (action === 'profile-appearance') return await profileAppearance(request, database());
      if (action === 'push') return await pushSettings(request, database());
      if (action === 'notification-email') return await marketplaceEmailSettings(request, database());
      if (action === 'opportunity-digest') return await opportunityDigest(request, database());
      if (action === 'opportunities') return await opportunities(request, url, database());
      if (action === 'notifications') {
        const response = await notifications(request, database());
        if (request.method === 'GET' && response.ok) flushPush(database());
        return response;
      }
      if (action === 'search-requests') {
        const sql = database();
        const response = await searchRequests(request, sql);
        if (request.method === 'POST' && response.ok) { flushPush(sql); flushMarketplaceEmail(sql); }
        return response;
      }
      if (action === 'saved' || action === 'saved-state' || action === 'feed-state' || action === 'saved-seller') {
        const sql = database();
        const response = await saved(request, url, action, sql);
        if (request.method === 'POST' && response.ok) { flushPush(sql); flushMarketplaceEmail(sql); }
        return response;
      }
      if (request.method === 'POST' && action === 'status') {
        const response = await changeStatus(request);
        if (response.ok) { const sql = database(); flushPush(sql); flushMarketplaceEmail(sql); }
        return response;
      }
      if (request.method !== 'GET') return fail('Ongeldige aanvraag.', 405);
      if (action === 'exchange-rate') return await exchangeRateResponse();
      if (action === 'app-release') return json(appRelease);
      const sql = database();
      if (action === 'business-directory') return await businessDirectory(request, url, sql);
      if (action === 'public-profile') return await publicProfile(request, url, sql);
      if (action === 'profile-photo') return await profilePhoto(request, url, sql);
      if (action === 'marketplace-stats') {
        const [[counts], traffic] = await Promise.all([sql`
          SELECT
            (SELECT count(*)::int FROM neon_auth."user") AS "registeredUsers",
            (SELECT count(*)::int FROM public.listings WHERE status = 'active' AND NOT is_example) AS "availableListings"
        `, recentSiteTraffic(sql)]);
        return Response.json({ ...counts, traffic }, {
          headers: {
            'cache-control': 'no-store',
          },
        });
      }
      if (action === 'discovery' || action === 'discovery-test-access' || action === 'discovery-history' || action === 'mine-page') {
        return await discovery(request, url, sql);
      }
      if (action === 'photo') {
        const id = url.searchParams.get('id') ?? '';
        if (!uuid.test(id)) return fail('Foto niet gevonden.', 404);
        const [row] = await sql`SELECT photo_path, category, subcategory FROM public.listings WHERE id = ${id} AND status = 'active'`;
        const user = row ? null : await currentUser(request);
        const adminPhoto = !!user && url.searchParams.get('admin') === '1' && !!await managementRole(sql, user.id);
        const [privatePhoto] = user ? await sql`
          SELECT photo_path, category, subcategory FROM public.listings WHERE id = ${id} AND (owner_id = ${user.id} OR ${adminPhoto}) AND status <> 'removed'
        ` : [];
        const photo = row ?? privatePhoto;
        if (!photo) return fail('Foto niet gevonden.', 404);
        if (photo.category === 'Diensten' && photo.photo_path.startsWith('service-no-photo/')) return new Response(null, { status: 307,
          headers: { location: serviceArtwork(photo.subcategory), 'cache-control': 'no-store' },
        });
        const key = examplePhoto(photo.photo_path);
        if (key) return new Response(null, {
          status: 307, headers: { location: `/test-photos/${key}.webp`, 'cache-control': 'no-store' },
        });
        const blob = await get(photo.photo_path, { access: 'private' });
        if (!blob || blob.statusCode !== 200) return fail('Foto niet gevonden.', 404);
        return new Response(blob.stream, { headers: { 'content-type': 'image/webp', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', ...(row && { 'x-baiseri-offline': 'public' }) } });
      }
      if (action === 'mine') {
        const user = await currentUser(request);
        if (!user) return fail('Log in om je advertenties te bekijken.', 401);
        return json(await sql`
          ${listingWithSeller(sql, true)}
          WHERE l.owner_id = ${user.id} AND l.status <> 'removed'
            AND (NOT ${url.searchParams.get('attach') === '1'} OR (l.status = 'active' AND NOT l.is_example))
          ORDER BY l.created_at DESC LIMIT ${url.searchParams.get('attach') === '1' ? 150 : 50}
        `);
      }
      if (action === 'seller-card') {
        const id = url.searchParams.get('id') ?? '';
        if (!uuid.test(id)) return fail('Verkoper niet gevonden.', 404);
        const [seller] = await sql`
          SELECT ${sellerCardFields(sql)}
          FROM public.listings l ${sellerJoins(sql)}
          WHERE l.id = ${id} AND l.status = 'active'
        `;
        return seller ? json(seller) : fail('Verkoper niet gevonden.', 404);
      }
      if (action === 'mine-listing') {
        const user = await currentUser(request);
        if (!user) return fail('Log in om je advertentie te bekijken.', 401);
        const id = url.searchParams.get('id') ?? '';
        if (!uuid.test(id)) return fail('Advertentie niet gevonden.', 404);
        const [listing] = await sql`
          ${listingWithSeller(sql, true)}
          WHERE l.id = ${id} AND l.owner_id = ${user.id} AND l.status <> 'removed'
        `;
        return listing ? json(listing) : fail('Advertentie niet gevonden.', 404);
      }
      if (action === 'listing') {
        const id = url.searchParams.get('id') ?? '';
        if (!uuid.test(id)) return fail('Advertentie niet gevonden.', 404);
        const [listing] = await sql`
          ${listingWithSeller(sql)}
          WHERE l.id = ${id} AND l.status = 'active'
        `;
        return listing ? publicListingJson(listing) : fail('Advertentie niet gevonden.', 404);
      }
      if (action !== 'browse') return fail('Pagina niet gevonden.', 404);
      const search = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
      const district = url.searchParams.get('district') ?? '';
      const category = url.searchParams.get('category') ?? '';
      if (category && !Object.hasOwn(categories, category)) return fail('Kies een geldige categorie.', 400);
      if (district && !districts.includes(district)) return fail('Kies een geldig district.', 400);
      return publicListingJson(await sql`
        ${listingWithSeller(sql)}
        WHERE l.status = 'active' AND (${district} = '' OR l.district = ${district})
          AND (${category} = '' OR l.category = ${category})
          AND (${search} = '' OR public.market_search_matches(concat_ws(' ', l.title, l.category, l.subcategory), ${search}, true))
        ORDER BY l.created_at DESC LIMIT 50
      `);
    } catch (error) {
      if (error instanceof Error && 'code' in error) {
        if (error.code === '23503' && 'constraint' in error && error.constraint === 'listing_storefront_category_owner')
          return fail('Deze dienstcategorie is niet meer beschikbaar. Kies een andere categorie.', 409);
        if (error.code==='PBA08') return fail(prohibitedTradeMessage,422);
        if (error.code==='PBA07') return fail(prohibitedAdultOfferMessage,422);
        if (error.code==='PBA06') return fail('De koppeling is gewijzigd of het artikel heeft geen geldige vaste prijs. Open het artikel opnieuw.',409);
        if (error.code==='PBA03') return fail('Deze verkoop staat vast. Bekijk het gesprek bij Meldingen.',409);
        if (error.code==='PBA04') return fail('Maximaal 10 advertenties per 10 minuten. Probeer straks opnieuw.',429);
        if (error.code==='PBA05') return fail('Te veel berichten in één minuut. Wacht even en probeer opnieuw.',429);
        if (error.code==='23505' && 'constraint' in error && error.constraint==='market_duplicate_photo')
          return fail('Deze foto en titel staan al online.',409);
      }
      if (error instanceof Error && 'code' in error && error.code === 'PBA02') return full();
      if (error instanceof Error && 'code' in error && error.code === 'PBA01') {
        return fail('Berichten en biedingen zijn geblokkeerd voor dit gesprek.', 403);
      }
      console.error('Marketplace request failed', error instanceof Error ? error.name : 'UnknownError');
      return fail('Er ging iets mis. Probeer het zo opnieuw.', 500);
    }
  },
};
