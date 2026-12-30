import { neon, type NeonQueryFunction } from '@neondatabase/serverless';
import { isCurrentRate, isRateAmount, type ExchangeRate } from '../src/currency.js';

// CME's homepage uses this URL to request the current cash rates.
const cmeOrigins = ['https://www.cme.sr', 'https://cme.sr'];
const cmePath = '/Home/GetTodaysExchangeRates/?BusinessDate=2016-07-25';
const refreshInterval = 15 * 60 * 1000;
let cached: ExchangeRate | null = null;
let nextAttempt = 0;
let pending: Promise<ExchangeRate | null> | undefined;

function cashRate(value: unknown) {
  const amount = typeof value === 'string' ? Number(value.trim().replace(',', '.')) : value;
  return isRateAmount(amount) ? Math.round(amount * 100) / 100 || null : null;
}

function readObservation(value: unknown): ExchangeRate | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const stamp = typeof row.BusinessDate === 'string' ? row.BusinessDate.trim() : '';
  const time = typeof row.UpdatedTime === 'string' ? row.UpdatedTime.trim() : '';
  // The public feed publishes this business date and time in Paramaribo.
  if (!stamp || !time) return null;
  const date = new Date(stamp + ' ' + time + ' GMT-0300');
  if (!Number.isFinite(date.getTime())) return null;
  const rate: ExchangeRate = {
    srdPerUsd: cashRate(row.SaleUsdExchangeRate), srdPerEur: cashRate(row.SaleEuroExchangeRate),
    observedAt: date.toISOString(), source: 'CME', basis: 'cash-sell',
  };
  return isCurrentRate(rate) ? rate : null;
}

async function fetchCme(origin: string) {
  const response = await fetch(origin + cmePath, {
    method: 'POST', body: '{}', redirect: 'error',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json; charset=utf-8' },
    signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    throw new Error('expected JSON');
  }
  const payload: unknown = await response.json().catch(() => { throw new Error('expected JSON'); });
  const latest = (Array.isArray(payload) ? payload : [payload]).reduce<ExchangeRate | null>((best, row) => {
    const rate = readObservation(row);
    return rate && (!best || rate.observedAt > best.observedAt) ? rate : best;
  }, null);
  if (!latest) throw new Error('missing or expired cash sale rates');
  return latest;
}

async function fetchSaleRates() {
  const failures: string[] = [];
  for (const origin of cmeOrigins) {
    try { return await fetchCme(origin); }
    catch (reason) { failures.push(new URL(origin).hostname + ' ' + (reason instanceof Error ? reason.message : 'request failed')); }
  }
  console.warn('CME cash sale rate unavailable: ' + failures.join('; '));
  return null;
}

export async function saveCmeRate(sql: NeonQueryFunction<false, false>, rate: ExchangeRate) {
  const [saved] = await sql`INSERT INTO public.market_cme_cash_rate (srd_per_usd, srd_per_eur, observed_at)
    VALUES (${rate.srdPerUsd}, ${rate.srdPerEur}, ${rate.observedAt}::timestamptz)
    ON CONFLICT (singleton) DO UPDATE SET srd_per_usd=EXCLUDED.srd_per_usd, srd_per_eur=EXCLUDED.srd_per_eur,
      observed_at=EXCLUDED.observed_at
    WHERE market_cme_cash_rate.observed_at <= EXCLUDED.observed_at
    RETURNING observed_at`;
  if (!saved) return false;
  if (!cached || cached.observedAt <= rate.observedAt) cached = rate;
  return true;
}

export async function refreshCmeRate() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('CME refresh requires DATABASE_URL');

  const rate = await fetchSaleRates();
  if (!rate) throw new Error('CME did not return a current cash sale rate');

  const saved = await saveCmeRate(neon(url), rate);
  return { observedAt: rate.observedAt, saved };
}

export function manualCmeRate(usd: unknown, eur: unknown, observed: unknown): ExchangeRate | null {
  const amount = (value: unknown) => typeof value === 'string' && /^\d{1,6}([.,]\d{1,2})?$/.test(value.trim()) ? cashRate(value) : null;
  if (typeof observed !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(observed)) return null;
  const date = new Date(observed + ':00-03:00');
  if (!Number.isFinite(date.getTime()) || new Date(date.getTime()-10_800_000).toISOString().slice(0,16)!==observed) return null;
  const rate: ExchangeRate = {
    srdPerUsd: amount(usd), srdPerEur: amount(eur), observedAt: date.toISOString(), source:'CME', basis:'cash-sell',
  };
  return rate.srdPerUsd && rate.srdPerEur && isCurrentRate(rate) && date.getTime()<=Date.now() ? rate : null;
}

async function savedCmeRate(live: ExchangeRate | null) {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const sql = neon(url);
  try {
    if (live && await saveCmeRate(sql, live)) return live;
    const [row] = await sql`SELECT srd_per_usd::float8 AS "srdPerUsd", srd_per_eur::float8 AS "srdPerEur",
      observed_at AS "observedAt" FROM public.market_cme_cash_rate`;
    if (!row) return null;
    const saved = { ...row, observedAt: new Date(row.observedAt).toISOString(), source: 'CME', basis: 'cash-sell' };
    return isCurrentRate(saved) ? saved : null;
  } catch {
    // Direct rates remain usable when the database is unavailable.
    return null;
  }
}

export function getExchangeRate(): Promise<ExchangeRate | null> {
  if (pending) return pending;
  if (Date.now() < nextAttempt) return Promise.resolve(isCurrentRate(cached) ? cached : null);
  pending = (async () => {
    const live = await fetchSaleRates();
    if (live) {
      const saved = await savedCmeRate(live);
      const latest = saved && saved.observedAt > live.observedAt ? saved : live;
      if (!cached || cached.observedAt <= latest.observedAt) cached = latest;
      nextAttempt = Date.now() + refreshInterval;
    } else {
      const saved = await savedCmeRate(null);
      if (saved && (!cached || saved.observedAt >= cached.observedAt)) cached = saved;
      nextAttempt = Date.now() + 60_000;
    }
    return isCurrentRate(cached) ? cached : null;
  })().finally(() => { pending = undefined; });
  return pending;
}

export async function exchangeRateResponse() {
  const rate = await getExchangeRate();
  return Response.json({ rate }, { headers: {
    'cache-control': rate ? 'public, max-age=60' : 'no-store',
    'vercel-cdn-cache-control': rate ? 'public, s-maxage=60' : 'no-store',
  } });
}
