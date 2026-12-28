import type { NeonQueryFunction } from '@neondatabase/serverless';
import { adultConfirmationMessage, adultRequiredCode } from '../src/marketRules.js';

type Sql = NeonQueryFunction<false, false>;
const reply = (body: object, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export function recordAdultAttestation(sql: Sql, id: string) {
  return sql`INSERT INTO public.market_adult_attestations (user_id)
    VALUES (${id}::uuid) ON CONFLICT (user_id) DO NOTHING`;
}

export async function declareAdult(request: Request, sql: Sql, id: string) {
  const body = await request.json().catch(() => null);
  if (body?.adult !== true) return reply({ message: adultConfirmationMessage }, 400);
  await recordAdultAttestation(sql, id);
  return reply({ adultConfirmed: true });
}

export async function requireAdult(sql: Sql, id: string) {
  const [row] = await sql`SELECT 1 FROM public.market_adult_attestations WHERE user_id = ${id}::uuid`;
  return row ? null : reply({ code: adultRequiredCode, message: adultConfirmationMessage }, 403);
}
