import { ListView, useListView } from './ListView';
import { useEffect, useState } from 'react';
import { call, errorText, post } from './client';
import { useT } from './Locale';
import { moduleEventLabels, sellerModules, type ModuleEvent, type SellerModule } from './sellerModules';

type Notice = { id: string; module: SellerModule; kind: ModuleEvent; unread: boolean; name?: string; created_at: string };
type Notices = { items: Notice[]; more: boolean };
const timestamp = new Intl.DateTimeFormat('nl-SR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Paramaribo' });

export function ModuleNotices({ count, openAdmin }: { count: number; openAdmin: () => void }) {
  const view = useListView('module-notices');
  const t = useT();
  const [result, setResult] = useState<Notices>();
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    call<Notices>('module-notices', { signal: controller.signal }, { page: String(page) })
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [count, page, attempt]);

  const unread = result?.items.filter(row => row.unread).map(row => row.id) ?? [];
  async function read() {
    setBusy(true); setError('');
    try {
      await call('module-notices', post({ ids: unread }));
      setResult(current => current && { ...current, items: current.items.map(row => ({ ...row, unread: false })) });
      window.dispatchEvent(new Event('baiseri-refresh'));
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return <section className="module-notices" data-guide="module-notices">
    <h2>{t('Modulemeldingen')}</h2>
    <ListView view={view} />
    {error && <p className="error" role="alert">{error}</p>}
    {!result && !error && <p role="status">Meldingen laden…</p>}
    {!result && error && <button type="button" className="secondary" onClick={() => {
      setError(''); setAttempt(n => n + 1);
    }}>{t('Probeer opnieuw')}</button>}
    {result?.items.length === 0 && <p>Je hebt nog geen modulemeldingen.</p>}
    {!!result?.items.length && <ul className="admin-registration-list list-view-collection" data-list-view={view.mode}>{result.items.map(row => <li key={row.id}>
      <strong>{t(moduleEventLabels[row.kind])}</strong>{row.unread && <span className="unread">Nieuw</span>}
      <small>{t(sellerModules[row.module].label)}{row.name && ' · ' + row.name} · <time dateTime={row.created_at}>
        {timestamp.format(new Date(row.created_at))}
      </time></small>
    </li>)}</ul>}
    {!!unread.length && <button type="button" className="secondary module-notices-read" disabled={busy} onClick={() => void read()}>
      Markeer getoonde meldingen als gelezen
    </button>}
    {result?.items.some(row => row.kind === 'requested') &&
      <button type="button" className="text-button module-notices-admin" onClick={openAdmin}>Open moduleaanvragen</button>}
    {(page > 0 || result?.more) && <div className="dashboard-pagination">
      <button type="button" className="secondary" disabled={page === 0 || busy} onClick={() => setPage(n => n - 1)}>Vorige</button>
      <span>Pagina {page + 1}</span>
      <button type="button" className="secondary" disabled={!result?.more || busy} onClick={() => setPage(n => n + 1)}>{t('Volgende')}</button>
    </div>}
  </section>;
}
