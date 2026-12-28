import { useEffect, useRef, useState, type FormEvent } from 'react';
import { call, errorText, post, showAdultConfirmation } from './client';
import { formatMoney, type Currency } from './currency';
import { isPosPayment, posPayments, type PosPayment } from './pos';
import { say } from './Feni';
import './shared-stock.css';

const dateTime = new Intl.DateTimeFormat('nl-SR', { timeZone: 'America/Paramaribo', dateStyle: 'short', timeStyle: 'short' });
const stockEvent = 'sukufeni-stock-updated';
export function announceStockChange() { window.dispatchEvent(new Event(stockEvent)); }

type StockRow = { id: string; name: string; stock: number; reserved: number; batch_size: number | null; revision: number };
type Today = { items: StockRow[]; more: boolean; movements: { id: string; name: string; kind: 'prepare'|'carry'|'write-off'; quantity: number }[] };
type Movement = { action: 'movement'; id: string; itemId: string; kind: 'prepare'|'carry'|'write-off'; quantity?: number; revision?: number };
const movementLabels = { prepare: 'Toegevoegd', carry: 'Meegenomen naar morgen', 'write-off': 'Afgeboekt' };

export function StockToday() {
  const [data, setData] = useState<Today>();
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [confirm, setConfirm] = useState<string>();
  const [pending, setPending] = useState<Movement>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    call<Today>('seller-pos', { signal: controller.signal }, { section: 'today', page: String(page) })
      .then(next => { if (!controller.signal.aborted) setData(next); })
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [page, version]);

  async function apply(operation: Movement) {
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/market?action=seller-pos', post(operation));
      if (!response.ok) {
        if (response.status < 500) { setPending(undefined); setConfirm(undefined); setVersion(v => v+1); }
        const result = await response.json().catch(() => null);
        throw new Error(result?.message ?? 'Verbinding onderbroken. Probeer dezelfde handeling opnieuw.');
      }
      const result = await response.json();
      if (result.ok !== true) throw new Error('Bevestiging ontbreekt. Probeer dezelfde handeling opnieuw.');
      setPending(undefined); setConfirm(undefined);
      if (operation.kind === 'prepare') setAmounts(previous => ({ ...previous, [operation.itemId]: Number.NaN }));
      setMessage('Voorraad bijgewerkt.'); setVersion(v => v+1); announceStockChange();
      if (operation.kind === 'prepare') say('Bereiding toegevoegd!', 'win');
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  function change(item: StockRow, kind: Movement['kind'], quantity?: number) {
    if (pending || busy) return;
    const change: Movement = { action:'movement', id:crypto.randomUUID(), itemId:item.id, kind, quantity, revision:item.revision };
    setPending(change); void apply(change);
  }
  return <section className="shared-stock" data-guide="stock-today">
    <h3>Vandaag</h3>
    <p>Stel een aantal per bereiding in bij Voorraad. Je kunt dat aantal hier per keer aanpassen.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {pending && !busy && <button type="button" className="secondary" onClick={() => void apply(pending)}>Opnieuw proberen</button>}
    {!data && !error && <p role="status">Voorraad laden…</p>}
    {!data && error && <button className="secondary" type="button" onClick={() => { setError(''); setVersion(v=>v+1); }}>Vernieuwen</button>}
    {data?.items.length === 0 && <p>Je hebt nog geen actieve voorraadartikelen.</p>}
    <ul className="pos-rows">
      {data?.items.map(item => {
        const available = item.stock - item.reserved;
        const quantity = amounts[item.id] === undefined || Number.isNaN(amounts[item.id]) ? item.batch_size : amounts[item.id];
        return <li key={item.id} className="shared-stock-row">
          <strong>{item.name}</strong>
          <p>{available ? available + ' beschikbaar' : 'Uitverkocht'}{item.reserved > 0 && ' · ' + item.reserved + ' gereserveerd'}</p>
          {item.batch_size && <form className="shared-stock-actions" onSubmit={event => {
            event.preventDefault(); if (quantity !== null) change(item, 'prepare',quantity);
          }}>
            <label>Stuks per bereiding<input required min={1} max={10000} type="number" value={quantity ?? ''}
              onChange={event => setAmounts(previous => ({ ...previous,[item.id]: Number(event.target.value) }))} /></label>
            <button type="submit" className="primary" disabled={busy || !!pending}>Bereiding toevoegen</button>
          </form>}
          {available > 0 && <div className="shared-stock-actions">
            <button className="secondary" type="button" disabled={busy || !!pending} onClick={() => change(item,'carry')}>Meenemen naar morgen</button>
            <button className="text-button" type="button" disabled={busy || !!pending}
              onClick={() => setConfirm(current => current === item.id ? undefined : item.id)}>Afboeken</button>
          </div>}
          {confirm === item.id && <div className="shared-stock-actions">
            <p>Boek {available} vrije stuks af. Gereserveerde stuks blijven voor de klant staan.</p>
            <button type="button" className="secondary" disabled={busy || !!pending} onClick={() => change(item,'write-off')}>Bevestig afboeking</button>
            <button type="button" className="text-button" disabled={busy || !!pending} onClick={() => setConfirm(undefined)}>Annuleren</button>
          </div>}
        </li>;
      })}
    </ul>
    {data && (page > 0 || data.more) && <div className="shared-stock-actions">
      {page > 0 && <button className="secondary" disabled={busy || !!pending} onClick={() => setPage(p => p-1)}>Vorige</button>}
      {data.more && <button className="secondary" disabled={busy || !!pending} onClick={() => setPage(p => p+1)}>Volgende</button>}
    </div>}
    {!!data?.movements.length && <>
      <h3>Voorraadlog van vandaag</h3>
      <ul className="pos-rows">{data.movements.map(move => <li className="shared-stock-log" key={move.id}>
        <strong>{move.name}</strong><span>{movementLabels[move.kind]} · {move.quantity} stuks</span>
      </li>)}</ul>
    </>}
  </section>;
}

