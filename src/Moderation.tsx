import { ListView, useListView } from './ListView';
import { ReportQueue } from './UserReport';
import { SlotRequests } from './Slots';
import { say } from './Feni';
import { useEffect, useState } from 'react';
import { call, errorText, post } from './client';

type Report = {
  listing_id: string;
  reporter_id: string;
  title: string;
  description: string;
  seller_note?: string;
  status: string;
  reason: keyof typeof reasons;
  details: string;
  created_at: string;
  decision: 'hidden' | 'dismissed' | null;
  reviewed_at: string | null;
};
const reasons = { fraude: 'Mogelijke oplichting', verboden: 'Verboden artikel', misleidend: 'Misleidende informatie', anders: 'Andere reden' };

export function Moderation() {
  const view = useListView('reports');
  const [reviewed, setReviewed] = useState(false);
  const [reports, setReports] = useState<Report[]>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setReports(undefined);
    setError('');
    call<Report[]>('moderation', { signal: controller.signal }, { reviewed: reviewed ? '1' : '0' })
      .then(rows => { if (!controller.signal.aborted) setReports(rows); })
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [reviewed, revision]);

  async function decide(report: Report, decision: 'hidden' | 'dismissed') {
    if (decision === 'hidden' && !window.confirm(`Advertentie ‘${report.title}’ verwijderen uit de marktplaats?`)) return;
    setBusy(true);
    setError('');
    try {
      await call('moderation', post({ listingId: report.listing_id, reporterId: report.reporter_id, decision }));
      say(decision === 'hidden' ? 'Advertentie verborgen.' : 'Melding afgehandeld.');
      setRevision(value => value + 1);
    } catch (error) {
      say("Dat is niet gelukt. Bekijk de melding op deze pagina.", "oops");
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <h1>Moderatie</h1>
    <ListView view={view} />
    {!reviewed && <SlotRequests layout={view.mode} />}
    <div className="segments" aria-label="Meldingen filteren">
      <button type="button" disabled={busy} aria-pressed={!reviewed} onClick={() => setReviewed(false)}>Open</button>
      <button type="button" disabled={busy} aria-pressed={reviewed} onClick={() => setReviewed(true)}>Afgehandeld</button>
    </div>
    <ReportQueue key={String(reviewed)} reviewed={reviewed} layout={view.mode} />
    {error && <p className="error" role="alert">{error}</p>}
    {!reports && !error && <p role="status">Meldingen laden…</p>}
    {reports?.length === 0 && <p>Geen {reviewed ? 'afgehandelde' : 'open'} advertentiemeldingen.</p>}
    <ul className="listing-list list-view-collection" data-list-view={view.mode}>{reports?.map(report => <li key={report.listing_id + report.reporter_id}>
      <article className="offer-form">
        <strong>{report.title}</strong>
        {report.description && <p className="listing-description">{report.description}</p>}
        {report.seller_note && <p className="listing-description"><strong>Notitie van de verkoper</strong><br />{report.seller_note}</p>}
        <span>{reasons[report.reason]} · {new Date(report.created_at).toLocaleDateString('nl-SR')}</span>
        {report.details && <p className="listing-description">{report.details}</p>}
        {report.decision ? <small>
          {report.decision === 'hidden' ? 'Advertentie verborgen' : 'Melding afgehandeld'} · {new Date(report.reviewed_at!).toLocaleString('nl-SR')}
        </small> : <div className="offer-actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => void decide(report, 'dismissed')}>Melding afhandelen</button>
          {report.status !== 'removed' && <button type="button" className="primary" disabled={busy} onClick={() => void decide(report, 'hidden')}>Advertentie verbergen</button>}
        </div>}
      </article>
    </li>)}</ul>
  </section>;
}
