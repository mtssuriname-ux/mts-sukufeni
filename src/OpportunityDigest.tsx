import { useEffect, useState } from 'react';
import { call, errorText, post } from './client';
import { formatMoney, isCurrency } from './currency';
import type { Opportunity } from './Opportunities';

export type DigestEntry = Pick<Opportunity, 'id' | 'query' | 'district' | 'budget_amount' | 'budget_currency'>;
export type DailyOpportunityDigest = { id: string; unread: boolean; entries: DigestEntry[] };
type Preferences = { email: boolean; app: boolean };
type DigestState = Preferences & { digest: DailyOpportunityDigest | null };

export function useOpportunityDigest(active: boolean, userId?: string) {
  const [state, setState] = useState<{ owner: string; data: DigestState }>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!active || !userId) return;
    let controller: AbortController | undefined;
    function load() {
      if (!userId || document.hidden || !navigator.onLine) return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      call<DigestState>('opportunity-digest', { signal: request.signal })
        .then(data => { if (!request.signal.aborted) { setState({ owner: userId, data }); setError(''); } })
        .catch(reason => { if (!request.signal.aborted) setError(errorText(reason)); });
    }
    load();
    const timer = window.setInterval(load, 60_000);
    window.addEventListener('baiseri-refresh', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('baiseri-refresh', load);
      document.removeEventListener('visibilitychange', load);
      controller?.abort();
    };
  }, [active, userId]);
  return { data: state?.owner === userId ? state?.data : undefined, error };
}

export function readOpportunityDigest(id: string) {
  return call('opportunity-digest', post({ operation: 'read', id }))
    .then(() => { window.dispatchEvent(new Event('baiseri-refresh')); }).catch(() => {});
}

export function OpportunityDigestList({ entries, open }: { entries: DigestEntry[]; open: (id: string) => void }) {
  return <ul className="opportunity-digest-list">{entries.map(entry => <li key={entry.id}>
    <button type="button" className="text-button" onClick={() => open(entry.id)}>{entry.query}</button>
    {entry.district && <small>{entry.district}</small>}
    {entry.budget_amount != null && isCurrency(entry.budget_currency) &&
      <small>Budget tot {formatMoney(Number(entry.budget_amount), entry.budget_currency)}</small>}
  </li>)}</ul>;
}

export function OpportunityDigestPanel({ userId, open }: { userId: string; open: (id: string) => void }) {
  const { data, error } = useOpportunityDigest(true, userId);
  const [draft, setDraft] = useState<Preferences>();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [failure, setFailure] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(() => location.hash === '#meldingsinstellingen');
  const choices = draft ?? data;
  const digest = data?.digest;

  async function save() {
    if (!choices || saving) return;
    setSaving(true);
    setFeedback('');
    try {
      await call('opportunity-digest', post({ email: choices.email, app: choices.app }));
      setFailure(false);
      setFeedback('Meldingsinstellingen opgeslagen.');
      window.dispatchEvent(new Event('baiseri-refresh'));
    } catch (reason) {
      setFailure(true);
      setFeedback(errorText(reason));
    } finally { setSaving(false); }
  }

  return <section className="opportunity-digest-panel">
    {digest && <div className="slot-panel">
      <h2>Dagoverzicht verkoopkansen</h2>
      <OpportunityDigestList entries={digest.entries} open={id => {
        if (digest.unread) void readOpportunityDigest(digest.id);
        open(id);
      }} />
      {digest.unread && data.app && <button className="secondary" type="button" onClick={() => void readOpportunityDigest(digest.id)}>
        Markeer als gelezen
      </button>}
    </div>}
    <details id="meldingsinstellingen" open={settingsOpen} onToggle={event => setSettingsOpen(event.currentTarget.open)}>
      <summary>Meldingsinstellingen</summary>
      {error && <p role="alert" className="error">{error}</p>}
      {choices && <form onSubmit={event => { event.preventDefault(); void save(); }}>
        <p>Ontvang rond 09.00 uur een overzicht als er nieuwe verkoopkansen voor je zijn.</p>
        <label className="checkbox"><input type="checkbox" checked={choices.email} disabled={saving}
          onChange={event => setDraft({ email: event.target.checked, app: choices.app })} /> Dagoverzicht per e-mail</label>
        <label className="checkbox"><input type="checkbox" checked={choices.app} disabled={saving}
          onChange={event => setDraft({ email: choices.email, app: event.target.checked })} /> Dagoverzicht in de app</label>
        <button className="secondary" type="submit" disabled={saving}>{saving ? 'Opslaan…' : 'Meldingsinstellingen opslaan'}</button>
        {feedback && <p role={failure ? 'alert' : 'status'} className={failure ? 'error' : undefined}>{feedback}</p>}
      </form>}
    </details>
  </section>;
}