type Offer = { available:number; price_cents:number; currency:Currency; district:string };
type Reservation = { id:string; action:'reserve'; listing:string; quantity:number; price_cents:number; currency:Currency };

export function ListingPickup({ listingId, userId, signIn }: { listingId:string; userId?:string; signIn?:()=>void }) {
  const [offer, setOffer] = useState<Offer|null>();
  const [quantity, setQuantity] = useState(1);
  const [pending, setPending] = useState<Reservation>();
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let controller: AbortController | undefined;
    function refresh() {
      if (document.hidden) return;
      controller?.abort();
      const request = new AbortController();
      controller=request;
      call<{offer: Offer|null}>('pickup-orders',{signal:request.signal},{section:'offer',listing:listingId})
        .then(data => { if (!request.signal.aborted) setOffer(data.offer); })
        .catch(() => { /* Keep the last offer visible; the server checks every order. */ });
    }
    refresh();
    const timer=window.setInterval(refresh,30000);
    window.addEventListener(stockEvent,refresh);
    window.addEventListener('focus',refresh);
    return () => {
      controller?.abort(); clearInterval(timer);
      window.removeEventListener(stockEvent,refresh); window.removeEventListener('focus',refresh);
    };
  },[listingId]);

  async function reserve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId) { signIn?.(); return; }
    if (!offer || busyRef.current) return;
    const order: Reservation = pending ?? { id:crypto.randomUUID(),action:'reserve',listing:listingId,
      quantity,price_cents:offer.price_cents,currency:offer.currency };
    busyRef.current=true; setBusy(true); setError(''); setMessage(''); setPending(order);
    try {
      const response=await fetch('/api/market?action=pickup-orders',post(order));
      if (response.status < 500 && !response.ok) { setPending(undefined); announceStockChange(); }
      const result=await response.json();
      showAdultConfirmation(response.status, result.code);
      if (!response.ok || result.ok !== true) throw new Error(result.message ?? 'Bevestiging ontbreekt. Probeer dezelfde bestelling opnieuw.');
      setPending(undefined); setMessage('Gereserveerd. Bekijk je bestelling via Profiel → Bestellingen.'); announceStockChange();
      say('Je bestelling is gereserveerd!', 'win');
    } catch (reason) { setError(errorText(reason)); }
    finally { busyRef.current=false; setBusy(false); }
  }

  if (!offer) return null;
  return <section data-guide="pickup-order" className="shared-stock pickup-offer">
    <h2>Bestel voor afhalen</h2>
    <p>{offer.available ? offer.available+' beschikbaar' : 'Uitverkocht'} · {formatMoney(offer.price_cents/100,offer.currency)} per stuk</p>
    <p>Afhalen in {offer.district}. Je betaalt bij het afhalen.</p>
    {(offer.available > 0 || pending) && <form onSubmit={reserve} className="shared-stock-actions">
      <label>Aantal<input type="number" min={1} max={Math.max(1,Math.min(100,offer.available))} value={quantity}
        onChange={event => setQuantity(Number(event.target.value))} required disabled={busy || !!pending || !userId} /></label>
      <button className="primary" disabled={busy || (!userId && !signIn)}>
        {pending ? 'Bestelling opnieuw bevestigen' : userId ? 'Reserveer voor afhalen' : 'Log in om te bestellen'}
      </button>
    </form>}
    {message && <p role="status">{message}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}

type Order = { id:string; item_name:string; listing_id:string; quantity:number; price_cents:number; currency:Currency;
  status:'reserved'|'cancelled'|'collected'; created_at:string; contact_name:string|null; unread?:boolean };
