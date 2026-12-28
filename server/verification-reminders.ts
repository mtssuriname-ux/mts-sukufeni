import { createHash } from 'node:crypto';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { marketplaceUrl } from '../src/listingLink.js';
import { reminderLabels, type ReminderKind } from '../src/adminReminders.js';
import { referralCampaign, referralPrizes } from '../src/referrals.js';
import { sendSukuFeniMail, sukufeniMailConfigured } from './sukufeni-mail.js';

type Sql = NeonQueryFunction<false, false>;
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (message: string, status: number) => reply({ message }, status);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
const verifyUrl = marketplaceUrl + '?view=bevestig-email';
const photoUrl = marketplaceUrl + '?view=profielfoto';
const nameUrl = marketplaceUrl + '?view=officiele-naam';
const pushUrl = marketplaceUrl + '?view=pushmeldingen';
const campaignUrl = marketplaceUrl + '?view=uitnodigingsactie';
const subjects = {
  verification: 'Welkom bij SukuFeni! Bevestig je e-mailadres',
  photo: 'Maak je SukuFeni-profiel herkenbaar met een foto',
  campaign: 'Doe mee aan de SukuFeni Uitnodigingsactie',
  name: 'Wil je je volledige naam aanvullen voor de SukuFeni-acties?',
  push: 'Ontvang SukuFeni-meldingen op je apparaat',
  combined: 'Maak je SukuFeni-profiel klaar en doe mee aan de actie',
} as const;

function reminderMessage(name: string, kind: ReminderKind, verified: boolean, hasPhoto: boolean, closesAt: string | null) {
  const firstName = name.trim().split(/\s+/)[0];
  const subject = subjects[kind];
  const greeting = firstName ? 'Hoi ' + firstName + '!' : 'Hoi!';
  const closing = 'Groetjes,\nTeam SukuFeni';
  const realName = 'Gebruik je echte voor- en achternaam voor je SukuFeni-account. Zo kom je in aanmerking voor de prijzen in de SukuFeni-groep. Je wint op basis van je prestaties. Per actie staat vooraf waarop we beoordelen, bijvoorbeeld de beste advertentie of de mooiste productfoto. Je openbare gebruikersnaam mag je gewoon houden.';
  const steps: { label: string; url: string; copy: string[] }[] = [];
  if (kind === 'verification' || (kind === 'combined' && !verified)) steps.push({
    label: reminderLabels.verification, url: verifyUrl, copy: [
      'Bevestig je e-mailadres. Daarmee krijg je 25 extra advertentieplaatsen en kun je je profiel of winkel delen.',
      'Log in, kies Stuur code per e-mail en vul de code in. Kijk bij spam als je de mail niet ziet.',
    ],
  });
  if (kind === 'photo' || (kind === 'combined' && !hasPhoto)) steps.push({
    label: reminderLabels.photo, url: photoUrl, copy: [
      'Met een duidelijke profielfoto herkennen mensen je makkelijker op SukuFeni. Open je profiel, kies Bewerken en voeg je foto toe.',
    ],
  });
  if (kind === 'name') steps.push({
    label: 'Pas je volledige naam aan', url: nameUrl, copy: [
      'Doe je mee aan een actie op SukuFeni? Vul dan bij Profiel bewerken je echte voornaam en achternaam in en sla je profiel op. Je openbare gebruikersnaam mag je gewoon houden.',
      'Op de dag dat we de winnaars kiezen, controleren we de naam van de winnaar. Als de naam op het account niet overeenkomt bij die controle, is de winst ongeldig. Kijk daarom nu even of je naam klopt.',
    ],
  });
  if (kind === 'push') steps.push({
    label: 'Open Pushmeldingen', url: pushUrl, copy: [
      'Wil je een seintje bij een nieuw bericht, een passende advertentie of een verkoopkans? Zet dan pushmeldingen aan op het toestel waarop je SukuFeni gebruikt.',
      'Log in, kies welke meldingen je wilt en tik op Schakel pushmeldingen in. Gebruik je de Android-app? Open daar Profiel → Meer → Pushmeldingen en kies Meldingen inschakelen. Geef toestemming wanneer je toestel of browser daarom vraagt.',
    ],
  });
  if ((kind === 'campaign' || kind === 'combined') && closesAt) {
    const deadline = new Intl.DateTimeFormat('nl-SR', {
      timeZone: 'America/Paramaribo', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }).format(new Date(closesAt));
    steps.push({ label: 'Open de Uitnodigingsactie', url: campaignUrl, copy: [
      'Deel je eigen advertentie, winkel of persoonlijke uitnodigingslink. Iemand telt mee als die via jouw link een nieuw account maakt en vóór ' + deadline + ' (Surinaamse tijd) het e-mailadres bevestigt.',
      'De drie deelnemers met de meeste geldige aanmeldingen winnen ' + referralPrizes.map(amount => 'SRD ' + amount).join(', ').replace(/, ([^,]+)$/, ' of $1') + '.',
    ] });
  }
  const includesPrizeInfo = kind !== 'push' && kind !== 'name';
  const text = [greeting, ...steps.flatMap(step => [step.label + '\n' + step.url, ...step.copy]), ...(includesPrizeInfo ? [realName] : []), closing].join('\n\n');
  const paragraphs = (lines: string[]) => lines.map(line =>
    '<p style="line-height:1.55">' + escapeHtml(line).replaceAll('\n', '<br>') + '</p>').join('');
  return {
    subject, text,
    html: `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#eef4ee;color:#16392b;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#fff;border-radius:14px">
<tr><td style="padding:20px;background:#19563e;color:#fff;font-weight:bold;font-size:22px">SukuFeni</td></tr>
<tr><td style="padding:20px"><h1 style="font-size:24px">${escapeHtml(greeting)}</h1>${steps.map(step => `<p><a href="${step.url}" style="display:inline-block;background:#19563e;color:#fff;padding:12px 16px;border-radius:8px;font-weight:bold">${escapeHtml(step.label)}</a></p>${paragraphs(step.copy)}`).join('')}
${includesPrizeInfo ? `<p style="font-weight:bold;line-height:1.55">${escapeHtml(realName)}</p>` : ''}${paragraphs([closing])}</td></tr></table></td></tr></table></body></html>`,
  };
}

