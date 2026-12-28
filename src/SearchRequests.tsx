import { prohibitedAdultOfferMessage, prohibitedTradeMessage } from './marketRules';
import { ListView, useListView } from './ListView';
import { EditableCopy } from './SiteCopyEditor';
import { useT } from './Locale';
import { say } from './Feni';
import { useEffect, useState } from 'react';
import { call, errorText, post } from './client';

type Scope = { q: string; district: string; category: string };
export type SearchRequest = {
  id: string;
  query: string;
  district: string;
  category: string;
  expires_at: string;
  show_first_name: boolean;
  status: 'active' | 'expired' | 'fulfilled' | 'cancelled';
};

const labels = { active: 'Actief', expired: 'Verlopen', fulfilled: 'Gevonden', cancelled: 'Gesloten' };
const date = new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeZone: 'America/Paramaribo' });

function scopeLabel(district: string, category: string) {
  return [category || 'Alle categorieën', district || 'Alle districten'].join(' · ');
}

export function RequestOffer({ scope, userId, signIn, onSaved, editable = false }: {
  scope: Scope; userId?: string; signIn?: () => void; onSaved: (request: SearchRequest) => void; editable?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [showFirstName,setShowFirstName] = useState(false);
  const [draftQuery, setDraftQuery] = useState(scope.q);
  const query = editable ? draftQuery.trim() : scope.q;
  async function save() {
    if (!query || busy) return;
    if (!userId) {
      signIn?.();
      return;
    }
    setError('');
    setBusy(true);
    try {
      onSaved(await call<SearchRequest>('search-requests', post({
        operation: 'create', showFirstName, query, district: scope.district, category: scope.category,
      })));
      say("Zoekvraag bewaard! Ik laat je weten als er een match is.");
    } catch (error) {
      say("Dat is niet gelukt. Bekijk de melding op deze pagina.", "oops");
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <form className="request-offer" onSubmit={event => { event.preventDefault(); void save(); }}>
    {editable && <label><EditableCopy id="search-request-question" inLabel />
      <input required maxLength={100} value={draftQuery} disabled={busy} onChange={event => setDraftQuery(event.target.value)}
        placeholder="Bijvoorbeeld een laptop of een schilder" />
    </label>}
    <p>Je zoekvraag is 30 dagen openbaar bij Verkoopkansen. Laat je naam, adres en contactgegevens weg. Bekijk matches bij Berichten.</p>
    <small className="field-hint">{prohibitedAdultOfferMessage} {prohibitedTradeMessage}</small>
    {!editable && <p><strong>{scope.q}</strong><br />{scopeLabel(scope.district, scope.category)}</p>}
    <label className="checkbox"><input type="checkbox" checked={showFirstName} disabled={busy}
      onChange={e=>setShowFirstName(e.target.checked)}/> Toon mijn gebruikersnaam aan ingelogde gebruikers</label>
    <button className={editable ? 'primary' : 'secondary'} type="submit" disabled={busy || !query}>
      {busy ? 'Opslaan…' : 'Plaats een zoekvraag'}
    </button>
    {error && <p className="error" role="alert">{error}</p>}
  </form>;
}

export function RequestConfirmation({ request, openRequests }: {
  request: SearchRequest; openRequests: () => void;
}) {
  const t = useT();
  return <div className="success request-confirmation">
    <p role="status">
      {request.status === 'expired' ? 'Je hebt deze zoekvraag al. Verleng ze bij Mijn zoekvragen.' : 'Zoekvraag opgeslagen.'}
      <br /><strong>{request.query}</strong><br />{scopeLabel(request.district, request.category)}
    </p>
    <button className="secondary" onClick={openRequests}>{t("Mijn zoekvragen")}</button>
  </div>;
}

export function NewSearchRequest({ userId, signIn, openRequests }: {
  userId?: string; signIn: () => void; openRequests: () => void;
}) {
  const [saved, setSaved] = useState<SearchRequest>();
  return <section>
    <h1><EditableCopy id="search-request-create" /></h1>
    {saved ? <RequestConfirmation request={saved} openRequests={openRequests} /> :
      <RequestOffer editable scope={{ q: '', district: '', category: '' }} userId={userId} signIn={signIn} onSaved={setSaved} />}
  </section>;
}

export function MySearchRequests({ onCreate }: { onCreate: () => void }) {
  const view = useListView('requests');
  const t = useT();
  const [requests, setRequests] = useState<SearchRequest[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    call<SearchRequest[]>('search-requests', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setRequests(result); })
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [attempt]);

  async function update(id: string, operation: 'extend' | 'fulfilled' | 'cancelled' | 'visibility', showFirstName?: boolean) {
    setBusy(true);
    setError('');
    try {
      const changed = await call<SearchRequest>('search-requests', post({ id, operation, showFirstName }));
      setRequests(current => current?.map(entry => entry.id === id ? changed : entry));
      if (operation === 'fulfilled') say('Gevonden! 🎉 Fijn dat je hebt gevonden wat je zocht.', 'win');
      else if (operation === 'visibility') say(changed.show_first_name ? 'Ingelogde gebruikers zien je gebruikersnaam bij deze zoekvraag.' : 'Je gebruikersnaam is verborgen bij deze zoekvraag.');
      else say(operation === 'extend' ? 'Zoekvraag verlengd.' : 'Zoekvraag afgesloten.');
    } catch (error) {
      say("Dat is niet gelukt. Bekijk de melding op deze pagina.", "oops");
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <h1><EditableCopy id="profile-requests" /></h1>
    <ListView view={view} />
    <p>Passende advertenties verschijnen bij Berichten → Passende advertenties.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {!requests && !error && <p role="status">Zoekvragen laden…</p>}
    {!requests && error && <button className="secondary" onClick={() => { setError(''); setAttempt(attempt + 1); }}>{t("Probeer opnieuw")}</button>}
    {requests?.length === 0 && <p>Je hebt nog geen zoekvragen.</p>}
    {requests && <button className="secondary requests-create" onClick={onCreate}>Plaats een zoekvraag</button>}
    {!!requests?.length && <ul className="listing-list list-view-collection" data-list-view={view.mode}>{requests.map(entry => <li key={entry.id} className="empty request-entry">
      <p className="request-by">{entry.status==='active'?'Jij zoekt':'Je zocht'}</p>
      <h2>{entry.query}</h2>
      <p>{scopeLabel(entry.district, entry.category)}</p>
      <p>{labels[entry.status]}{entry.status === 'active' && ' tot ' + date.format(new Date(entry.expires_at))}</p>
      {(entry.status==='active'||entry.status==='expired') && <label className="checkbox">
        <input type="checkbox" checked={entry.show_first_name} disabled={busy}
          onChange={e=>void update(entry.id,'visibility',e.target.checked)}/> Toon mijn gebruikersnaam aan ingelogde gebruikers
      </label>}
      {entry.status === 'expired' && <>
        <p>Zoek je dit nog?</p>
        <button className="primary" disabled={busy} onClick={() => void update(entry.id, 'extend')}>Verleng met 30 dagen</button>
      </>}
      {(entry.status === 'active' || entry.status === 'expired') && <div className="listing-actions">
        <button className="secondary" disabled={busy} onClick={() => void update(entry.id, 'fulfilled')}>Ik heb het gevonden</button>
        <button className="text-button centered" disabled={busy} onClick={() => void update(entry.id, 'cancelled')}>Sluit zoekvraag</button>
      </div>}
    </li>)}</ul>}
  </section>;
}
