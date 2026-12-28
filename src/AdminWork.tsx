import { ListView, useListView } from './ListView';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { call, errorText, post } from './client';
import { notificationDate } from './AdminNotificationStatus';

const categories = { website: 'Websitebeheer', issue: 'Probleem opgelost', customer: 'Klantverzoek' };
const labels: Record<string, string> = {
  ...categories, email: 'Herinnering', role: 'Beheerdersrol', moderation: 'Advertentiemelding', module: 'Moduleaanvraag',
};
type Work = {
  items: { id: string; actor_name: string; kind: string; summary: string; minutes: number | null; created_at: string }[];
  totals: { actor: string; name: string; minutes: number | null; actions: number }[];
  more: boolean;
};

export function AdminWork() {
  const view = useListView('admin-work');
  const [days, setDays] = useState('30');
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<Work>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const submission = useRef<{ key: string; id: string } | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    call<Work>('admin-dashboard', { signal: controller.signal }, { section: 'work', days, page: String(page) })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [days, page, version]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const work = { kind: fields.get('kind'), summary: String(fields.get('summary')).trim(), minutes: Number(fields.get('minutes')) };
    const key = JSON.stringify(work);
    if (submission.current?.key !== key) submission.current = { key, id: crypto.randomUUID() };
    setError('');
    setStatus('');
    setBusy(true);
    try {
      await call('admin-dashboard', post({ action: 'save-work', id: submission.current.id, ...work }));
      submission.current = undefined;
      form.reset();
      setPage(0);
      setVersion(current => current + 1);
      setStatus('Werk geregistreerd.');
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return <div data-guide="admin-work">
    <ListView view={view} />
    <form className="dashboard-panel admin-work-form" onSubmit={save}>
      <h3>Werk registreren</h3>
      <label>Categorie<select name="kind">{Object.entries(categories).map(([id, label]) =>
        <option value={id} key={id}>{label}</option>)}</select></label>
      <label>Resultaat<textarea name="summary" maxLength={500} required rows={3} /></label>
      <label>Bestede minuten<input name="minutes" type="number" min="1" max="720" required /></label>
      <button className="primary" type="submit" disabled={busy}>{busy ? 'Opslaan…' : 'Werk opslaan'}</button>
    </form>
    <label>Periode<select value={days} onChange={event => {
      setDays(event.target.value); setPage(0); setData(undefined); setError('');
    }}>
      <option value="7">Laatste 7 dagen</option><option value="30">Laatste 30 dagen</option><option value="90">Laatste 90 dagen</option>
    </select></label>
    {error && <p className="error" role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
    {!data && !error && <p role="status">Werkoverzicht laden…</p>}
    {data && <>
      <h3>Totaal per beheerder</h3>
      {data.totals.length ? <ul className="account-rows admin-work-rows list-view-collection" data-list-view={view.mode}>{data.totals.map(total =>
        <li key={total.actor}><strong>{total.name}</strong>
          <span>{total.actions} {total.actions === 1 ? 'activiteit' : 'activiteiten'} · {Math.floor((total.minutes ?? 0) / 60)} u {(total.minutes ?? 0) % 60} min geregistreerd</span></li>
      )}</ul> : <p>Geen werk geregistreerd in deze periode.</p>}
      {data.items.length > 0 && <>
        <h3>Activiteiten</h3>
        <ul className="account-rows admin-work-rows list-view-collection" data-list-view={view.mode}>{data.items.map(item =>
          <li key={item.id}><strong>{labels[item.kind] ?? item.kind} · {item.actor_name}</strong>
            <span>{item.summary}</span>
            <small>{notificationDate(item.created_at)}{item.minutes !== null && ' · ' + item.minutes + ' min'}</small></li>
        )}</ul>
      </>}
      {(page > 0 || data.more) && <div className="admin-actions">
        <button className="secondary" type="button" disabled={page === 0} onClick={() => { setPage(page - 1); setData(undefined); }}>Vorige</button>
        <button className="secondary" type="button" disabled={!data.more} onClick={() => { setPage(page + 1); setData(undefined); }}>Volgende</button>
      </div>}
    </>}
  </div>;
}
