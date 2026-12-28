import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';
import { formatMoney, isCurrency } from '../src/currency.js';
import { sendSukuFeniMail, sukufeniMailConfigured } from './sukufeni-mail.js';

type Sql = NeonQueryFunction<false, false>;
type Entry = { id: string; query: string; district: string; budget_amount: string | null; budget_currency: string | null };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const opportunitiesUrl = 'https://www.sukufeni.com/?view=opportunities';

export async function opportunityDigest(request: Request, sql: Sql) {
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in voor je dagoverzicht.' }, 401);
  if (request.method === 'GET') {
    const [row] = await sql`
      SELECT coalesce(p.email_enabled,true) AS email, coalesce(p.app_enabled,true) AS app,
        (SELECT json_build_object('id',d.id,'unread',d.read_at IS NULL,'entries',e.entries)
         FROM public.market_opportunity_digests d
         CROSS JOIN LATERAL (
           SELECT json_agg(json_build_object('id',r.id,'query',r.query,'district',r.district,
             'budget_amount',r.budget_amount::text,'budget_currency',r.budget_currency)
             ORDER BY eligible.ordinality) AS entries
           FROM unnest(d.request_ids) WITH ORDINALITY eligible(id,ordinality)
           JOIN public.search_requests r ON r.id=eligible.id AND public.market_digest_eligible(r,${user.id})
         ) e
         WHERE d.user_id=${user.id}::uuid AND d.day=(now() AT TIME ZONE 'America/Paramaribo')::date AND e.entries IS NOT NULL
         LIMIT 1) AS digest
      FROM (SELECT ${user.id}::uuid AS id) account
      LEFT JOIN public.market_opportunity_preferences p ON p.user_id=account.id`;
    return json(row);
  }
  if (request.method !== 'POST') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const body = await request.json().catch(() => null);
  if (body?.operation === 'read' && typeof body.id === 'string' && uuid.test(body.id)) {
    await sql`UPDATE public.market_opportunity_digests SET read_at=now()
      WHERE id=${body.id}::uuid AND user_id=${user.id}::uuid AND read_at IS NULL`;
    return json({ ok: true });
  }
  if (typeof body?.email !== 'boolean' || typeof body.app !== 'boolean') return json({ message: 'Controleer je meldingsinstellingen.' }, 400);
  await sql`
    INSERT INTO public.market_opportunity_preferences (user_id,email_enabled,app_enabled)
    VALUES (${user.id}::uuid,${body.email},${body.app})
    ON CONFLICT (user_id) DO UPDATE SET email_enabled=EXCLUDED.email_enabled, app_enabled=EXCLUDED.app_enabled`;
  return json({ ok: true });
}

export async function prepareOpportunityDigests(sql: Sql) {
  await sql`
    WITH clock AS (
      SELECT (now() AT TIME ZONE 'America/Paramaribo')::date AS day
    ), cutoff AS (
      SELECT day, (day + time '09:00') AT TIME ZONE 'America/Paramaribo' AS until FROM clock
    ), recorded AS (
      INSERT INTO public.market_opportunity_digests (user_id,day,request_ids)
      SELECT u.id,t.day,array_agg(r.id ORDER BY r.created_at DESC,r.id DESC)
      FROM cutoff t CROSS JOIN neon_auth."user" u
      LEFT JOIN public.market_opportunity_preferences p ON p.user_id=u.id
      JOIN public.search_requests r ON r.created_at >= t.until - interval '1 day'
        AND r.created_at < t.until AND public.market_digest_eligible(r,u.id::text)
      WHERE now() >= t.until AND NOT coalesce(u.banned,false)
        AND (coalesce(p.app_enabled,true) OR (u."emailVerified" AND coalesce(p.email_enabled,true)))
        AND NOT EXISTS (SELECT FROM public.market_opportunity_digests d WHERE d.user_id=u.id AND d.day=t.day)
      GROUP BY u.id,t.day ON CONFLICT (user_id,day) DO NOTHING
      RETURNING id,user_id
    )
    INSERT INTO public.push_queue (endpoint,owner_id,kind,source_id)
    SELECT device.endpoint,device.owner_id,'opportunity-digest',r.id
    FROM recorded r JOIN public.push_devices device ON device.owner_id=r.user_id::text AND device.seller_opportunities
    LEFT JOIN public.market_opportunity_preferences p ON p.user_id=r.user_id
    WHERE coalesce(p.app_enabled,true)
    ON CONFLICT DO NOTHING`;
}

