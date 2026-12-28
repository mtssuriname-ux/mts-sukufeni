import { Pool, type NeonQueryFunction, type PoolClient } from '@neondatabase/serverless';
import { referralCampaign } from '../src/referrals.js';
import { isRegistrationAdmin } from './admin-registrations.js';
import { currentUser } from './auth.js';
import { ownInvitationCode } from './invitations.js';

type Sql = NeonQueryFunction<false, false>;
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (message: string, status: number) => reply({ message }, status);

export async function verifyReferral(sql: Sql, member: string) {
  await sql`UPDATE public.market_referrals r SET verified_at=greatest(clock_timestamp(),r.registered_at),
    verified_order=nextval('public.market_referral_verification_order')
    FROM public.market_referral_campaigns c, neon_auth."user" u
    WHERE c.code=r.campaign AND c.code=${referralCampaign} AND r.member=${member}::uuid
      AND u.id=r.member AND u."emailVerified" AND r.verified_at IS NULL
      AND c.approved_at IS NOT NULL AND c.finalized_at IS NULL AND clock_timestamp() < c.closes_at`;
}

function campaign(sql: Sql) {
  return sql`SELECT
    CASE WHEN approved_at IS NULL THEN 'draft' WHEN finalized_at IS NOT NULL THEN 'finalized'
      WHEN now()<starts_at THEN 'scheduled' WHEN now()<closes_at THEN 'open' ELSE 'closed' END AS status,
    starts_at::text AS "startsAt", closes_at::text AS "closesAt"
    FROM public.market_referral_campaigns WHERE code=${referralCampaign}`;
}

async function standings(sql: Sql, finalized: boolean, admin = false) {
  return sql`WITH leaders AS (
    SELECT r.inviter, r.place, r.total, a.amount_srd, a.paid_at FROM public.market_referral_results r
    LEFT JOIN public.market_referral_awards a ON a.campaign=r.campaign AND a.inviter=r.inviter
      WHERE r.campaign=${referralCampaign} AND ${finalized} AND r.place<=10
    UNION ALL
    SELECT inviter, place, total, null, null FROM public.market_referral_rankings
      WHERE campaign=${referralCampaign} AND NOT ${finalized} AND place<=10
  ) SELECT l.place,l.total,coalesce(n.username,'Deelnemer '||l.place) AS username,
      l.amount_srd AS amount, l.paid_at IS NOT NULL AS paid
      ${admin ? sql`, award.payment_reference AS "paymentReference"` : sql``}
    FROM leaders l
    ${admin ? sql`LEFT JOIN public.market_referral_awards award ON award.campaign=${referralCampaign} AND award.inviter=l.inviter` : sql``}
    LEFT JOIN public.market_public_names n ON n.owner_id=l.inviter::text ORDER BY place`;
}

async function ownStatus(sql: Sql, user: string, finalized: boolean) {
  const [mine] = await sql`SELECT
    EXISTS(SELECT 1 FROM public.market_referral_exclusions WHERE campaign=${referralCampaign} AND account=${user}::uuid) AS excluded,
    CASE WHEN ${finalized} THEN r.total ELSE l.total END AS total,
    CASE WHEN ${finalized} THEN r.place ELSE l.place END AS place,
    a.amount_srd AS amount,a.paid_at IS NOT NULL AS paid,
    (SELECT count(*)::int FROM public.market_referrals WHERE campaign=${referralCampaign} AND inviter=${user}::uuid
      AND verified_at IS NULL AND exclusion IS NULL) AS pending
    FROM (VALUES (1)) dummy(row)
    LEFT JOIN public.market_referral_rankings l ON l.campaign=${referralCampaign} AND l.inviter=${user}::uuid
    LEFT JOIN public.market_referral_results r ON r.campaign=${referralCampaign} AND r.inviter=${user}::uuid
    LEFT JOIN public.market_referral_awards a ON a.campaign=${referralCampaign} AND a.inviter=${user}::uuid`;
  return mine;
}

async function adminReview(sql: Sql, page: number) {
  const rows = await sql`SELECT r.member, r.source_kind AS "sourceKind", r.exclusion,
    coalesce(a.username,'Verwijderd account') AS username, coalesce(b.username,'Verwijderd account') AS inviter,
    r.verified_at::text AS "verifiedAt",r.registered_at::text AS "registeredAt"
    FROM public.market_referrals r
    LEFT JOIN public.market_public_names a ON a.owner_id=r.member::text
    LEFT JOIN public.market_public_names b ON b.owner_id=r.inviter::text
    WHERE r.campaign=${referralCampaign} ORDER BY r.registered_at DESC,r.member LIMIT 26 OFFSET ${page*25}`;
  return { items: rows.slice(0,25), more: rows.length>25 };
}

