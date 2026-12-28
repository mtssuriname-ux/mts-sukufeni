import { useEffect, useState } from 'react';
import { errorText, type Draft } from './client';
import { readDrafts, removeDraft, type SavedDraft } from './drafts';
import { notificationDate } from './AdminNotificationStatus';
import { ListView, useListView } from './ListView';

export function Drafts({ owner, open, create }: { owner: string; open: (draft: Draft) => void; create: () => void }) {
  const view = useListView('drafts');
  const [rows, setRows] = useState<SavedDraft[]>();
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    readDrafts(owner).then(items => { if (active) setRows(items); })
      .catch(reason => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [owner]);

  async function discard(id: string) {
    setBusy(true);
    setError('');
    try {
      await removeDraft(owner, id);
      setRows(current => current?.filter(draft => draft.id !== id));
      setRemoving(undefined);
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return <section data-guide="drafts">
    <h1>Mijn concepten</h1>
    <p>Concepten worden bewaard in deze browser of app op dit apparaat.</p>
    <button type="button" className="secondary drafts-new" onClick={create}>Nieuwe advertentie</button>
    <ListView view={view} />
    {error && <p className="error" role="alert">{error}</p>}
    {!rows && !error && <p role="status">Concepten laden…</p>}
    {rows?.length === 0 && <p>Je hebt nog geen concepten.</p>}
    {!!rows?.length && <ul className="listing-list list-view-collection" data-list-view={view.mode}>
      {rows.map(draft => <li key={draft.id} className="dashboard-panel draft-card">
        <h2>{draft.fields.title?.trim() || (draft.fields.category === 'Diensten' ? 'Dienst zonder titel' : 'Advertentie zonder titel')}</h2>
        <small>{[draft.fields.category, draft.savedAt && notificationDate(new Date(draft.savedAt).toISOString())].filter(Boolean).join(' · ')}</small>
        {removing === draft.id ? <div className="offer-actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => void discard(draft.id)}>Concept verwijderen</button>
          <button type="button" className="text-button" disabled={busy} onClick={() => setRemoving(undefined)}>Annuleren</button>
        </div> : <div className="offer-actions">
          <button type="button" className="secondary" onClick={() => open(draft)}>Verder werken</button>
          <button type="button" className="text-button" onClick={() => setRemoving(draft.id)}>Verwijderen</button>
        </div>}
      </li>)}
    </ul>}
  </section>;
}