const escape = (text: string) => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
function describe(entry: Entry) {
  const budget = entry.budget_amount !== null && isCurrency(entry.budget_currency)
    ? 'Budget tot ' + formatMoney(Number(entry.budget_amount),entry.budget_currency) : '';
  return [entry.query,entry.district,budget].filter(Boolean).join(' · ');
}

export function opportunityEmail(entries: Entry[]) {
  const subject = entries.length === 1 ? '1 nieuwe verkoopkans op SukuFeni' : `${entries.length} nieuwe verkoopkansen op SukuFeni`;
  const url = (e: Entry) => opportunitiesUrl + '&request=' + e.id;
  return {
    subject,
    text: subject + '\n\n' + entries.map(e => describe(e) + '\n' + url(e)).join('\n\n') +
      '\n\nBekijk verkoopkansen of zet je dagelijkse e-mailmelding uit bij Meldingsinstellingen:\n' + opportunitiesUrl + '#meldingsinstellingen',
    html: '<h1>' + subject + '</h1><ul>' + entries.map(e => '<li><a href="' + escape(url(e)) + '">' + escape(describe(e)) + '</a></li>').join('') +
      '</ul><p><a href="' + opportunitiesUrl + '">Bekijk verkoopkansen</a></p><p><a href="' + opportunitiesUrl + '#meldingsinstellingen">Meldingsinstellingen wijzigen</a></p>',
  };
}

export async function sendOpportunityDigests(sql: Sql) {
  if (!sukufeniMailConfigured()) return;
  // Bound each invocation to leave time for push delivery and allow already-claimed jobs to be recovered.
  const deadline = Date.now() + 38_000;
  while (Date.now() < deadline) {
    const [job] = await sql`
      WITH candidate AS (
        SELECT d.id,u.email FROM public.market_opportunity_digests d
        JOIN neon_auth."user" u ON u.id=d.user_id
        LEFT JOIN public.market_opportunity_preferences p ON p.user_id=d.user_id
        WHERE d.day=(now() AT TIME ZONE 'America/Paramaribo')::date
          AND d.email_sent_at IS NULL AND d.email_attempts < 3 AND d.email_retry_at<=now()
          AND u."emailVerified" AND NOT coalesce(u.banned,false) AND coalesce(p.email_enabled,true)
        ORDER BY d.created_at,d.id LIMIT 1 FOR UPDATE OF d SKIP LOCKED
      )
      UPDATE public.market_opportunity_digests d SET email_attempts=d.email_attempts+1,
        email_retry_at=now()+interval '30 minutes' FROM candidate c WHERE d.id=c.id
      RETURNING d.id,c.email`;
    if (!job) break;
    const rows = await sql`
      SELECT r.id,r.query,r.district,r.budget_amount::text AS budget_amount,r.budget_currency
      FROM public.market_opportunity_digests d
      JOIN neon_auth."user" u ON u.id=d.user_id
      LEFT JOIN public.market_opportunity_preferences p ON p.user_id=d.user_id
      CROSS JOIN LATERAL unnest(d.request_ids) WITH ORDINALITY e(id,ordinality)
      JOIN public.search_requests r ON r.id=e.id AND public.market_digest_eligible(r,d.user_id::text)
      WHERE d.id=${job.id} AND u.email=${job.email} AND u."emailVerified"
        AND NOT coalesce(u.banned,false) AND coalesce(p.email_enabled,true)
      ORDER BY e.ordinality` as Entry[];
    if (!rows.length) {
      await sql`UPDATE public.market_opportunity_digests SET email_attempts=3 WHERE id=${job.id}`;
      continue;
    }
    const sent = await sendSukuFeniMail(job.email,opportunityEmail(rows),'opportunity-digest/' + job.id);
    if (sent.accepted) await sql`UPDATE public.market_opportunity_digests SET email_sent_at=now() WHERE id=${job.id}`;
    await new Promise(resolve => setTimeout(resolve, 550));
  }
}
