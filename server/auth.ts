import { referralSource } from '../src/referrals.js';
import { recordInvitation, resolveInvitation } from './invitations.js';
import { businessError, readBusiness, saveBusiness } from './business-profiles.js';
import { randomUUID } from 'node:crypto';
import { claimUsername, releaseUsername, username, usernameError, usernameTaken } from './usernames.js';
import { neon } from '@neondatabase/serverless';
import { recordAdultAttestation } from './market-rules.js';
import { adultConfirmationMessage } from '../src/marketRules.js';
import { personName, nameError } from './names.js';
const routes: Record<string, string> = {
  session: 'get-session',
  register: 'sign-up/email',
  login: 'sign-in/email',
  logout: 'sign-out',
};

export async function auth(request: Request, action: string) {
  if (!Object.hasOwn(routes, action)) return new Response(null, { status: 404 });
  const method = action === 'session' ? 'GET' : 'POST';
  if (request.method !== method) return new Response(null, { status: 405 });
  const base = process.env.NEON_AUTH_URL;
  if (!base) throw new Error('NEON_AUTH_URL ontbreekt');
  const headers = new Headers({ origin: new URL(request.url).origin });
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  if (method === 'POST') headers.set('content-type', 'application/json');
  let body = method === 'POST' ? await request.text() : undefined;
  let claim: { username: string; token: string; email: string } | undefined;
  let invitation: Awaited<ReturnType<typeof resolveInvitation>>;
  let business: ReturnType<typeof readBusiness> = null;
  if (action === 'register') {
    const data = body ? await new Response(body).json().catch(() => null) : null;
    const name = personName(data?.name);
    if (!name) return Response.json({ message: nameError }, { status:400 });
    if (data.adult !== true) return Response.json({ message: adultConfirmationMessage }, { status:400 });
    if (data.business !== undefined) {
      business = readBusiness(data.business);
      if (!business || !data.username) return Response.json({ message: businessError }, { status: 400 });
    }
    const source = referralSource(data.referral);
    if (data.referral?.kind === 'code' && !source)
      return Response.json({ message: 'Controleer je uitnodigingscode of laat het veld leeg.' }, { status:400 });
    if (source) {
      invitation = await resolveInvitation(neon(process.env.DATABASE_URL!), source);
      if (!invitation && source.kind === 'code')
        return Response.json({ message: 'Deze uitnodigingscode is niet beschikbaar. Gebruik een andere code of laat het veld leeg.' }, { status:400 });
    }
    if (data.username !== undefined) {
      const handle = username(data.username);
      if (!handle) return Response.json({ message: usernameError }, { status: 400 });
      if (typeof data.email !== 'string') return Response.json({ message: 'Controleer je e-mailadres.' }, { status: 400 });
      const token = randomUUID();
      const sql = neon(process.env.DATABASE_URL!);
      const email = data.email.trim().toLowerCase();
      const [existing] = await sql`SELECT 1 FROM neon_auth."user" WHERE email=${email}`;
      if (existing) return Response.json({ message: 'Er bestaat al een account met dit e-mailadres. Log in om je gebruikersnaam te kiezen.' }, { status: 422 });
      const [reserved] = await claimUsername(sql,handle,token);
      if (!reserved) return Response.json({ message: usernameTaken }, { status: 409 });
      claim = { username: handle, token, email };
    }
    body = JSON.stringify({name, email:data.email, password:data.password});
  }
  try {
    const upstream = await fetch(`${base}/${routes[action]}`, {
      method,
      headers,
      body,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
    });
    const outgoing = new Headers({ 'cache-control': 'no-store', 'content-type': 'application/json' });
    for (const value of upstream.headers.getSetCookie()) {
      outgoing.append('set-cookie', value.replace(/;\s*Domain=[^;]*/gi, '').replace(/;\s*Path=[^;]*/gi, '') + '; Path=/');
    }
    if (!upstream.ok) {
      const error = action === 'login' || (action === 'register' && upstream.status === 422)
        ? await upstream.json().catch(() => null) : null;
      const message = error?.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' || error?.code === 'USER_ALREADY_EXISTS'
        ? 'Er bestaat al een account met dit e-mailadres. Kies Ik heb al een account om in te loggen.'
        : error?.code === 'BANNED_USER' ? 'Dit account is geblokkeerd.'
        : upstream.status === 429 ? 'Probeer het over een paar minuten opnieuw.' :
        action === 'login' ? 'Inloggen is niet gelukt. Controleer je e-mailadres en wachtwoord.' :
        'Deze actie is niet gelukt. Controleer je gegevens en probeer opnieuw.';
      return Response.json({ message }, { status: upstream.status, headers: outgoing });
    }
    const data = await upstream.json();
    const user = data?.user;
    let emailVerified = false;
    if (user?.id) {
      const sql = neon(process.env.DATABASE_URL!);
      const [row] = await sql`
        SELECT coalesce(banned AND ("banExpires" IS NULL OR "banExpires">now()),false) AS blocked,
          "emailVerified" AS verified
        FROM neon_auth."user" WHERE id=${user.id}
      `;
      if (action === 'register' && row && !row.blocked) {
        const onboarding = [recordAdultAttestation(sql, user.id)];
        if (invitation) onboarding.push(recordInvitation(sql, user.id, invitation));
        if (!claim) await sql.transaction(onboarding);
        else {
          const assign = sql`
            UPDATE public.market_usernames n SET user_id=u.id,claim_token=NULL,reserved_until=NULL
            FROM neon_auth."user" u WHERE u.id=${user.id} AND lower(u.email)=${claim.email}
              AND n.username=${claim.username} AND n.claim_token=${claim.token}::uuid
          `;
          await sql.transaction([...onboarding, assign, ...(business ? [saveBusiness(sql, user.id, business)] : [])]);
        }
      }
      if (!row || row.blocked) {
        const responseHeaders = { 'cache-control': 'no-store' };
        return action === 'session'
          ? Response.json({ user: null }, { headers: responseHeaders })
          : Response.json({ message: 'Dit account is geblokkeerd.' }, { status: 403, headers: responseHeaders });
      }
      emailVerified = row.verified === true;
    }
    return Response.json({ user: user ? { id: user.id, name: user.name, email: user.email, emailVerified } : null }, { headers: outgoing });
  } finally {
    if (claim) {
      const sql = neon(process.env.DATABASE_URL!);
      await releaseUsername(sql,claim.username,claim.token).catch(() => console.error('Username reservation cleanup failed'));
    }
  }
}

export async function currentUser(request: Request): Promise<{ id: string; emailVerified: boolean } | null> {
  const response = await auth(new Request(request.url, { headers: request.headers }), 'session');
  if (!response.ok && response.status !== 401) throw new Error('Sessiecontrole mislukt');
  const data = await response.json();
  return typeof data.user?.id === 'string' ? { id: data.user.id, emailVerified: data.user.emailVerified===true } : null;
}