export async function verificationReminder(sql: Sql, id: string, actor: string, kind: ReminderKind, confirmation?: string) {
  const [account] = await sql`
    SELECT u.email, u.name, u."emailVerified" AS verified,
      (a.avatar_path IS NOT NULL) AS "hasPhoto",
      EXISTS (SELECT FROM public.push_devices d WHERE d.owner_id=u.id::text) AS "hasPushDevice",
      coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires" > now()), false) AS blocked,
      r.sent_at::text AS "sentAt", coalesce(r.sent_at > now() - interval '24 hours', false) AS cooldown,
      coalesce(r.locked_until > now(), false) AS locked, v.reminder,
      (SELECT c.closes_at::text FROM public.market_referral_campaigns c
        WHERE c.code = ${referralCampaign} AND c.approved_at <= now() AND c.starts_at <= now()
          AND c.closes_at > now() AND c.finalized_at IS NULL
          AND NOT EXISTS (SELECT FROM public.market_referral_exclusions e WHERE e.campaign = c.code AND e.account = u.id)) AS "closesAt"
    FROM neon_auth."user" u LEFT JOIN public.market_verification_reminders r ON r.user_id = u.id
    LEFT JOIN public.market_profile_appearance a ON a.user_id=u.id
    LEFT JOIN public.market_verification_reminder_status v ON v.user_id = u.id
    WHERE u.id = ${id}::uuid
  ` as { name: string; email: string; verified: boolean; hasPhoto: boolean; hasPushDevice: boolean; blocked: boolean; sentAt: string | null; cooldown: boolean; locked: boolean; reminder: unknown; closesAt: string | null }[];
  if (!account) return fail('Account niet gevonden.', 404);
  if (kind === 'verification' && account.verified) return fail('Dit e-mailadres is al bevestigd.', 409);
  if (kind === 'photo' && account.hasPhoto) return fail('Dit profiel heeft al een profielfoto.', 409);
  if (kind === 'push' && account.hasPushDevice)
    return fail('Dit account heeft al een apparaat voor pushmeldingen geregistreerd.', 409);
  if ((kind === 'campaign' || kind === 'combined') && !account.closesAt)
    return fail('Er is voor dit account momenteel geen actieve Uitnodigingsactie.', 409);
  if (account.blocked) return fail('Dit account is geblokkeerd.', 409);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account.email) || account.email.length > 254)
    return fail('Dit account heeft geen geldig e-mailadres.', 409);

  const { email } = account;
  const message = reminderMessage(account.name, kind, account.verified, account.hasPhoto, account.closesAt);
  const contentKey = createHash('sha256').update(JSON.stringify([email, kind, message])).digest('hex');
  const configured = sukufeniMailConfigured();
  if (confirmation === undefined)
    return reply({ email, subject: message.subject, text: message.text, contentKey,
      sentAt: account.sentAt, canSend: configured && !account.cooldown && !account.locked, reminder: account.reminder });
  if (confirmation !== contentKey) return fail('Het bericht of e-mailadres is gewijzigd. Open de herinnering opnieuw.', 409);
  if (!configured) return fail('E-mail verzenden is hier niet beschikbaar.', 503);
  if (account.cooldown) return fail('Er is in de afgelopen 24 uur al een herinnering verstuurd.', 429);

  const [attempt] = await sql`
    INSERT INTO public.market_verification_reminders AS r
      (user_id, attempt_id, content_key, attempt_started_at, locked_until, kind, actor)
    SELECT u.id, gen_random_uuid(), ${contentKey}, now(), now() + interval '30 seconds', ${kind}, ${actor}::uuid
    FROM neon_auth."user" u LEFT JOIN public.market_profile_appearance a ON a.user_id=u.id
    WHERE u.id = ${id}::uuid AND u.email = ${email}
      AND (${kind} NOT IN ('verification','combined') OR u."emailVerified" = ${account.verified})
      AND (${kind} NOT IN ('photo','combined') OR (a.avatar_path IS NOT NULL) = ${account.hasPhoto})
      AND (${kind} <> 'push' OR NOT EXISTS (SELECT FROM public.push_devices d WHERE d.owner_id=u.id::text))
      AND NOT coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires" > now()), false)
      AND public.market_management_role(${actor}::uuid) IS NOT NULL
    ON CONFLICT (user_id) DO UPDATE SET
      (attempt_id, attempt_started_at, actor) = (
        SELECT CASE WHEN reuse THEN r.attempt_id ELSE excluded.attempt_id END,
               CASE WHEN reuse THEN r.attempt_started_at ELSE excluded.attempt_started_at END,
               CASE WHEN reuse THEN coalesce(r.actor, excluded.actor) ELSE excluded.actor END
        FROM (SELECT r.content_key = excluded.content_key AND r.attempt_started_at > now() - interval '23 hours'
          AND (r.sent_at IS NULL OR r.sent_at < r.attempt_started_at) AS reuse) prior
      ), content_key = excluded.content_key, locked_until = excluded.locked_until, send_status = NULL,
      kind = excluded.kind
    WHERE r.locked_until <= now() AND (r.sent_at IS NULL OR r.sent_at <= now() - interval '24 hours')
    RETURNING attempt_id, actor
  `;
  if (!attempt) return fail('De accountstatus is gewijzigd of er loopt al een verzendpoging. Open de herinnering opnieuw.', 409);
  const result = await sendSukuFeniMail(email, message, 'sukufeni-verification-reminder/' + attempt.attempt_id);
  if (!result.accepted) {
    await sql`UPDATE public.market_verification_reminders SET send_status = ${result.uncertain ? 'uncertain' : 'failed'}
      WHERE user_id = ${id}::uuid AND attempt_id = ${attempt.attempt_id}::uuid`;
    return fail(result.uncertain ? 'De verzending is nog niet bevestigd. Wacht 30 seconden en probeer opnieuw.'
      : 'De maildienst heeft de verzending geweigerd. Probeer het later opnieuw.', 502);
  }
  const [sent] = await sql`
    WITH sent AS (
      UPDATE public.market_verification_reminders SET sent_at = now(), send_status = NULL, provider_id = ${result.providerId ?? null}
      WHERE user_id = ${id}::uuid AND attempt_id = ${attempt.attempt_id}::uuid
      RETURNING sent_at
    ), history AS (
      INSERT INTO public.market_reminder_history (id,user_id,actor,actor_name,kind,sent_at)
      SELECT ${attempt.attempt_id}::uuid, target.id, ${attempt.actor}::uuid, u.name, ${kind}, coalesce((SELECT sent_at FROM sent),now())
      FROM neon_auth."user" target LEFT JOIN neon_auth."user" u ON u.id=${attempt.actor}::uuid
      WHERE target.id=${id}::uuid
      ON CONFLICT (id) DO NOTHING RETURNING id,actor,actor_name,sent_at
    ), logged AS (
      INSERT INTO public.market_admin_work (id, actor, actor_name, kind, summary, created_at)
      SELECT h.id, h.actor, coalesce(h.actor_name, 'Voormalige beheerder'), 'email',
        left(${reminderLabels[kind]} || ' · ' || ${account.name}, 500), h.sent_at
      FROM history h ON CONFLICT (id) DO NOTHING
    ) SELECT sent_at::text AS "sentAt" FROM history
      UNION ALL SELECT sent_at::text AS "sentAt" FROM public.market_reminder_history WHERE id=${attempt.attempt_id}::uuid`;
  return sent ? reply(sent) : fail('Verzending is aangeboden. Open de herinnering opnieuw voor de bijgewerkte status.', 409);
}
