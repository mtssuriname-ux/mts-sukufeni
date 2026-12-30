import { waitUntil } from '@vercel/functions';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { recoverRegistrations } from './admin-registrations.js';
import { drainPushQueue, flushPush } from './push.js';
import { drainMarketplaceEmail } from './marketplace-email.js';
import { sendSukuFeniMail, sukufeniMailConfigured } from './sukufeni-mail.js';

type Sql = NeonQueryFunction<false, false>;

async function drainRegistrationEmail(sql: Sql) {
  if (!sukufeniMailConfigured()) return;
  const jobs = await sql`
    WITH pending AS (
      SELECT q.registration_id, q.admin_id, u.email FROM public.market_registration_email_queue q
      JOIN public.market_admins a ON a.user_id = q.admin_id
      JOIN neon_auth."user" u ON u.id = a.user_id
      WHERE q.sent_at IS NULL AND q.attempts < 6 AND q.available_at <= now()
        AND q.created_at > now() - interval '20 hours'
        AND u."emailVerified" AND NOT coalesce(u.banned, false)
      ORDER BY q.available_at LIMIT 16 FOR UPDATE OF q SKIP LOCKED
    )
    UPDATE public.market_registration_email_queue q
    SET attempts = q.attempts + 1, available_at = now() + interval '15 minutes'
    FROM pending p
    WHERE (q.registration_id, q.admin_id) = (p.registration_id, p.admin_id)
    RETURNING q.registration_id, q.admin_id, q.account_name, q.total_users, p.email
  `;
  await Promise.all(jobs.map(async job => {
    const link = new URL('https://www.sukufeni.com/');
    link.searchParams.set('view', 'registrations');
    link.searchParams.set('registration', job.registration_id);
    const sentence = job.account_name + ' heeft zich geregistreerd op SukuFeni.';
    const safeSentence = sentence.replace(/[&<>"']/g, character =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
    const count = new Intl.NumberFormat('nl-SR').format(job.total_users);
    const result = await sendSukuFeniMail(job.email, {
      subject: 'Nieuwe registratie op SukuFeni',
      text: sentence + '\nTotaal geregistreerde accounts: ' + count + '\n\nOpen registratie: ' + link.href,
      html: '<p>' + safeSentence + '</p><p>Totaal geregistreerde accounts: ' + count +
        '</p><p><a href="' + link.href.replaceAll('&', '&amp;') + '">Open registratie</a></p>',
    }, `registration/${job.registration_id}/${job.admin_id}`);
    if (result.accepted) await sql`UPDATE public.market_registration_email_queue SET sent_at = now()
      WHERE registration_id = ${job.registration_id}::uuid AND admin_id = ${job.admin_id}::uuid`;
  }));
}

export function flushRegistrationNotifications(sql: Sql) {
  flushPush(sql);
  waitUntil(drainRegistrationEmail(sql).catch(() => console.error('Registration email queue will retry')));
}

export async function retryRegistrationNotifications(sql: Sql) {
  await recoverRegistrations(sql);
  await Promise.all([drainRegistrationEmail(sql), drainPushQueue(sql), drainMarketplaceEmail(sql)]);
  await sql`DELETE FROM public.market_registration_email_queue WHERE created_at < now() - interval '14 days'`;
  await sql`DELETE FROM public.market_notification_email_queue WHERE created_at < now() - interval '14 days'`;
}
