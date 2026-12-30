export const currencies = ['SRD', 'USD', 'EUR'] as const;
export type Currency = typeof currencies[number];
export const isCurrency = (value: unknown): value is Currency => value === 'SRD' || value === 'USD' || value === 'EUR';

export type ExchangeRate = {
  srdPerUsd: number | null;
  srdPerEur: number | null;
  observedAt: string;
  source: 'CME';
  basis: 'cash-sell';
  retrievedVia?: 'explore-suriname';
};
const rateMaxAge = 72 * 60 * 60 * 1000;

export function isRateAmount(value: unknown): value is number {
  return typeof value === 'number' && value > 0 && value < 1_000_000;
}

export function isCurrentRate(value: unknown, now = Date.now()): value is ExchangeRate {
  if (!value || typeof value !== 'object') return false;
  const rate = value as Partial<ExchangeRate>;
  const age = typeof rate.observedAt === 'string' ? now - Date.parse(rate.observedAt) : NaN;
  return rate.source === 'CME' && rate.basis === 'cash-sell' && age >= -300_000 && age <= rateMaxAge &&
    (rate.srdPerUsd === null || isRateAmount(rate.srdPerUsd)) &&
    (rate.srdPerEur === null || isRateAmount(rate.srdPerEur)) &&
    (rate.srdPerUsd !== null || rate.srdPerEur !== null);
}

const number = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 });
export function formatMoney(amount: number, currency: Currency) {
  return currency + ' ' + (amount > 0 && amount < 0.005 ? '<0,01' : number.format(amount));
}

export function convertMoney(amount: number, from: Currency, to: Currency, rate: ExchangeRate | null) {
  if (from === to) return amount;
  const factor = (currency: Currency) =>
    currency === 'SRD' ? 1 : currency === 'USD' ? rate?.srdPerUsd : rate?.srdPerEur;
  const fromRate = factor(from);
  const toRate = factor(to);
  return fromRate && toRate ? amount * fromRate / toRate : null;
}