async function applyCommand(client: PoolClient, body: Record<string, unknown>) {
  const { rows:[c] } = await client.query(`SELECT approved_at,finalized_at,now()>=closes_at AS closed
    FROM public.market_referral_campaigns WHERE code=$1 FOR UPDATE`,[referralCampaign]);
  if (!c?.approved_at) return fail('De uitnodigingsactie staat in concept.',409);
  if (body.op==='finalize' && body.confirm==='LEG UITSLAG VAST') {
    if (!c.closed) return fail('Leg de uitslag na sluiting vast.',409);
    if (c.finalized_at) return reply({ ok:true });
    await client.query(`INSERT INTO public.market_referral_results(campaign,inviter,place,total)
      SELECT campaign,inviter,place,total FROM public.market_referral_rankings WHERE campaign=$1`,[referralCampaign]);
    await client.query(`INSERT INTO public.market_referral_awards(campaign,place,inviter,total,amount_srd)
      SELECT campaign,place,inviter,total,CASE place WHEN 1 THEN 750 WHEN 2 THEN 500 ELSE 250 END
      FROM public.market_referral_results WHERE campaign=$1 AND place<=3`,[referralCampaign]);
    await client.query('UPDATE public.market_referral_campaigns SET finalized_at=now() WHERE code=$1',[referralCampaign]);
    return reply({ ok:true });
  }
  if (body.op==='paid' && c.finalized_at && [1,2,3].includes(Number(body.place))) {
    const reference=typeof body.reference==='string'?body.reference.trim():'';
    if (!reference || reference.length>120 || /[\x00-\x1f\x7f]/.test(reference))
      return fail('Vul een betalingskenmerk van maximaal 120 tekens in.',400);
    const { rows:[award] }=await client.query(`SELECT paid_at, payment_reference FROM public.market_referral_awards
      WHERE campaign=$1 AND place=$2`,[referralCampaign,Number(body.place)]);
    if (!award) return fail('Prijs niet gevonden.',404);
    if (award.paid_at) return award.payment_reference===reference ? reply({ok:true}) : fail('Deze prijs is al als uitbetaald gemarkeerd.',409);
    await client.query(`UPDATE public.market_referral_awards SET paid_at=now(),payment_reference=$3
      WHERE campaign=$1 AND place=$2`,[referralCampaign,Number(body.place),reference]);
    return reply({ok:true});
  }
  const reason=typeof body.reason==='string'?body.reason.trim():'';
  if (!c.finalized_at && typeof body.member==='string' && uuid.test(body.member) &&
    (body.op==='restore' || (body.op==='exclude' && reason.length>=4 && reason.length<=300))) {
    const result=await client.query('UPDATE public.market_referrals SET exclusion=$3 WHERE campaign=$1 AND member=$2',
      [referralCampaign,body.member,body.op==='restore'?null:reason]);
    return result.rowCount ? reply({ ok:true }) : fail('Aanmelding niet gevonden.',404);
  }
  return fail('Controleer de gekozen actie.',400);
}

async function adminCommand(body: Record<string, unknown>) {
  const pool=new Pool({ connectionString:process.env.DATABASE_URL,max:1 });
  try {
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const response=await applyCommand(client,body);
      await client.query(response.ok?'COMMIT':'ROLLBACK');
      return response;
    } catch(error) {
      await client.query('ROLLBACK').catch(()=>{});
      throw error;
    } finally { client.release(); }
  } finally { await pool.end(); }
}

export async function referralRequest(request: Request, url: URL, sql: Sql) {
  const admin=url.searchParams.get('mode')==='admin';
  const user=await currentUser(request);
  if (!user) return fail('Log eerst in.',401);
  if (admin && !await isRegistrationAdmin(sql,user.id)) return fail('Je hebt geen toegang tot dit beheer.',403);
  if (admin && request.method==='POST') {
    const body=await request.json().catch(()=>null);
    if (!body || typeof body!=='object') return fail('Controleer de gekozen actie.',400);
    return adminCommand(body);
  }
  if (request.method!=='GET') return fail('Ongeldige aanvraag.',405);
  const [edition]=await campaign(sql);
  if (!edition && admin) return reply({status:'draft'});
  const finalized=edition?.status==='finalized';
  if (admin) {
    const parsed=Number.parseInt(url.searchParams.get('page')??'',10)||0;
    const [leaders,review]=await Promise.all([standings(sql,finalized,true),adminReview(sql,Math.min(10000,Math.max(0,parsed)))]);
    return reply({...edition,leaders,...review});
  }
  const code = user.emailVerified ? await ownInvitationCode(sql,user.id) : undefined;
  if (!edition || edition.status==='draft') return reply({status:'draft',code});
  const [leaders,mine]=await Promise.all([standings(sql,finalized),ownStatus(sql,user.id,finalized)]);
  return reply({...edition,code,leaders:leaders.map(({place,total,username,amount})=>({place,total,username,amount})),mine});
}
