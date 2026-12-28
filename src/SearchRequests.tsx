import { prohibitedAdultOfferMessage, prohibitedTradeMessage } from './marketRules';
import { formatMoney, isCurrency, type Currency } from './currency';
import { CurrencyChoices } from './Pricing';
import { Pencil } from 'lucide-react';
import { categories, districts } from './catalog';
import { Options } from './Seller';
import { ListView, useListView } from './ListView';
import { EditableCopy } from './SiteCopyEditor';
import { useT } from './Locale';
import { say } from './Feni';
import { useEffect, useRef, useState } from 'react';
import { call, errorText, post } from './client';

type Scope = { q: string; district: string; category: string };
export type SearchRequest = {
  id: string;
  query: string;
  district: string;
  category: string;
  expires_at: string;
  show_first_name: boolean;
  budget_amount?: string | null;
  budget_currency?: Currency | null;
  status: 'active' | 'expired' | 'fulfilled' | 'cancelled';
};

const labels = { active: 'Actief', expired: 'Verlopen', fulfilled: 'Gevonden', cancelled: 'Gesloten' };
const date = new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeZone: 'America/Paramaribo' });

function scopeLabel(district: string, category: string) {
  return [category || 'Alle categorieën', district || 'Alle districten'].join(' · ');
}

export function RequestOffer({ scope, userId, signIn, onSaved, editable = false, existing, onCancel }: {
  scope: Scope; userId?: string; signIn?: () => void; onSaved: (request: SearchRequest) => void; editable?: boolean;
  existing?: SearchRequest; onCancel?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submission = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => submission.current?.abort(), [userId]);

  const [showFirstName,setShowFirstName] = useState(existing?.show_first_name ?? false);
  const [budgetAmount, setBudgetAmount] = useState(existing?.budget_amount ?? '');
  const [budgetCurrency, setBudgetCurrency] = useState<Currency>(existing?.budget_currency ?? 'SRD');
  const [draftCategory, setDraftCategory] = useState(scope.category);
  const [draftDistrict, setDraftDistrict] = useState(scope.district);
  const [draftQuery, setDraftQuery] = useState(scope.q);
  const query = editable || existing ? draftQuery.trim() : scope.q;
  async function save() {
    if (!query || submission.current) return;
    if (!userId) {
      signIn?.();
      return;
    }
    const controller = new AbortController();
    submission.current = controller;
    setError('');
    setBusy(true);
    try {
      const saved = await call<SearchRequest>('search-requests', {
        ...post({
          operation: existing ? 'edit' : 'create', id: existing?.id, showFirstName, query,
          district: existing ? draftDistrict : scope.district, category: existing ? draftCategory : scope.category, budgetAmount, budgetCurrency,
        }),
        confirmAdult: existing ? 'Na je bevestiging slaan we je zoekvraag op.' :
          'Na je bevestiging plaatsen we deze zoekvraag en openen we Mijn zoekvragen.',
        signal: controller.signal,
      });
      if (!controller.signal.aborted) onSaved(saved);
    } catch (error) {
      if (!controller.signal.aborted) setError(errorText(error));
    } finally {
      if (submission.current === controller) {
        submission.current = undefined;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }

  return <form className="request-offer" onSubmit={event => { event.preventDefault(); void save(); }}>
    {(editable || existing) && <label><EditableCopy id="search-request-question" inLabel />
      <input autoFocus={!!existing} required maxLength={100} value={draftQuery} disabled={busy} onChange={event => setDraftQuery(event.target.value)}
        placeholder="Bijvoorbeeld een laptop of een schilder" />
    </label>}
    {existing ? <small className="field-hint">Laat je naam, adres en contactgegevens weg.</small> :
      <p>Na plaatsing is je zoekvraag 30 dagen zichtbaar voor anderen bij Verkoopkansen. Laat je naam, adres en contactgegevens weg.</p>}
    <small className="field-hint">{prohibitedAdultOfferMessage} {prohibitedTradeMessage}</small>
    {!editable && !existing && <p><strong>{scope.q}</strong><br />{scopeLabel(scope.district, scope.category)}</p>}
    {existing && <div className="request-edit-scope">
      <label>Categorie<select value={draftCategory} disabled={busy} onChange={event => setDraftCategory(event.target.value)}>
        <Options choices={Object.keys(categories)} empty="Alle categorieën" />
      </select></label>
      <label>District<select value={draftDistrict} disabled={busy} onChange={event => setDraftDistrict(event.target.value)}>
        <Options choices={districts} empty="Alle districten" />
      </select></label>
    </div>}
    <fieldset className="request-budget">
      <legend>Maximumbudget (optioneel)</legend>
      <label>Bedrag<input inputMode="decimal" maxLength={12} pattern="[0-9]{1,9}([.,][0-9]{1,2})?"
        value={budgetAmount} disabled={busy} onChange={event => setBudgetAmount(event.target.value)} /></label>
      <label>Valuta<select value={budgetCurrency} disabled={busy} onChange={event => {
        if (isCurrency(event.target.value)) setBudgetCurrency(event.target.value);
      }}><CurrencyChoices /></select></label>
    </fieldset>
    <label className="checkbox"><input type="checkbox" checked={showFirstName} disabled={busy}
      onChange={e=>setShowFirstName(e.target.checked)}/> Toon mijn gebruikersnaam aan ingelogde gebruikers</label>
    <div className={existing ? 'request-edit-actions' : undefined}>
      <button className={editable || existing ? 'primary' : 'secondary'} type="submit" disabled={busy || !query}>
        {busy ? 'Opslaan…' : existing ? 'Wijzigingen opslaan' : 'Plaats een zoekvraag'}
      </button>
      {existing && <button className="secondary" type="button" disabled={busy} onClick={onCancel}>Annuleren</button>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </form>;
}

function RequestConfirmation({ request }: { request: SearchRequest }) {
  return <div className={request.status === 'active' ? 'success request-confirmation' : 'empty request-confirmation'} role="status">
    <strong>{request.query}</strong>
    {request.status === 'active' ? <p>Je zoekvraag staat online bij Verkoopkansen en is zichtbaar voor anderen tot {date.format(new Date(request.expires_at))}.</p>
      : request.status === 'expired' ? <p>Je hebt deze zoekvraag al. Ze is verlopen. Kies hieronder Verleng met 30 dagen om ze weer zichtbaar te maken.</p>
        : <p>Deze zoekvraag is afgesloten.</p>}
  </div>;
}

export function NewSearchRequest({ userId, signIn, onSaved }: {
  userId?: string; signIn: () => void; onSaved: (request: SearchRequest) => void;
}) {
  return <section>
    <h1><EditableCopy id="search-request-create" /></h1>
    <RequestOffer editable scope={{ q: '', district: '', category: '' }} userId={userId} signIn={signIn} onSaved={onSaved} />
  </section>;
}

export function MySearchRequests({ onCreate, openMatches, confirmed, userId }: {
  userId: string; onCreate: () => void; openMatches: () => void; confirmed?: SearchRequest;
}) {
  const view = useListView('requests');
  const t = useT();
  const [requests, setRequests] = useState<SearchRequest[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [editingId, setEditingId] = useState<string>();
  const [updatedId, setUpdatedId] = useState<string>();
  const editButton = useRef<HTMLButtonElement | null>(null);
  function closeEditor() {
    setEditingId(undefined);
    requestAnimationFrame(() => editButton.current?.focus());
  }
  function savedEdit(changed: SearchRequest) {
    setRequests(current => current?.map(entry => entry.id === changed.id ? changed : entry));
    setUpdatedId(changed.id);
    closeEditor();
    window.dispatchEvent(new Event('baiseri-refresh'));
  }
  const updateRequest = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => updateRequest.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    call<SearchRequest[]>('search-requests', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setRequests(result); })
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [attempt]);

  async function update(id: string, operation: 'extend' | 'fulfilled' | 'cancelled' | 'visibility' | 'reopen', showFirstName?: boolean) {
    if (updateRequest.current) return;
    const controller = new AbortController();
    updateRequest.current = controller;
    setBusy(true);
    setError('');
    try {
      const changed = await call<SearchRequest>('search-requests', {
        ...post({ id, operation, showFirstName }), signal: controller.signal,
        confirmAdult: operation === 'reopen' ? 'Na je bevestiging zetten we deze zoekvraag terug bij Verkoopkansen.' : undefined,
      });
      if (controller.signal.aborted) return;
      setRequests(current => current?.map(entry => entry.id === id ? changed : entry));
      if (operation !== 'visibility') window.dispatchEvent(new Event('baiseri-refresh'));
      if (operation === 'fulfilled') say('Gevonden! 🎉 Fijn dat je hebt gevonden wat je zocht.', 'win');
      else if (operation === 'reopen') say('Je zoekvraag is weer zichtbaar bij Verkoopkansen.');
      else if (operation === 'visibility') say(changed.show_first_name ? 'Ingelogde gebruikers zien je gebruikersnaam bij deze zoekvraag.' : 'Je gebruikersnaam is verborgen bij deze zoekvraag.');
      else say(operation === 'extend' ? 'Zoekvraag verlengd.' : 'Zoekvraag afgesloten.');
    } catch (error) {
      if (controller.signal.aborted) return;
      setError(errorText(error));
    } finally {
      updateRequest.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const receipt = confirmed && (requests ? requests.find(entry => entry.id === confirmed.id) : confirmed);
  const entries = requests ?? (confirmed ? [confirmed] : undefined);
  return <section>
    <h1><EditableCopy id="profile-requests" /></h1>
    {receipt && <RequestConfirmation request={receipt} />}
    <p>Je eigen zoekvragen vind je hier. Andere gebruikers zien je actieve vragen bij Verkoopkansen.</p>
    <button className="text-button" type="button" onClick={openMatches}>Passende advertenties</button>
    <ListView view={view} />
    {error && <p className="error" role="alert">{error}</p>}
    {!requests && !error && <p role="status">Zoekvragen laden…</p>}
    {!requests && error && <button className="secondary" onClick={() => { setError(''); setAttempt(attempt + 1); }}>{t("Probeer opnieuw")}</button>}
    {requests?.length === 0 && <p>Je hebt nog geen zoekvragen.</p>}
    {requests && <button className="secondary requests-create" onClick={onCreate}>Plaats een zoekvraag</button>}
    {!!entries?.length && <ul className="listing-list list-view-collection" data-list-view={view.mode}>{entries.map(entry => <li key={entry.id} className="empty request-entry">
      <p className="request-by">{entry.status==='active'?'Jij zoekt':'Je zocht'}</p>
      <div className="request-title">
        <h2>{entry.query}</h2>
        {(entry.status === 'active' || entry.status === 'expired') && <button className="secondary request-edit"
          type="button" disabled={busy || !requests || editingId !== undefined} aria-expanded={editingId === entry.id}
          aria-label={t('Bewerk zoekvraag')} title={t('Bewerk zoekvraag')} onClick={event => {
            editButton.current = event.currentTarget;
            setError('');
            setUpdatedId(undefined);
            setEditingId(entry.id);
          }}><Pencil aria-hidden /></button>}
      </div>
      {updatedId === entry.id && <p className="request-updated" role="status">Zoekvraag bijgewerkt.</p>}
      {editingId === entry.id ? <RequestOffer key={entry.id} existing={entry} userId={userId}
        scope={{ q: entry.query, category: entry.category, district: entry.district }} onSaved={savedEdit} onCancel={closeEditor} /> : <>
      <p>{scopeLabel(entry.district, entry.category)}</p>
      {entry.budget_amount != null && isCurrency(entry.budget_currency) && <p>Budget tot <strong>{formatMoney(Number(entry.budget_amount), entry.budget_currency)}</strong></p>}
      <p><strong>{labels[entry.status]}</strong>{entry.status === 'active' && ' · Openbaar bij Verkoopkansen tot ' + date.format(new Date(entry.expires_at))}</p>
      {(entry.status==='active'||entry.status==='expired') && <label className="checkbox">
        <input type="checkbox" checked={entry.show_first_name} disabled={busy || !requests || editingId !== undefined}
          onChange={e=>void update(entry.id,'visibility',e.target.checked)}/> Toon mijn gebruikersnaam aan ingelogde gebruikers
      </label>}
      {entry.status === 'expired' && <>
        <p>Zoek je dit nog?</p>
        <button className="primary" disabled={busy || !requests || editingId !== undefined} onClick={() => void update(entry.id, 'extend')}>Verleng met 30 dagen</button>
      </>}
      {entry.status === 'fulfilled' && <button type="button" className="secondary request-reopen" disabled={busy || !requests || editingId !== undefined}
        onClick={() => void update(entry.id, 'reopen')}>Ik zoek dit nog steeds</button>}
      {(entry.status === 'active' || entry.status === 'expired') && <div className="listing-actions">
        <button className="secondary" disabled={busy || !requests || editingId !== undefined} onClick={() => void update(entry.id, 'fulfilled')}>Ik heb het gevonden</button>
        <button className="text-button centered" disabled={busy || !requests || editingId !== undefined} onClick={() => void update(entry.id, 'cancelled')}>Sluit zoekvraag</button>
      </div>}
      </>}
    </li>)}</ul>}
  </section>;
}
