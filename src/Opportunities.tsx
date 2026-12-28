import { ListView, useListView } from './ListView';
import { useEffect, useState } from 'react';
import { categories } from './catalog';
import { call, errorText, post } from './client';
import { Options } from './Seller';

export type Opportunity = { firstName?: string | null; id: string; query: string; category: string; district: string };
type Result = { entries: Opportunity[]; skippedCount: number };

export function Opportunities({ signedIn, signIn, respond }: {
  signedIn: boolean; signIn: () => void; respond: (item: Opportunity) => void;
}) {
  const [category, setCategory] = useState('');
  const [skipped, setSkipped] = useState(false);
  const [result, setResult] = useState<Result>();
  const view = useListView('opportunities');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    setError('');
    call<Result>('opportunities', { signal: controller.signal }, { category, view: skipped ? 'skipped' : 'active' })
      .then(data => { if (controller.signal.aborted) return;
        setResult(data);
        if (signedIn && !skipped && data.entries.length) {
          void call('alerts',post({seen:data.entries.map(item=>item.id)}))
            .then(()=>window.dispatchEvent(new Event('baiseri-refresh'))).catch(()=>{});
        } })
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [category, skipped, revision, signedIn]);

  async function change(item: Opportunity) {
    if (!signedIn) return signIn();
    setBusy(true);
    setError('');
    try {
      await call('opportunities', post({ id: item.id, skipped: !skipped }));
      setRevision(value => value + 1);
      window.dispatchEvent(new Event('baiseri-refresh'));
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label="Verkoopkansen">
    <ListView view={view} />
    {signedIn && <div className="segments opportunity-filters">
      <button disabled={busy} aria-pressed={!skipped} onClick={() => setSkipped(false)}>Beschikbaar</button>
      <button disabled={busy} aria-pressed={skipped} onClick={() => setSkipped(true)}>
        Overgeslagen{result?.skippedCount ? ' (' + result.skippedCount + ')' : ''}
      </button>
    </div>}
    <label className="opportunity-filters">Categorie
      <select value={category} disabled={busy} onChange={event => setCategory(event.target.value)}>
        <Options choices={Object.keys(categories)} empty="Alle categorieën" />
      </select>
    </label>
    {error && <p className="error" role="alert">{error}</p>}
    {!result && error && <button className="secondary" onClick={() => setRevision(value => value + 1)}>Probeer opnieuw</button>}
    {!result && !error && <p role="status">Verkoopkansen laden…</p>}
    {result?.entries.length === 0 && <p className="empty">{skipped ? 'Je hebt geen zoekvragen overgeslagen.' : 'Geen beschikbare zoekvragen.'}</p>}
    {!!result?.entries.length && <ul className="listing-list list-view-collection opportunity-results" data-list-view={view.mode}>{result.entries.map(item => <li className="opportunity-card" key={item.id}>
      <p className="request-by">{signedIn && item.firstName ? item.firstName : 'Een koper'} zoekt</p>
      <h2>{item.query}</h2>
      <p>{item.category || 'Alle categorieën'} · {item.district || 'Alle districten'}</p>
      {!skipped && <button className="primary" disabled={busy} onClick={() => respond(item)}>Plaats passend aanbod</button>}
      <button className="text-button" disabled={busy} onClick={() => void change(item)}>
        {skipped ? 'Toon weer bij verkoopkansen' : 'Deze keer niet'}
      </button>
    </li>)}</ul>}
  </section>;
}
