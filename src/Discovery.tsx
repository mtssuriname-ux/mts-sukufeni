import { HomeCategories } from './CategoryBrowser';
import { CopyAction, EditableCopy, LayoutHandle } from './SiteCopyEditor';
import { useT } from './Locale';
import { ListingViewedCount } from './VisitorCounts';
import { DisplayPrice, useListingPrices } from './Pricing';
import { ListingCategoryBadge } from './ListingCategoryBadge';
import { serviceArtwork } from './serviceArtwork';
import { useEffect, useState } from 'react';
import { ArrowRight, Clock3, Flame, Heart, MapPin, Package, Sparkles, Wallet } from 'lucide-react';
import { initialDiscovery, type DiscoveryFilters, type DiscoveryPage, type Listing } from './catalog';
import { call, endpoint } from './client';
import type { RefreshRequest } from './ScreenRefresh';
import { refreshSignal } from './refreshSignal';

export function listingPhoto(item: Listing) {
  if (item.category === 'Diensten' && item.has_photo === false) return serviceArtwork(item.subcategory);
  return item.test ? `/test-photos/${item.photo_key}.webp` : endpoint('photo', { id: item.id });
}

const historyKey = (userId?: string) => `baiseri-viewed-${userId ?? 'guest'}`;
function viewed(userId?: string): Listing[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(historyKey(userId)) ?? '[]');
    if (!Array.isArray(value)) return [];
    const items = value.filter(item => item && typeof item.id === 'string' && !item.test).slice(0, 12) as Listing[];
    if (!items.some(item => item.seller_name !== undefined)) return items;
    const sanitized = items.map(withoutStoredSeller);
    localStorage.setItem(historyKey(userId), JSON.stringify(sanitized));
    return sanitized;
  } catch { return []; }
}

function withoutStoredSeller(item: Listing): Listing {
  const copy = { ...item };
  delete copy.seller_name;
  return copy;
}

export function rememberListing(item: Listing, userId?: string) {
  if (item.test || item.status !== 'active') return;
  try {
    localStorage.setItem(historyKey(userId), JSON.stringify([withoutStoredSeller(item), ...viewed(userId).filter(previous => previous.id !== item.id)].slice(0, 12)));
  } catch { /* Browsing works with storage disabled. */ }
}

export function DiscoveryHome({ district, userId, refresh, revision, browse, open }: {
  district?: string; userId?: string; refresh?: RefreshRequest; revision: number; browse: (filters: DiscoveryFilters) => void; open: (item: Listing, collection: Listing[]) => void;
}) {
  const t = useT();
  const dealsAmount = useListingPrices().priceText({ price: 500 });
  const [sections, setSections] = useState<Record<string, Listing[]>>({});
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  const groups = [
    { key: 'popular', copy: 'home-popular', title: 'Populair op SukuFeni', Icon: Flame, filters: { ...initialDiscovery, sort: 'popular' } },
    { key: 'recent', copy: 'home-recent', title: 'Nieuw binnen', Icon: Sparkles, filters: initialDiscovery },
    { key: 'deals', copy: 'home-deals-prefix', title: t('Onder') + ' ' + dealsAmount, Icon: Wallet, filters: { ...initialDiscovery, sort: 'deals' } },
    { key: 'district', copy: 'home-district', title: 'In jouw district', Icon: MapPin, filters: { ...initialDiscovery, district: district ?? '' } },
    { key: 'personal', copy: 'home-personal', title: 'Voor jou', Icon: Heart, filters: { ...initialDiscovery, sort: 'personal' } },
    { key: 'history', copy: 'home-history', title: 'Recent bekeken', Icon: Clock3, filters: null },
  ] as const;

  useEffect(() => {
    const controller = new AbortController();
    const pulling = refresh?.pending() ? refresh : undefined;
    const signal = pulling ? refreshSignal(controller.signal, pulling.signal) : controller.signal;
    const options: RequestInit = { signal, cache: pulling ? 'no-store' : undefined };
    const load = (sort: string, district = '') =>
      call<DiscoveryPage>('discovery', options, { sort, district, limit: '8' }).then(result => result.items);
    const cached = viewed(userId);
    const queries = {
      popular: load('popular'), recent: load('recent'), deals: load('deals'),
      district: district ? load('recent', district) : Promise.resolve([]),
      personal: userId ? load('personal') : Promise.resolve([]),
      history: cached.length
        ? call<Listing[]>('discovery-history', options, { ids: cached.map(item => item.id).join(',') })
          .catch(error => { if (!navigator.onLine) return cached; throw error; })
        : Promise.resolve([]),
    };
    setPending(true);
    setFailed(false);
    void Promise.allSettled(Object.entries(queries).map(async ([key, items]) => [key, await items] as const))
      .then(results => {
        if (controller.signal.aborted) return;
        if (signal.aborted) { setPending(false); return; }
        const next = Object.fromEntries(results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []));
        const success = results[1].status === 'fulfilled' && (!pulling || navigator.onLine);
        setSections(current => pulling ? { ...current, ...next } : next);
        setFailed(!success);
        setPending(false);
        pulling?.finish(success);
      });
    return () => controller.abort();
  }, [district, userId, retry, refresh, revision]);

  function shelf(group: typeof groups[number]) {
    const items = sections[group.key];
    const filters = group.filters;
    if (!items?.length || group.key === 'personal' && !userId || group.key === 'district' && !district) return null;
    return <section className="discovery-shelf" data-shelf={group.key} key={group.key} aria-labelledby={`shelf-${group.key}`}>
      <div className="discovery-heading">
        <h2 id={`shelf-${group.key}`}><group.Icon aria-hidden /><EditableCopy id={group.copy} />{group.key === 'deals' && <span>{dealsAmount}</span>}</h2>
        {filters && <CopyAction copyId="home-browse-all" type="button" className="text-button" onClick={() => browse(filters)}><EditableCopy id="home-browse-all" insideAction /><span className="sr-only"> · {t(group.title)}</span><ArrowRight aria-hidden /></CopyAction>}
      </div>
      <ul className="discovery-rail">
        {items.map(item => <li key={item.id}>
          <button type="button" className="discovery-card" onClick={() => open(item, items)}>
            <span className="discovery-card-media"><img src={listingPhoto(item)} alt="" loading="lazy" decoding="async" /></span>
            <strong className="discovery-card-title">{item.title}</strong>
            <span className="discovery-card-copy"><ListingCategoryBadge item={item} /><b><DisplayPrice item={item} /></b><small>{item.seller_name || t('Verkoper')} · {item.district}</small><ListingViewedCount item={item} />{item.demo && <small className="fixture-label">Voorbeeld</small>}</span>
          </button>
        </li>)}
      </ul>
    </section>;
  }

  return <div className="discovery-home site-layout-home-sections">
    <LayoutHandle region="home-sections" />
    <HomeCategories browse={browse} />
    {shelf(groups[1])}
    {shelf(groups[0])}
    {groups.slice(2).map(shelf)}
    {pending && !sections.recent && <div className="discovery-placeholder" aria-hidden="true">
      <span className="skeleton-photo" /><span className="skeleton-photo" />
    </div>}
    {failed && <div className="empty"><p role="status">{t("Advertenties laden is niet gelukt.")}</p><CopyAction copyId="home-reload-listings" className="secondary" onClick={() => setRetry(value => value + 1)}><EditableCopy id="home-reload-listings" insideAction /></CopyAction></div>}
    {!pending && !failed && !sections.recent?.length && <div className="empty"><p><Package aria-hidden /> <EditableCopy id="home-no-listings" /></p></div>}
  </div>;
}
