import { ListView, useListView } from './ListView';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { call, endpoint, errorText, post } from './client';

type MatchNotice = {
  id: string;
  listing_id: string;
  title: string;
  query: string;
  read_at: string | null;
};

export function Notifications({ userId, signIn, openListing }: {
  userId?: string; signIn: () => void; openListing: (id: string) => void;
}) {
  const [notices, setNotices] = useState<MatchNotice[]>();
  const view = useListView('matches');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    call<MatchNotice[]>('notifications', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setNotices(result); })
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [userId, attempt]);

  async function open(notice: MatchNotice) {
    setError('');
    setBusy(true);
    try {
      if (!notice.read_at) await call('notifications', post({ id: notice.id }));
      window.dispatchEvent(new Event('baiseri-refresh'));
      openListing(notice.listing_id);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  if (!userId) return <button className="secondary" onClick={signIn}>Log in om je meldingen te bekijken</button>;
  return <div>
    <ListView view={view} />
    {error && <p className="error" role="alert">{error}</p>}
    {!notices && error && <button className="secondary" onClick={() => { setError(''); setAttempt(attempt + 1); }}>Probeer opnieuw</button>}
    {!notices && !error && <p role="status">Passende advertenties laden…</p>}
    {notices?.length === 0 && <p className="empty">Je hebt nog geen passende advertenties.</p>}
    {!!notices?.length && <ul className="listing-list list-view-collection" data-list-view={view.mode}>{notices.map(notice => <li key={notice.id}>
      <button className="match-notice" disabled={busy} onClick={() => void open(notice)}>
        <span className="notice-icon match-photo"><Search aria-hidden />
          <img src={endpoint('photo',{id:notice.listing_id})} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />
        </span>
        <span><strong>{notice.title}</strong>
          <span className="notice-label">Zoekvraag: {notice.query}</span>
          {!notice.read_at && <span className="unread">Ongelezen</span>}
        </span>
      </button>
    </li>)}</ul>}
  </div>;
}
