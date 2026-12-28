import { formatMoney, isCurrency, type Currency } from './currency';
import { MessageCircle, Search, Tags } from 'lucide-react';
import { ListView, useListView } from './ListView';
import { useEffect, useRef, useState } from 'react';
import { categories, districts } from './catalog';
import { call, errorText, post } from './client';
import { ProfileAvatar, profilePhotoUrl } from './ProfileAppearance';
import { Options } from './Seller';
import { useT } from './Locale';
import './opportunities.css';

export type Opportunity = { firstName?: string | null; avatar_revision?: number | null; id: string; query: string; category: string; district: string; created_at: string; budget_amount?: string | null; budget_currency?: Currency | null };
type Result = { entries: Opportunity[]; skippedCount: number; availableCount: number; total: number };
const date = new Intl.DateTimeFormat('nl-SR', { dateStyle: 'medium', timeZone: 'America/Paramaribo' });

export function Opportunities({ signedIn, signIn, respond, featured, message }: {
  signedIn: boolean; signIn: () => void; respond: (item: Opportunity) => void;
  featured?: string; message: (id: string) => void;
}) {
  const t = useT();
  const [category, setCategory] = useState('');
  const [district, setDistrict] = useState('');
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState('');
  const [skipped, setSkipped] = useState(false);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<Result>();
  const view = useListView('opportunities');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const pointed = useRef<string | undefined>(undefined);

  useEffect(() => {
    const timer = setTimeout(() => { setTerm(query.trim()); setPage(0); }, 230);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    call<Result>('opportunities', { signal: controller.signal }, {
      category, district, q: term, request: featured ?? '', page: String(page), view: skipped ? 'skipped' : 'active',
    }).then(data => {
      if (controller.signal.aborted) return;
      if (page > 0 && page * 50 >= data.total) {
        setPage(Math.max(0, Math.ceil(data.total / 50) - 1));
        return;
      }
      setResult(data);
      if (signedIn && !skipped && data.entries.length) {
        void call('alerts', post({ seen: data.entries.map(item => item.id) }))
          .then(() => window.dispatchEvent(new Event('baiseri-refresh'))).catch(() => {});
      }
    }).catch(reason => {
      if (!controller.signal.aborted) { setResult(undefined); setError(errorText(reason)); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [category, district, term, page, skipped, revision, signedIn, featured]);

  async function change(item: Opportunity) {
    if (!signedIn) return signIn();
    if (busy || loading) return;
    setBusy(true);
    setError('');
    try {
      await call('opportunities', post({ id: item.id, skipped: !skipped }));
      setRevision(value => value + 1);
      window.dispatchEvent(new Event('baiseri-refresh'));
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!featured || loading || pointed.current === featured) return;
    const card = document.getElementById('opportunity-' + featured);
    if (!card) return;
    pointed.current = featured;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'nearest' });
  }, [featured, loading, result]);

  const filtered = !!(category || district || term);
  return <section className="opportunity-page" aria-labelledby="opportunity-heading">
    <header className="opportunity-hero">
      <span className="opportunity-hero-icon"><Tags aria-hidden /></span>
      <div><h1 id="opportunity-heading">{t('Verkoopkansen')}</h1>
        <p>{t('Kijk wat mensen zoeken en maak geld. Heb je wat iemand zoekt? Maak een foto en bied het aan.')}</p>
      </div>
    </header>
    <div className="opportunity-board">
      {signedIn && <div className="segments opportunity-tabs" role="group" aria-label={t('Verkoopkansen')}>
        <button type="button" disabled={busy} aria-pressed={!skipped} onClick={() => { setSkipped(false); setPage(0); }}>
          {t('Beschikbaar')}{result && <span>{result.availableCount}</span>}
        </button>
        <button type="button" disabled={busy} aria-pressed={skipped} onClick={() => { setSkipped(true); setPage(0); }}>
          {t('Overgeslagen')}{result && <span>{result.skippedCount}</span>}
        </button>
      </div>}
      <div className="opportunity-controls">
        <label className="opportunity-query">{t('Zoek een verkoopkans')}
          <span><Search aria-hidden /><input type="search" maxLength={100} value={query} onChange={event => setQuery(event.target.value)}
            placeholder={t('Bijvoorbeeld thermostaat')} /></span>
        </label>
        <label>{t('Categorie')}<select value={category} onChange={event => { setCategory(event.target.value); setPage(0); }}>
          <Options choices={Object.keys(categories)} empty="Alle categorieën" />
        </select></label>
        <label>{t('District')}<select value={district} onChange={event => { setDistrict(event.target.value); setPage(0); }}>
          <Options choices={districts} empty="Alle districten" />
        </select></label>
      </div>
    </div>
    <div className="opportunity-results-heading"><strong role="status">{loading ? t('Verkoopkansen laden…') :
      result ? result.total + ' ' + t(result.total === 1 ? 'zoekvraag' : 'zoekvragen') : ''}
    </strong><ListView view={view} /></div>
    {error && <p className="error" role="alert">{error}</p>}
    {!result && error && <button className="secondary" type="button" onClick={() => setRevision(value => value + 1)}>{t('Probeer opnieuw')}</button>}
    {!loading && result?.entries.length === 0 && <p className="empty">{t(skipped
      ? filtered ? 'Geen overgeslagen zoekvragen voor deze selectie.' : 'Je hebt geen zoekvragen overgeslagen.'
      : filtered ? 'Geen beschikbare zoekvragen voor deze selectie.' : 'Geen beschikbare zoekvragen.')}</p>}
    {!loading && !!result?.entries.length && <ul className="listing-list list-view-collection opportunity-results" data-list-view={view.mode}>{result.entries.map(item =>
      <li id={'opportunity-' + item.id} tabIndex={featured === item.id ? -1 : undefined}
        className={'opportunity-card opportunity-request' + (featured === item.id ? ' opportunity-featured' : '')} key={item.id}>
        <ProfileAvatar className="opportunity-card-icon" fallback={<Tags aria-hidden />}
          src={signedIn && item.firstName && item.avatar_revision != null
            ? profilePhotoUrl(item.firstName, 'avatar', item.avatar_revision) : undefined} />
        <div className="opportunity-card-main">
          <p className="request-by">{signedIn && item.firstName ? '@' + item.firstName : t('Een koper')} {t('zoekt')}</p>
          <h2>{item.query}</h2>
          {item.budget_amount != null && isCurrency(item.budget_currency) &&
            <p className="opportunity-budget">{t('Budget tot')} <strong>{formatMoney(Number(item.budget_amount), item.budget_currency)}</strong></p>}
          <div className="opportunity-meta">
            {item.category && <span>{t(item.category)}</span>}
            {item.district && <span>{item.district}</span>}
            {item.created_at && <time dateTime={item.created_at}>{date.format(new Date(item.created_at))}</time>}
          </div>
        </div>
        <div className="opportunity-actions">
          {!skipped && <button className="primary opportunity-have" type="button" disabled={busy} onClick={() => respond(item)}>{t('Ik heb het')}</button>}
          <button className="secondary opportunity-skip" type="button" disabled={busy} onClick={() => void change(item)}>
            {t(skipped ? 'Toon weer' : 'Ik heb het niet')}
          </button>
          {!skipped && <button className="secondary opportunity-message" type="button" disabled={busy} onClick={() => message(item.id)}>
            <MessageCircle aria-hidden />{t('Stuur bericht')}
          </button>}
        </div>
      </li>)}</ul>}
    {!loading && result && (page > 0 || (page + 1) * 50 < result.total) && <div className="offer-actions">
      <button type="button" className="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('Vorige')}</button>
      <button type="button" className="secondary" disabled={(page + 1) * 50 >= result.total} onClick={() => setPage(page + 1)}>{t('Volgende')}</button>
    </div>}
  </section>;
}
