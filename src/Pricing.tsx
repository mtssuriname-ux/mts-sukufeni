import { useT } from './Locale';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { call } from './client';
import { currencies, convertMoney, isCurrency, isCurrentRate, type Currency, type ExchangeRate } from './currency';
import { listingPrice, type ListingAmount } from './marketplace';

const preferenceKey = 'sukufeni:currency';
const rateKey = 'sukufeni:cme-cash-sell-rate';
const refreshMs = 15 * 60 * 1000;
const PricingContext = createContext<{ currency: Currency; rate: ExchangeRate | null; choose: (currency: Currency) => void; acceptRate: (rate: ExchangeRate) => void }>({
  currency: 'SRD', rate: null, choose: () => {}, acceptRate: () => {},
});

const rateNumber = new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export function useSaveExchangeRate() { return useContext(PricingContext).acceptRate; }

export function useExchangeRate() {
  const { rate } = useContext(PricingContext);
  return isCurrentRate(rate) ? {
    ...rate,
    labels: ([['USD', rate.srdPerUsd], ['EUR', rate.srdPerEur]] as const)
      .flatMap(([code, amount]) => amount === null ? [] : ['1 ' + code + ' = ' + rateNumber.format(amount) + ' SRD']),
  } : null;
}

function cachedRate() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(rateKey) ?? 'null');
    return isCurrentRate(value) ? value : null;
  } catch {
    return null;
  }
}

export function PricingProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrency] = useState<Currency>(() => {
    try {
      const saved = localStorage.getItem(preferenceKey);
      return isCurrency(saved) ? saved : 'SRD';
    }
    catch { return 'SRD'; }
  });
  const [rate, setRate] = useState(cachedRate);

  function acceptRate(next: ExchangeRate) {
    setRate(current => isCurrentRate(current) && current.observedAt > next.observedAt ? current : next);
    const stored = cachedRate();
    if (!stored || stored.observedAt <= next.observedAt) {
      try { localStorage.setItem(rateKey, JSON.stringify(next)); } catch { /* Storage is optional. */ }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    let refreshing = false;
    async function refresh() {
      if (!navigator.onLine || refreshing) return;
      refreshing = true;
      try {
        const { rate } = await call<{ rate: unknown }>('exchange-rate', { signal: controller.signal });
        if (!controller.signal.aborted && isCurrentRate(rate)) {
          acceptRate(rate);
        }
      } catch { /* Keep the previous rate until it expires. */ }
      finally {
        refreshing = false;
        if (!controller.signal.aborted) setRate(current => isCurrentRate(current) ? current : null);
      }
    }
    const timer = window.setInterval(() => {
      setRate(current => isCurrentRate(current) ? current : null);
      void refresh();
    }, refreshMs);
    window.addEventListener('online', refresh);
    void refresh();
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('online', refresh);
    };
  }, []);

  function choose(next: Currency) {
    setCurrency(next);
    try { localStorage.setItem(preferenceKey, next); } catch { /* Storage is optional. */ }
  }

  return <PricingContext.Provider value={{ currency, rate, choose, acceptRate }}>
    {children}
  </PricingContext.Provider>;
}

export function CurrencyChoices() {
  return currencies.map(currency => <option key={currency}>{currency}</option>);
}

export function CurrencySelector() {
  const { currency, choose } = useContext(PricingContext);
  const t = useT();
  return <select className="currency-selector" aria-label={t('Valuta voor prijzen')} value={currency}
    onChange={event => { if (isCurrency(event.target.value)) choose(event.target.value); }}>
    <CurrencyChoices />
  </select>;
}

const marketTime = new Intl.DateTimeFormat('nl-SR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Paramaribo',
});

export function ExchangeRateStrip() {
  const rate = useExchangeRate();
  const t = useT();
  return <div className="exchange-rate-strip" aria-label={t('CME-verkoopkoers')}>
    <a href={rate?.retrievedVia === 'explore-suriname' ? 'https://exploresuriname.com/currency.html' : 'https://www.cme.sr/'}
      target="_blank" rel="noopener noreferrer" title={t('CME-verkoopkoers')}>
      {rate?.retrievedVia === 'explore-suriname' ? 'CME via Explore Suriname' : 'CME'}
    </a>
    {rate ? <>
      {rate.labels.map(label => <span key={label}>{label}</span>)}
      <time dateTime={rate.observedAt}>{marketTime.format(new Date(rate.observedAt))}</time>
    </> : <span>{t('Koers niet beschikbaar')}</span>}
  </div>;
}

export function useListingPrices() {
  const { currency, rate } = useContext(PricingContext);
  const t = useT();
  const activeRate = isCurrentRate(rate) ? rate : null;
  function formatted(item: ListingAmount) {
    if (item.price === null || item.price_mode === 'quote') return t('Op aanvraag');
    if (item.price_mode === 'from') return t('Vanaf') + ' ' + listingPrice({ ...item, price_mode: 'fixed' });
    return listingPrice(item);
  }
  return {
    rate: activeRate,
    original: formatted,
    priceText(item: ListingAmount) {
      const source = item.currency ?? 'SRD';
      if (currency === source || item.price === null || item.price_mode === 'quote') return formatted(item);
      const price = convertMoney(Number(item.price), source, currency, activeRate);
      return price === null ? formatted(item) : '≈ ' + formatted({ ...item, price, currency });
    },
    needsRate(item: ListingAmount) {
      const source = item.currency ?? 'SRD';
      return item.price !== null && item.price_mode !== 'quote' && source !== currency &&
        convertMoney(1, source, currency, activeRate) === null;
    },
  };
}

const observationDate = new Intl.DateTimeFormat('nl-NL', { timeZone: 'America/Paramaribo', dateStyle: 'medium' });

export function DisplayPrice({ item, details = false }: { item: ListingAmount; details?: boolean }) {
  const prices = useListingPrices();
  const t = useT();
  const display = prices.priceText(item);
  if (!details) return display;
  const original = prices.original(item);
  if (display === original || !prices.rate) return <>{display}{prices.needsRate(item) &&
    <small className="price-origin">{t('Koers niet beschikbaar. Originele prijs weergegeven.')}</small>}</>;
  return <>{display}<small className="price-origin">{t('Origineel')} {original} · {prices.rate.source} · {observationDate.format(new Date(prices.rate.observedAt))}</small></>;
}

export function useDealsLabel() {
  const { priceText } = useListingPrices();
  return useT()('Onder') + ' ' + priceText({ price: 500 });
}
