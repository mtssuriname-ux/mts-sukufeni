import type { ListViewMode } from './ListView';
import { useT } from './Locale';
import { useEffect, useState } from 'react';
import { call, errorText, post } from './client';
import { say } from './Feni';

type Slots = {used:number; capacity:number; verified:boolean; pending:boolean; declined:boolean};
type Review = Slots & {owner:string; name:string; requested:string};

export function useSellerSlots() {
  const [slots, setSlots] = useState<Slots>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    call<Slots>('slots',{signal:controller.signal}).then(setSlots)
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  },[attempt]);
  async function request() {
    setBusy(true);
    setError('');
    try {
      const next = await call<Slots>('slots',post({request:true}));
      setSlots(next);
      if (next.pending) say('Je aanvraag is naar de beheerder gestuurd.');
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  return { slots, busy, error, request, retry: () => { setError(''); setAttempt(value => value + 1); } };
}

export function SlotPanel({ slots, busy, error, request, retry, showStatus = false }: ReturnType<typeof useSellerSlots> & { showStatus?: boolean }) {
  const t = useT();
  if (!slots) return showStatus ? error ? <>
    <p className="error" role="alert">{error}</p>
    <button className="secondary" type="button" onClick={retry}>{t("Probeer opnieuw")}</button>
  </> : <p role="status">Advertentieplaatsen laden…</p> : null;
  return <aside className="slot-panel">
    <strong>{slots.used} van {slots.capacity} actieve advertenties</strong>
    <progress aria-label="Gebruikte advertentieplaatsen" max={slots.capacity} value={slots.used}/>
    <small>Producten en diensten delen dezelfde 50 basisplaatsen.</small>
    <details>
      <summary>Extra plaatsen verdienen</summary>
      <ul>
        <li>Bevestigd e-mailadres: +25{slots.verified ? ' (toegekend)' : ''}</li>
        <li>Profielfoto of bedrijfslogo: +5</li>
        <li>Coverfoto: +10</li>
      </ul>
    </details>
    {slots.pending ? <p>Je aanvraag voor extra plaatsen ligt bij de beheerder.</p> :
      slots.declined ? <p>Je aanvraag is afgewezen. Je kunt na 24 uur opnieuw een aanvraag doen.</p> :
      slots.used >= slots.capacity && <>
        <p>Je limiet is bereikt. Pauzeer een advertentie of vraag de beheerder om meer ruimte.</p>
        <button type="button" disabled={busy} className="secondary slot-request" onClick={request}>Vraag 50 extra plaatsen aan</button>
      </>}
    {showStatus && !slots.pending && !slots.declined && slots.used < slots.capacity &&
      <p>Je kunt 50 extra plaatsen aanvragen zodra je je limiet bereikt.</p>}
    {error && <p role="alert">{error}</p>}
  </aside>;
}

export function SellerSlots() {
  return <SlotPanel {...useSellerSlots()} />;
}

export function SlotRequests({ layout }: { layout: ListViewMode }) {
  const [rows,setRows] = useState<Review[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    call<Review[]>('slot-requests',{signal:controller.signal}).then(setRows)
      .catch(e => { if (!controller.signal.aborted) setError(errorText(e)); });
    return () => controller.abort();
  },[]);
  async function decide(row:Review,approve:boolean) {
    setBusy(true);
    setError('');
    try {
      setRows(await call<Review[]>('slot-requests',post({owner:row.owner,requested:row.requested,approve})));
      say(approve ? '50 extra plaatsen toegekend.' : 'Aanvraag afgewezen.', approve ? 'happy' : 'oops');
    } catch(e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  return <>
    {error && <p role="alert">{error}</p>}
    {!!rows.length && <div className="moderation-report-list list-view-collection" data-list-view={layout}>{rows.map(row => <article className="slot-panel" key={row.owner}>
      <strong>Meer plaatsen · {row.name}</strong>
      <small>{row.used} van {row.capacity} actief · E-mail {row.verified ? 'bevestigd' : 'onbevestigd'}</small>
      <div className="offer-actions">
        <button className="secondary" disabled={busy} onClick={() => decide(row,false)}>Afwijzen</button>
        <button className="primary" disabled={busy} onClick={() => decide(row,true)}>50 plaatsen toevoegen</button>
      </div>
    </article>)}</div>}
  </>;
}
