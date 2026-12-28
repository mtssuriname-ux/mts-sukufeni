import { timingSafeEqual } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { prepareOpportunityDigests, sendOpportunityDigests } from '../server/opportunity-digest.js';
import { drainPushQueue } from '../server/push.js';

export default {
  async fetch(request: Request) {
    const secret = process.env.CRON_SECRET;
    const actual = Buffer.from(request.headers.get('authorization') ?? '');
    const expected = Buffer.from('Bearer ' + secret);
    if (process.env.VERCEL_ENV !== 'production' || !secret || actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)) return new Response(null, { status: 401 });
    if (request.method !== 'GET') return new Response(null, { status: 405 });
    const sql = neon(process.env.DATABASE_URL!);
    await prepareOpportunityDigests(sql);
    await Promise.all([
      (async () => { for (let batch = 0; batch < 4; batch++) await drainPushQueue(sql); })(),
      sendOpportunityDigests(sql),
    ]);
    await sql`DELETE FROM public.market_opportunity_digests WHERE day < current_date - 35`;
    return Response.json({ ok: true });
  },
};
