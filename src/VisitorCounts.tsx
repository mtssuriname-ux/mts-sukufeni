import { Eye, UsersRound } from 'lucide-react';
import { EditableCopy, useCopyText } from './SiteCopyEditor';
import { useT } from './Locale';
import type { Listing } from './catalog';

export type TrafficTotals = { visitors: number; views: number };
export const formatCount = new Intl.NumberFormat('nl-SR');

export function ViewedCount({ count }: { count: number }) {
  const viewsLabel = useCopyText('traffic-views');
  return <small className="viewed-count">{formatCount.format(count)} {viewsLabel}</small>;
}

export function ListingViewedCount({ item }: { item: Pick<Listing, 'test' | 'demo' | 'view_count'> }) {
  if (item.test || item.demo || item.view_count === undefined) return null;
  return <ViewedCount count={item.view_count} />;
}

const scopeText = { Website: 'traffic-website', Winkel: 'traffic-shop', 'Openbaar profiel': 'traffic-public-profile' } as const;

export function VisitorCounts({ scope, traffic }: { scope: keyof typeof scopeText; traffic: TrafficTotals }) {
  const t = useT();
  return <span className="visitor-counts" title={t('Unieke browsers zijn een schatting van het aantal bezoekers.')}>
    <strong><EditableCopy id={scopeText[scope]} /> {formatCount.format(traffic.views)} <EditableCopy id="traffic-views" /></strong>
    <span>{formatCount.format(traffic.visitors)} <EditableCopy id={traffic.visitors === 1 ? 'traffic-visitor' : 'traffic-visitors'} /> (<EditableCopy id="traffic-estimated" />)</span>
    <small><EditableCopy id="traffic-period" /></small>
  </span>;
}

export function StorefrontTraffic({ business, traffic }: { business: boolean; traffic: TrafficTotals }) {
  const t = useT();
  return <section className="storefront-traffic" aria-label={t(business ? 'Winkelstatistieken' : 'Profielstatistieken')}>
    <div className="storefront-traffic-heading">
      <h2>{t(business ? 'Winkelstatistieken' : 'Profielstatistieken')}</h2>
      <span><EditableCopy id="traffic-period" /></span>
    </div>
    <dl className="storefront-traffic-metrics">
      <div className="storefront-traffic-metric">
        <dt><span className="storefront-traffic-icon" aria-hidden="true"><Eye size={18} /></span>{t('Keer bekeken')}</dt>
        <dd>{formatCount.format(traffic.views)}</dd>
      </div>
      <div className="storefront-traffic-metric">
        <dt><span className="storefront-traffic-icon storefront-traffic-icon-visitors" aria-hidden="true"><UsersRound size={18} /></span>{t('Bezoekers (geschat)')}</dt>
        <dd>{formatCount.format(traffic.visitors)}</dd>
      </div>
    </dl>
  </section>;
}
