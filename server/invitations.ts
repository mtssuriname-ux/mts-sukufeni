import type { NeonQueryFunction } from '@neondatabase/serverless';
import { referralCampaign, type ReferralSource } from '../src/referrals.js';

type Sql = NeonQueryFunction<false, false>;
type Invitation = { inviter: string; kind: ReferralSource['kind'] };

export async function resolveInvitation(sql: Sql, source: ReferralSource): Promise<Invitation | undefined> {
  const listing = source.kind === 'listing' ? source.value : null;
  const profile = source.kind === 'profile' ? source.value : null;
  const code = source.kind === 'code' ? source.value : null;
  const [row] = await sql`WITH owners AS (
    SELECT owner_id FROM public.listings WHERE id=${listing}::uuid AND status IN ('active','sold') AND NOT is_example
    UNION ALL SELECT owner_id FROM public.market_public_names WHERE username=${profile}
    UNION ALL SELECT owner::text FROM public.market_invitation_codes WHERE code=${code}
  )
  SELECT u.id AS inviter FROM owners o JOIN neon_auth."user" u ON u.id::text=o.owner_id
  WHERE u."emailVerified" AND NOT coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires">now()),false)`;
  if (row) return { inviter: row.inviter, kind: source.kind };
}

export function recordInvitation(sql: Sql, member: string, invitation: Invitation) {
  return sql`WITH accepted AS (
    INSERT INTO public.market_invited_signups(member, inviter)
    SELECT u.id, i.id FROM neon_auth."user" u JOIN neon_auth."user" i ON i.id=${invitation.inviter}::uuid
    WHERE u.id=${member}::uuid AND u.id<>i.id
    ON CONFLICT (member) DO NOTHING
    RETURNING member,inviter
  )
  INSERT INTO public.market_referrals (campaign, member, inviter, source_kind, registered_at, verified_at, verified_order)
    SELECT c.code, u.id, a.inviter, ${invitation.kind}, u."createdAt",
      CASE WHEN u."emailVerified" THEN greatest(clock_timestamp(), u."createdAt") END,
      CASE WHEN u."emailVerified" THEN nextval('public.market_referral_verification_order') END
    FROM accepted a JOIN neon_auth."user" u ON u.id=a.member
    CROSS JOIN public.market_referral_campaigns c
    WHERE c.code=${referralCampaign} AND c.approved_at IS NOT NULL AND c.finalized_at IS NULL
      AND u."createdAt" >= greatest(c.starts_at,c.approved_at) AND u."createdAt" < c.closes_at
      AND clock_timestamp() < c.closes_at
      AND NOT EXISTS (SELECT 1 FROM public.market_referral_exclusions e WHERE e.campaign=c.code AND e.account IN (u.id,a.inviter))
    ON CONFLICT (campaign, member) DO NOTHING`;
}

export async function ownInvitationCode(sql: Sql, owner: string): Promise<string | undefined> {
  await sql`INSERT INTO public.market_invitation_codes(owner) VALUES (${owner}::uuid) ON CONFLICT (owner) DO NOTHING`;
  const [row] = await sql`SELECT code FROM public.market_invitation_codes WHERE owner=${owner}::uuid`;
  return row?.code;
}