type Orders = { orders:Order[]; more:boolean };
const orderLabels={reserved:'Gereserveerd',cancelled:'Geannuleerd',collected:'Afgehaald'};

export function PickupOrders({ seller = false, focusOrder }: { seller?: boolean; focusOrder?: string }) {
  const [data,setData]=useState<Orders>();
  const [page,setPage]=useState(0);
  const [version,setVersion]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [selected,setSelected]=useState<{ id:string; action:'cancelled'|'collected' }>();
  const [payment,setPayment]=useState<PosPayment>('cash');
  useEffect(()=>{
    const controller=new AbortController();
    call<Orders>('pickup-orders',{signal:controller.signal},{section:seller?'seller':'buyer',page:String(page),...(focusOrder && {order:focusOrder})})
      .then(next=>{if(!controller.signal.aborted)setData(next);})
      .catch(reason=>{if(!controller.signal.aborted)setError(errorText(reason));});
    return ()=>controller.abort();
  },[seller,page,version,focusOrder]);

  async function markRead(id: string) {
    setBusy(true);
    setError('');
    try {
      await call('pickup-orders', post({ action:'read', id }));
      setData(current => current && ({ ...current, orders: current.orders.map(order => order.id === id ? { ...order, unread:false } : order) }));
      window.dispatchEvent(new Event('baiseri-refresh'));
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  async function finish(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy) return;
    setBusy(true);setError('');setMessage('');
    try {
      const result = await call<{ ok: boolean }>('pickup-orders',post({ ...selected,payment }));
      if (result.ok !== true) throw new Error('Bevestiging ontbreekt. Probeer opnieuw.');
      if (selected.action === 'collected') say('Afhaalverkoop afgerond!', 'win', undefined, 'sale');
      setMessage(selected.action==='collected'?'Afgehaald en geboekt bij Verkopen.':'Bestelling geannuleerd. De stuks zijn weer beschikbaar.');
      setSelected(undefined);setVersion(v=>v+1);announceStockChange();
    } catch(reason) {setError(errorText(reason));}
    finally {setBusy(false);}
  }
  return <section className="shared-stock" data-guide={seller?'pickup-sales':'pickup-order'}>
    <h3>{seller?'Afhaalbestellingen':'Mijn bestellingen'}</h3>
    <button type="button" className="secondary" onClick={()=>{setError('');setVersion(v=>v+1);}}>Vernieuwen</button>
    {error&&<p role="alert" className="error">{error}</p>}
    {message&&<p role="status">{message}</p>}
    {!data&&!error&&<p role="status">Bestellingen laden…</p>}
    {data?.orders.length===0&&<p>Er zijn nog geen afhaalbestellingen.</p>}
    <ul className="pos-rows">{data?.orders.map(order=><li className="shared-stock-row" key={order.id}>
      <strong>{order.quantity} × {order.item_name}</strong>
      <p>{formatMoney(order.price_cents*order.quantity/100,order.currency)} · {orderLabels[order.status]}</p>
      <small>{dateTime.format(new Date(order.created_at))}{order.contact_name
        ? ' · ' + (seller ? 'Koper' : 'Verkoper') + ' @' + order.contact_name : ''}</small>
      {order.unread && <div className="shared-stock-actions"><span className="unread">Nieuwe melding</span>
        <button type="button" className="text-button" onClick={() => void markRead(order.id)} disabled={busy}>Markeer als gelezen</button>
      </div>}
      {order.status==='reserved'&&<div className="shared-stock-actions">
        {seller&&<button type="button" className="primary" disabled={busy} onClick={()=>setSelected({id:order.id,action:'collected'})}>Afgehaald</button>}
        <button type="button" className="secondary" disabled={busy} onClick={()=>setSelected({id:order.id,action:'cancelled'})}>Bestelling annuleren</button>
      </div>}
      {selected?.id===order.id&&<form className="shared-stock-actions" onSubmit={finish}>
        {selected.action==='collected'&&<label>Betaalwijze<select value={payment} onChange={event=>{
          if(isPosPayment(event.target.value))setPayment(event.target.value);
        }}>{Object.entries(posPayments).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}
        <button className="primary" disabled={busy}>{selected.action==='collected'?'Afhalen bevestigen':'Annulering bevestigen'}</button>
        <button type="button" className="text-button" disabled={busy} onClick={()=>setSelected(undefined)}>Terug</button>
      </form>}
    </li>)}</ul>
    {data&&(page>0||data.more)&&<div className="shared-stock-actions">
      {page>0&&<button className="secondary" disabled={busy} onClick={()=>setPage(p=>p-1)}>Vorige</button>}
      {data.more&&<button className="secondary" disabled={busy} onClick={()=>setPage(p=>p+1)}>Volgende</button>}
    </div>}
  </section>;
}
