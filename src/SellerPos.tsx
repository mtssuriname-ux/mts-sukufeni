import { createPortal } from 'react-dom';
import { Guide } from './Guide';
import { ArrowLeftRight, Banknote, CalendarDays, ChevronDown, CreditCard, Image as ImageIcon, Package, Plus, Printer, ReceiptText, ScanLine, ShoppingBag, Trash2, Volume2, VolumeOff, Wallet } from 'lucide-react';
import { posPeriods, posSalesWindow, type PosPeriod } from './posPeriods';
import { PosReceipt } from './PosReceipt';
import { useEffect, useId, useRef, useState, type FormEvent, type ComponentProps } from 'react';
import { call, endpoint, errorText, post, preparePhoto } from './client';
import { currencies, formatMoney, type Currency } from './currency';
import { isPosPayment, posMaxLines, posPayments, surinameDay, type PosSales, type PosItem, type PosLine, type PosPayment, type PosPaymentPart, type PosSale, type PosCatalogListing, type PosKind, type PosPublishItem } from './pos';
import { announceStockChange, PickupOrders, StockToday } from './SharedStock';
import { say } from './Feni';
import { setSuccessSound, successSoundEnabled } from './successSound';
import './seller-pos.css';

const tabs = [
  { name: 'Kassa', accent: 'checkout', Icon: ScanLine },
  { name: 'Voorraad', accent: 'stock', Icon: Package },
  { name: 'Vandaag', accent: 'today', Icon: CalendarDays },
  { name: 'Bestellingen', accent: 'orders', Icon: ShoppingBag },
  { name: 'Verkopen', accent: 'sales', Icon: ReceiptText },
] as const;
type PosTab = typeof tabs[number]['name'];
type SearchRow = PosItem | PosCatalogListing;
type ItemsPage = { items: SearchRow[]; more: boolean };
type Source = 'items' | 'catalog';
type Draft = {
  id: string; currency: Currency; payment: PosPayment | 'split'; lines: PosLine[]; submitted: boolean;
  split?: Partial<Record<PosPayment, string>>;
  cashReceived?: string;
};
type ItemEditor = Omit<PosItem, 'revision' | 'price_cents'> & { revision: number | null; price: string };
const stockSources = [
  { value: 'items', label: 'Voorraad op locatie', Icon: Package },
  { value: 'catalog', label: 'Mijn webshopaanbod', Icon: ShoppingBag },
] as const;
const stockKinds = [
  { value: '', label: 'Alles' },
  { value: 'product', label: 'Producten' },
  { value: 'service', label: 'Diensten' },
] as const;
const salesPeriods = Object.keys(posPeriods) as PosPeriod[];
const paymentOptions = Object.keys(posPayments) as PosPayment[];
const paymentIcons = { cash: Banknote, card: CreditCard, transfer: ArrowLeftRight, other: Wallet };
const salesTime = new Intl.DateTimeFormat('nl-SR', { timeZone: 'America/Paramaribo', hour: '2-digit', minute: '2-digit' });
const salesDateTime = new Intl.DateTimeFormat('nl-SR', {
  timeZone: 'America/Paramaribo', dateStyle: 'medium', timeStyle: 'short',
});
const periodDates = new Intl.DateTimeFormat('nl-SR', { timeZone: 'UTC', dateStyle: 'medium' });
const money = (cents: number | string, currency: Currency) => formatMoney(Number(cents) / 100, currency);

function readDraft(key: string): Draft | undefined {
  try {
    const draft: Draft | null = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (draft?.lines?.length && (isPosPayment(draft.payment) || draft.payment === 'split') && currencies.includes(draft.currency)) return draft;
  } catch { /* Storage may be unavailable. */ }
}

function amountCents(input: string) {
  const value = input.trim();
  if (!value) return 0;
  if (!/^\d{1,12}([,.]\d{1,2})?$/.test(value)) return NaN;
  const [whole, decimal = ''] = value.replace(',', '.').split('.');
  return Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
}

function pageButtons(page: number, more: boolean, navigate: (page: number) => void) {
  return (page > 0 || more) && <div className="pos-buttons">
    <button type="button" className="secondary" disabled={!page} onClick={() => navigate(page - 1)}>Vorige</button>
    <span>Pagina {page + 1}</span>
    <button type="button" className="secondary" disabled={!more} onClick={() => navigate(page + 1)}>Volgende</button>
  </div>;
}

function blankItem(listing?: PosCatalogListing): ItemEditor {
  return {
    id: crypto.randomUUID(), revision: null, active: true, currency: listing?.currency ?? 'SRD', stock: 0,
    name: listing?.name.slice(0, 100) ?? '', price: listing?.price_cents == null ? '' : editablePrice(listing.price_cents),
    kind: listing?.kind ?? 'product', shared: !!listing, source_listing_id: listing?.id ?? null, has_photo: false, has_source_photo: listing?.has_photo ?? false,
  };
}

function editablePrice(cents: number) {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function itemPhoto(item: Omit<PosItem, 'revision' | 'price_cents'> & { revision: number | null }) {
  if (item.has_photo) return endpoint('seller-pos', { section: 'photo', id: item.id, revision: String(item.revision) });
  if (item.source_listing_id && item.has_source_photo) return endpoint('photo', { id: item.source_listing_id });
}

function PosPhoto({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className="pos-photo pos-photo-missing" aria-hidden="true"><ImageIcon size={20} /></span>
    : <img className="pos-photo" src={src} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

function availableStock(item: PosItem) { return item.stock - (item.reserved ?? 0); }

function available(item: PosItem) {
  return item.active && (item.kind === 'service' || availableStock(item) > 0);
}

function itemStatus(item: PosItem) {
  if (!item.active) return 'Uitgeschakeld';
  if (item.kind === 'service') return 'Dienst';
  const stock = availableStock(item);
  return (stock ? 'Voorraad ' + stock : 'Uitverkocht') + (item.reserved ? ' · ' + item.reserved + ' gereserveerd' : '');
}

function RemoveService({ item, done, close }: {
  item: Pick<PosItem,'id' | 'name' | 'source_listing_id' | 'listing_status'> & { revision: number };
  done: (listingRemoved: boolean) => void; close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [removeListing,setRemoveListing] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const mayRemoveListing = !!item.source_listing_id && ['active','paused'].includes(item.listing_status ?? '');
  useEffect(() => { ref.current?.showModal(); }, []);

  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await call<{ok: boolean; listingRemoved: boolean}>('seller-pos',
        post({action:'archive-service',id:item.id,revision:item.revision,removeListing}));
      if (!result.ok) throw new Error('Verwijderen is niet bevestigd. Probeer opnieuw.');
      done(result.listingRemoved);
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return createPortal(<dialog className="storefront-category-sheet" aria-labelledby={title} ref={ref}
    data-guide="pos-remove-service" onClose={event => { if (event.target === event.currentTarget) close(); }} onCancel={event => { if (busy) event.preventDefault(); }}>
    <div className="storefront-category-header"><h2 id={title}>Dienst verwijderen</h2><Guide screen="pos-remove-service" /></div>
    <form onSubmit={remove}>
      <p><strong>{item.name}</strong> verdwijnt uit de kassa en voorraad. Eerdere kassabonnen blijven beschikbaar.</p>
      {mayRemoveListing && <label className="checkbox"><input type="checkbox" checked={removeListing} disabled={busy}
        onChange={event => setRemoveListing(event.target.checked)} /> Verwijder ook de webshopadvertentie</label>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Verwijderen…' : 'Verwijder dienst'}</button>
      <button type="button" className="secondary" disabled={busy} onClick={() => ref.current?.close()}>Annuleren</button>
    </form>
  </dialog>, document.body);
}

export function SellerPos({ ownerId, businessName, publishItem, editListing }: {
  ownerId: string; businessName: string; publishItem?: (item: PosPublishItem) => void; editListing?: (id: string) => void;
}) {
  const [tab, setTab] = useState<PosTab>('Kassa');
  const [sound, setSound] = useState(successSoundEnabled);
  const storageKey = 'sukufeni:pos-draft:' + ownerId;
  const [draft, setDraft] = useState(() => readDraft(storageKey));
  const [items, setItems] = useState<ItemsPage>();
  const [sales, setSales] = useState<PosSales>();
  const [day, setDay] = useState(surinameDay);
  const [period, setPeriod] = useState<PosPeriod>('day');
  const salesTitle = posPeriods[period].title;
  const range = period === 'all' ? null : posSalesWindow(day, period);
  const rangeLabel = range && periodDates.formatRange(range.start, new Date(range.end.getTime() - 86_400_000));
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<Source>('items');
  const [kind, setKind] = useState<PosKind | ''>('');
  const [photo, setPhoto] = useState<File>();
  const [photoPreview, setPhotoPreview] = useState<string>();
  const [removePhoto, setRemovePhoto] = useState(false);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const photoChoice = useRef(0);
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [editor, setEditor] = useState<ItemEditor>();
  const [linkListing, setLinkListing] = useState<PosCatalogListing>();
  const [confirmVoid, setConfirmVoid] = useState<string>();
  const [removeService, setRemoveService] = useState<ComponentProps<typeof RemoveService>['item']>();
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [status, setStatus] = useState('');
  const [lastSale, setLastSale] = useState<PosSale>();
  const [receipt, setReceipt] = useState<{ sale: PosSale; fresh?: boolean; cashChange?: string }>();
  const total = draft?.lines.reduce((sum, line) => sum + line.price_cents * line.quantity, 0) ?? 0;
  const parts: PosPaymentPart[] = draft?.payment === 'split'
    ? paymentOptions.map(payment => ({ payment, amount_cents: amountCents(draft.split?.[payment] ?? '') }))
    : [];
  const validAmounts = parts.every(part => Number.isSafeInteger(part.amount_cents));
  const cashPart = parts.find(part => part.payment === 'cash')?.amount_cents ?? 0;
  const remaining = total - parts.reduce((sum, part) => sum + part.amount_cents, 0);
  const splitChange = validAmounts ? Math.min(cashPart, Math.max(0, -remaining)) : 0;
  const nonCashExcess = Math.max(0, -remaining - splitChange);
  const payments = parts.map(part => part.payment === 'cash'
    ? { ...part, amount_cents: part.amount_cents - splitChange } : part).filter(part => part.amount_cents > 0);
  const cashEntered = draft?.cashReceived?.trim();
  const cashReceived = cashEntered ? amountCents(cashEntered) : total;
  const validCashAmount = Number.isSafeInteger(cashReceived);
  const canCheckout = draft?.payment === 'split'
    ? validAmounts && payments.length >= 2 && remaining + splitChange === 0
    : draft?.payment !== 'cash' || (validCashAmount && cashReceived >= total);
  const change = draft?.payment === 'split' ? splitChange : draft?.payment === 'cash' ? cashReceived - total : 0;
  const checkoutForm = useRef<HTMLFormElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (actionError || status) feedback.current?.scrollIntoView({ block: 'nearest' });
  }, [actionError, status]);

  useEffect(() => {
    if (!photo) { setPhotoPreview(undefined); return; }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    if (tab === 'Vandaag' || tab === 'Bestellingen') return;
    const controller = new AbortController();
    setLoadError('');
    const options = { signal: controller.signal };
    const load = tab === 'Verkopen'
      ? call<PosSales>('seller-pos', options, { section: 'sales', day, period, page: String(page) })
        .then(data => { if (!controller.signal.aborted) setSales(data); })
      : call<ItemsPage>('seller-pos', options, { section: source, kind, inventory: tab === 'Voorraad' ? '1' : '0', q: query, page: String(page) })
        .then(data => { if (!controller.signal.aborted) setItems(data); });
    void load.catch(error => { if (!controller.signal.aborted) setLoadError(errorText(error)); });
    return () => controller.abort();
  }, [tab, page, query, day, period, refresh, source, kind]);

  function saveDraft(next?: Draft) {
    setDraft(next);
    try {
      if (next) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
    } catch { /* The active draft remains in memory. */ }
  }

  function showTab(next: PosTab) {
    setTab(next);
    setLinkListing(undefined);
    setLoadError('');
    setPage(0);
    setQuery('');
    editItem();
    setSource('items');
    setKind('');
    setConfirmVoid(undefined);
    setActionError('');
    setStatus('');
    reload();
  }

  function resetSalesPage() {
    setPage(0);
    setSales(undefined);
    setConfirmVoid(undefined);
  }

  function changeSource(next: Source) {
    if (next === source) return;
    setSource(next);
    setItems(undefined);
    setPage(0);
  }

  function changeKind(next: PosKind | '') {
    if (next === kind) return;
    setKind(next);
    setItems(undefined);
    setPage(0);
  }

  function reload() {
    setItems(undefined);
    setSales(undefined);
    setRefresh(value => value + 1);
  }

  function editItem(next?: ItemEditor) {
    photoChoice.current += 1;
    setEditor(next);
    setPhoto(undefined);
    setPhotoPreview(undefined);
    setRemovePhoto(false);
    setPreparingPhoto(false);
    setActionError('');
  }

  async function choosePhoto(file?: File) {
    if (!file) return;
    const choice = ++photoChoice.current;
    setPreparingPhoto(true);
    setActionError('');
    try {
      const prepared = await preparePhoto(file);
      if (choice === photoChoice.current) {
        setPhoto(prepared);
        setRemovePhoto(false);
      }
    } catch (error) {
      if (choice === photoChoice.current) setActionError(errorText(error));
    } finally {
      if (choice === photoChoice.current) setPreparingPhoto(false);
    }
  }

  function add(item: PosItem) {
    setActionError('');
    setStatus('');
    if (draft?.submitted || !available(item)) return;
    if (draft && draft.currency !== item.currency) {
      setActionError('Kies artikelen in ' + draft.currency + ' of maak een aparte verkoop.');
      return;
    }
    const cart = draft ?? { id: crypto.randomUUID(), currency: item.currency, payment: 'cash', lines: [], submitted: false };
    const existing = cart.lines.find(line => line.id === item.id);
    if (existing && (existing.price_cents !== item.price_cents || existing.quantity >= (item.kind === 'service' ? 10000 : Math.min(availableStock(item), 10000)))) {
      setActionError(existing.price_cents !== item.price_cents
        ? 'De prijs is gewijzigd. Verwijder het artikel en voeg het opnieuw toe.'
        : 'Je hebt het beschikbare aantal al toegevoegd.');
      return;
    }
    if (!existing && cart.lines.length >= posMaxLines) {
      setActionError('Voeg maximaal 30 verschillende artikelen per verkoop toe.');
      return;
    }
    const lines = existing
      ? cart.lines.map(line => line.id === item.id ? { ...line, quantity: line.quantity + 1 } : line)
      : [...cart.lines, { id: item.id, name: item.name, price_cents: item.price_cents, quantity: 1 }];
    saveDraft({ ...cart, lines });
  }

  function changeQuantity(id: string, quantity: number) {
    if (!draft || draft.submitted || !Number.isInteger(quantity) || quantity < 0 || quantity > 10000) return;
    const lines = draft.lines.map(line => line.id === id ? { ...line, quantity } : line).filter(line => line.quantity > 0);
    setActionError('');
    saveDraft(lines.length ? { ...draft, lines } : undefined);
  }

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy || !canCheckout) return;
    setBusy(true);
    setActionError('');
    const pending = { ...draft, submitted: true };
    saveDraft(pending);
    try {
      const response = await fetch(endpoint('seller-pos'), post({
        action: 'checkout', id: pending.id, currency: pending.currency, payment: pending.payment, lines: pending.lines,
        ...(pending.payment === 'split' && { payments }),
      }));
      const result = await response.json();
      if (!response.ok) {
        // A known rejection allows edits. A lost reply can be retried with the same sale ID.
        if ([400, 401, 403, 409].includes(response.status)) saveDraft({ ...pending, submitted: false });
        throw new Error(result.message ?? 'Probeer opnieuw met dezelfde verkoop.');
      }
      if (result.ok !== true) throw new Error('De verkoop kon niet worden bevestigd. Probeer dezelfde verkoop opnieuw.');
      saveDraft();
      setLastSale(result.sale);
      setStatus('Verkoop opgeslagen. De voorraad is bijgewerkt.');
      say('Verkoop afgerond!', 'win', undefined, 'sale');
      announceStockChange();
      reload();
      setReceipt({ sale: result.sale, fresh: true, cashChange: change > 0 ? money(change, draft.currency) : undefined });
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy || preparingPhoto) return;
    const [units, decimal = ''] = editor.price.trim().replace(',', '.').split('.');
    if (!/^\d{1,6}([,.]\d{1,2})?$/.test(editor.price.trim())) {
      setActionError('Vul een prijs in met maximaal twee decimalen, bijvoorbeeld 125,50.');
      return;
    }
    setBusy(true);
    setActionError('');
    try {
      const item = { action: 'save-item', ...editor, shared: !!editor.source_listing_id, remove_photo: removePhoto,
        price_cents: Number(units) * 100 + Number(decimal.padEnd(2, '0')) };
      let options = post(item);
      if (photo) {
        const data = new FormData();
        data.set('item', JSON.stringify(item));
        data.set('photo', photo);
        options = { method: 'POST', body: data };
      }
      const result = await call<{ ok: boolean }>('seller-pos', options);
      if (result.ok !== true) throw new Error('Opslaan kon niet worden bevestigd. Probeer opnieuw.');
      editItem();
      announceStockChange();
      if (tab === 'Kassa' && editor.revision === null && (editor.kind === 'service' || editor.stock > 0) && editor.active) {
        add({ ...editor, revision: 0, price_cents: item.price_cents });
      }
      const message = editor.kind === 'service' ? 'Dienst opgeslagen.' : 'Artikel opgeslagen.';
      setStatus(message);
      say(message, 'win');
      reload();
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function voidSale(id: string) {
    if (busy) return;
    setBusy(true);
    setActionError('');
    try {
      await call('seller-pos', post({ action: 'void', id }));
      setConfirmVoid(undefined);
      setLastSale(current => current?.id === id ? undefined : current);
      setStatus('Verkoop geannuleerd. De voorraad is teruggezet.');
      announceStockChange();
      reload();
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const editorPhoto = editor && (photoPreview ?? itemPhoto(removePhoto ? { ...editor, has_photo: false } : editor));

  return <div className="seller-pos" data-guide="seller-pos">
    <div className="pos-toolbar">
      <nav className="pos-tabs" aria-label="Voorraad en kassa onderdelen">
        {tabs.map(({ name, accent, Icon }) => <button type="button" key={name} data-accent={accent}
          aria-pressed={tab === name} disabled={busy} onClick={() => showTab(name)}>
          <span className="pos-tab-icon"><Icon size={20} aria-hidden /></span>
          {name}
        </button>)}
      </nav>
      <button type="button" className="pos-sound" aria-label="Succesgeluid" aria-pressed={sound}
        onClick={() => { setSuccessSound(!sound); setSound(!sound); }}>
        {sound ? <Volume2 size={18} aria-hidden /> : <VolumeOff size={18} aria-hidden />}
        <span aria-hidden>Geluid {sound ? 'aan' : 'uit'}</span>
      </button>
    </div>
    {status && <div className="pos-feedback">
      <p ref={feedback} className="pos-success" role="status">{status}</p>
      {tab === 'Kassa' && lastSale && !draft && <button className="secondary pos-receipt-open" type="button" onClick={() => setReceipt({ sale: lastSale })}>
        <Printer size={18} aria-hidden /> Kassabon
      </button>}
    </div>}
    {actionError && <p ref={feedback} className="error" role="alert">{actionError}</p>}
    {loadError && <p role="alert">{loadError} <button type="button" className="text-button" onClick={reload}>Probeer opnieuw</button></p>}

    {removeService && <RemoveService item={removeService} close={() => setRemoveService(undefined)} done={listingRemoved => {
      setRemoveService(undefined);
      if (draft && !draft.submitted) {
        const lines = draft.lines.filter(line => line.id !== removeService.id);
        if (lines.length !== draft.lines.length) saveDraft(lines.length ? { ...draft, lines } : undefined);
      }
      editItem();
      reload();
      announceStockChange();
      setStatus(listingRemoved ? 'Dienst verwijderd uit de kassa en webshop.' : 'Dienst verwijderd uit de kassa.');
    }} />}
    {tab === 'Vandaag' && <StockToday />}
    {tab === 'Bestellingen' && <PickupOrders seller />}
    {linkListing && <ListingLinkPicker listing={linkListing} close={() => setLinkListing(undefined)} create={() => { editItem(blankItem(linkListing)); setLinkListing(undefined); }} select={item => {
      editItem({ ...item, source_listing_id: linkListing.id, shared: true, has_source_photo: linkListing.has_photo, price:editablePrice(item.price_cents) });
      setLinkListing(undefined);
    }} />}
    {editor && <form className="pos-edit" onSubmit={saveItem}>
      <h3>{editor.kind === 'service' ? editor.revision === null ? 'Dienst toevoegen' : 'Dienst bewerken'
        : editor.revision === null ? 'Artikel toevoegen' : 'Artikel bewerken'}</h3>
      {editor.source_listing_id && <p className="field-hint">Na opslaan gebruiken de advertentie en de kassa dezelfde naam, prijs en valuta. Controleer het werkelijke aantal vóór je opslaat.</p>}
      {!editor.source_listing_id && <p className="field-hint">Hier wijzig je de naam, prijs en foto voor de kassa. Via Mijn webshopaanbod kun je dit artikel aan een advertentie koppelen.</p>}
      <label>{editor.kind === 'service' ? 'Naam van je dienst' : 'Artikelnaam'}<input required maxLength={100} value={editor.name} onChange={event => setEditor({ ...editor, name: event.target.value })} /></label>
      {editor.revision === null && !editor.source_listing_id && <label>Soort<select value={editor.kind}
        onChange={event => setEditor({ ...editor, stock: event.target.value === 'service' ? 0 : editor.stock, kind: event.target.value as PosKind })}>
        <option value="product">Product</option><option value="service">Dienst</option>
      </select></label>}
      {editorPhoto && <PosPhoto key={editorPhoto} src={editorPhoto} />}
      <label>Foto<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || preparingPhoto}
        onChange={event => { void choosePhoto(event.target.files?.[0]); event.target.value = ''; }} /></label>
      {(photo || (editor.has_photo && !removePhoto)) && <button type="button" className="secondary pos-photo-remove" disabled={busy || preparingPhoto}
        onClick={() => { setPhoto(undefined); setRemovePhoto(editor.has_photo); }}><Trash2 size={17} aria-hidden />Verwijder kassafoto</button>}
      <div className="pos-fields">
        <label>{editor.kind === 'service' ? 'Prijs per dienst' : 'Prijs per stuk'}<input required inputMode="decimal" maxLength={9} value={editor.price}
          onChange={event => setEditor({ ...editor, price: event.target.value })} /></label>
        <label>Valuta<select value={editor.currency} onChange={event => setEditor({ ...editor, currency: event.target.value as Currency })}>
          {currencies.map(currency => <option key={currency}>{currency}</option>)}
        </select></label>
      </div>
      {editor.kind === 'product' && <label>Aantal op voorraad (inclusief gereserveerd)<input name="stock" required type="number" min={editor.reserved ?? 0} max={99999999} step={1} defaultValue={editor.stock}
        onChange={event => setEditor({ ...editor, stock: event.target.valueAsNumber })} /></label>}
      {editor.kind === 'product' && <label>Stuks per bereiding (optioneel)<input type="number" min={1} max={10000} value={editor.batch_size ?? ''}
        onChange={event => setEditor({ ...editor, batch_size: event.target.value === '' ? null : event.target.valueAsNumber })} /></label>}
      {editor.kind === 'product' && editor.source_listing_id && <label className="checkbox"><input type="checkbox" checked={!!editor.online_ordering}
        onChange={event => setEditor({ ...editor, online_ordering: event.target.checked })} />Online bestellen voor afhalen</label>}
      <label className="checkbox"><input type="checkbox" checked={editor.active}
        onChange={event => setEditor({ ...editor, active: event.target.checked })} />Actief in kassa</label>
      <button className="primary" disabled={busy || preparingPhoto}>{preparingPhoto ? 'Foto voorbereiden…' : editor.kind === 'service' ? 'Dienst opslaan' : 'Artikel opslaan'}</button>
      {editor.kind === 'service' && editor.revision !== null && <button type="button" className="secondary" disabled={busy}
        onClick={() => setRemoveService({ ...editor, revision: editor.revision! })}><Trash2 size={17} aria-hidden /> Verwijder dienst</button>}
      <button type="button" className="text-button" disabled={busy} onClick={() => editItem()}>Terug naar het overzicht</button>
    </form>}

    {(tab === 'Voorraad' || tab === 'Kassa') && !editor && !linkListing && <div className={tab === 'Kassa' ? 'pos-workspace is-checkout' : 'pos-workspace'}>
      <section className="pos-catalog" aria-label={tab === 'Kassa' ? 'Artikelen in de kassa' : 'Voorraadartikelen'}>
      {tab === 'Voorraad' ? <>
        <div className="pos-stock-header">
          <div className="pos-stock-views pos-filter-buttons" role="group" aria-label="Voorraadoverzicht">
            {stockSources.map(({ value, label, Icon }) => <button type="button" className="secondary"
              key={value} aria-pressed={source === value} onClick={() => changeSource(value)}>
              <Icon size={18} aria-hidden /> {label}
            </button>)}
          </div>
          {source === 'items' && <button className="primary pos-new-item" type="button"
            onClick={() => { setStatus(''); setActionError(''); editItem(blankItem()); }}>
            <Plus size={18} aria-hidden /> Artikel toevoegen
          </button>}
        </div>
        <p className="pos-stock-hint">{source === 'items'
          ? 'Hier beheer je de fysieke voorraad voor je kassa. Een gekoppelde advertentie gebruikt dezelfde voorraad.'
          : 'Hier zie je welke advertenties online staan of gepauzeerd zijn. Koppel een advertentie om dezelfde voorraad in de kassa en webshop te gebruiken.'}</p>
        <div className="pos-stock-kinds pos-filter-buttons" role="group" aria-label="Soort">
          {stockKinds.map(({ value, label }) => <button type="button" className="secondary" key={value}
            aria-pressed={kind === value} onClick={() => changeKind(value)}>{label}</button>)}
        </div>
      </> : <div className="pos-filters">
        <label>Zoeken in<select value={source} onChange={event => changeSource(event.target.value as Source)}>
          <option value="items">Kassalijst</option><option value="catalog">Mijn SukuFeni-aanbod</option>
        </select></label>
        <label>Soort<select value={kind} onChange={event => changeKind(event.target.value as PosKind | '')}>
          {stockKinds.map(({ value, label }) => <option value={value} key={value}>{label}</option>)}
        </select></label>
      </div>}
      <label className="pos-search">Zoek een artikel of dienst<input type="search" value={query} maxLength={100}
        onChange={event => { setQuery(event.target.value); setItems(undefined); setPage(0); }} /></label>
      {!items && !loadError && <p role="status">Artikelen laden…</p>}
      {items && (items.items.length ? <ul className={tab === 'Kassa' ? 'pos-product-grid' : 'pos-stock-grid'}>
        {items.items.map(row => {
          const listing = 'item' in row ? row : undefined;
          const item = 'item' in row ? row.item : row;
          const photoUrl = item ? itemPhoto(item) : row.has_photo ? endpoint('photo', { id: row.id }) : undefined;
          const name = item?.name ?? row.name;
          const price = item ? item.price_cents : row.price_cents;
          const currency = item?.currency ?? row.currency;
          const detail = item ? itemStatus(item) : row.kind === 'service' ? 'Dienst · Toevoegen aan kassa' : 'Product · Voorraad instellen';
          const canAdd = item ? available(item) : true;
          const photoView = photoUrl && <PosPhoto key={photoUrl} src={photoUrl} />;
          function select() {
            if (item && tab === 'Kassa') add(item);
            else if (item) editItem({ ...item, price: editablePrice(item.price_cents) });
            else if (listing) setLinkListing(listing);
          }
          const listingStatus = listing?.listing_status ?? item?.listing_status;
          const onlineStatus = listingStatus === 'active' ? 'Online in webshop'
            : listingStatus === 'paused' ? 'Webshop gepauzeerd'
            : item?.source_listing_id ? 'Webshop niet online' : 'Alleen kassa';
          const editLabel = item?.source_listing_id && !item.shared ? 'Voorraad samenvoegen'
            : item?.kind === 'service' ? 'Bewerk dienst' : 'Bewerk prijs en voorraad';
          return <li key={row.id} className={tab === 'Kassa' ? undefined : 'pos-stock-card'}>
            {tab === 'Kassa' ? <button type="button" className="pos-tile" disabled={!canAdd || busy || draft?.submitted}
              aria-label={(canAdd ? 'Voeg ' + name + ' toe' : name + ' · ' + detail)} onClick={select}>
              {photoView}
              <strong>{name}</strong>
              <span>{price === null ? 'Prijs instellen' : money(price, currency)}</span>
              <small>{detail}</small>
              {canAdd && <Plus size={17} aria-hidden />}
            </button> : <>
              <div className="pos-stock-entry">
                {photoView ?? <span className="pos-stock-placeholder" aria-hidden="true"><Package size={23} /></span>}
                <div className="pos-stock-title">
                  <span className="pos-stock-kind">{row.kind === 'service' ? 'Dienst' : 'Product'}</span>
                  <h4>{name}</h4>
                  <strong>{price === null ? 'Prijs instellen' : money(price, currency)}</strong>
                </div>
              </div>
              <div className="pos-stock-badges">
                <span className="pos-stock-badge" data-online={listingStatus === 'active'}>{onlineStatus}</span>
                {item?.source_listing_id && <span className="pos-stock-badge">{item.shared
                  ? item.kind === 'product' ? 'Gedeelde voorraad' : 'Gekoppeld aan kassa' : 'Oudere koppeling'}</span>}
                {listing && !item && <span className="pos-stock-badge">Nog niet in kassa</span>}
                {item && !item.active && <span className="pos-stock-badge">Uitgeschakeld in kassa</span>}
              </div>
              {item?.kind === 'product' && <dl className="pos-stock-counts">
                <div><dt>Op locatie</dt><dd>{item.stock}</dd></div>
                <div><dt>Gereserveerd</dt><dd>{item.reserved ?? 0}</dd></div>
                <div><dt>Vrij beschikbaar</dt><dd>{availableStock(item)}</dd></div>
              </dl>}
              <div className="shared-stock-actions">
                {item ? <>
                  <button className="secondary" type="button" aria-label={editLabel + ': ' + name} onClick={select}>{editLabel}</button>
                  {item.kind === 'service' && <button className="secondary pos-remove-service" type="button"
                    onClick={() => setRemoveService(item)}><Trash2 size={17} aria-hidden /> Verwijder dienst</button>}
                  {publishItem && item.kind === 'product' && !item.source_listing_id &&
                    <button className="secondary pos-publish-item" type="button" onClick={() => publishItem(item)}>Plaats in webshop</button>}
                </> : <button className="secondary pos-link-item" type="button" onClick={select}>Instellen voor kassa</button>}
                {row.kind === 'service' && editListing && (listing?.id || item?.source_listing_id) &&
                  <button className="secondary" type="button" onClick={() => {
                    const id = listing?.id ?? item?.source_listing_id;
                    if (id) editListing(id);
                  }}>Bewerk webshopdienst</button>}
              </div>
            </>}
          </li>;
        })}
      </ul> : <p>{query ? 'Geen resultaten gevonden.' : source === 'catalog' ? 'Geen aanbod voor deze selectie.' :
        tab === 'Kassa' ? 'Voeg artikelen toe via Mijn SukuFeni-aanbod of Voorraad.' : 'Je hebt nog geen artikelen of diensten in je voorraad.'}</p>)}
      {items && pageButtons(page, items.more, next => { setItems(undefined); setPage(next); })}
      </section>

    {tab === 'Kassa' && draft && <button className="secondary pos-cart-jump" type="button" onClick={() => {
      checkoutForm.current?.focus();
      checkoutForm.current?.scrollIntoView({ block: 'start' });
    }}>Bekijk verkoop · {draft.lines.reduce((count, line) => count + line.quantity, 0)} stuks</button>}
    {tab === 'Kassa' && draft && <form ref={checkoutForm} tabIndex={-1} aria-label="Huidige verkoop" className="pos-cart" onSubmit={checkout}>
      <h3>Huidige verkoop</h3>
      <fieldset className="pos-payment-picker" disabled={busy || draft.submitted}>
        <legend>Betaalwijze</legend>
        <div className="pos-payment-options">
          {paymentOptions.map(payment => <button className="secondary" type="button" key={payment}
            aria-pressed={draft.payment === payment} onClick={() => saveDraft({ ...draft, payment })}>
            {posPayments[payment]}
          </button>)}
          <button className="secondary" type="button" aria-pressed={draft.payment === 'split'}
            disabled={total === 0 && draft.payment !== 'split'} onClick={() => saveDraft({ ...draft, payment: 'split' })}>
            Meerdere betaalwijzen
          </button>
        </div>
      </fieldset>
      {draft.submitted && <p role="status">De verkoop is nog niet bevestigd. Probeer dezelfde verkoop opnieuw om dubbel boeken te voorkomen.</p>}
      <ul className="pos-rows">
        {draft.lines.map(line => <li key={line.id} className="pos-item pos-cart-item">
          <div><strong>{line.name}</strong><small>{money(line.price_cents, draft.currency)} per stuk</small></div>
          <div className="pos-quantity">
            <button type="button" className="secondary" aria-label={'Minder ' + line.name} disabled={busy || draft.submitted}
              onClick={() => changeQuantity(line.id, line.quantity - 1)}>−</button>
            <span aria-label={'Aantal ' + line.name}>{line.quantity}</span>
            <button type="button" className="secondary" aria-label={'Meer ' + line.name}
              disabled={busy || draft.submitted || line.quantity >= 10000} onClick={() => changeQuantity(line.id, line.quantity + 1)}>+</button>
            <button type="button" className="secondary pos-remove-line" aria-label={'Verwijder ' + line.name}
              disabled={busy || draft.submitted} onClick={() => changeQuantity(line.id, 0)}><Trash2 size={19} aria-hidden /></button>
          </div>
        </li>)}
      </ul>
      {draft.payment === 'cash' && <label>Contant ontvangen (optioneel)
        <input className="pos-cash-received" inputMode="decimal" type="text" maxLength={15}
          placeholder="Bij leeg veld: gepast betaald" value={draft.cashReceived ?? ''} disabled={busy || draft.submitted}
          onChange={event => saveDraft({ ...draft, cashReceived: event.target.value })} />
      </label>}
      {draft.payment === 'cash' && (!validCashAmount || cashReceived < total) &&
        <p role="status" className="error">{!validCashAmount ? 'Vul een bedrag in met maximaal twee decimalen.'
          : 'Nog te ontvangen: ' + money(total - cashReceived, draft.currency)}</p>}
      {draft.payment === 'split' && <fieldset className="pos-split" disabled={busy || draft.submitted}>
        <legend>Bedrag per betaalwijze ({draft.currency})</legend>
        <div className="pos-fields">
          {paymentOptions.map(payment => <label key={payment}>{posPayments[payment]}
            <input inputMode="decimal" type="text" maxLength={15} placeholder="0,00" value={draft.split?.[payment] ?? ''}
              onChange={event => saveDraft({ ...draft, split: { ...draft.split, [payment]: event.target.value } })} />
          </label>)}
        </div>
        {(!canCheckout || change === 0) && <p role="status" className={!validAmounts || nonCashExcess > 0 ? 'error' : undefined}>
          {!validAmounts ? 'Vul bedragen in met maximaal twee decimalen.'
            : remaining > 0 ? 'Nog te verdelen: ' + money(remaining, draft.currency)
            : nonCashExcess > 0 ? 'Verlaag de niet-contante bedragen met ' + money(nonCashExcess, draft.currency) + '.'
            : payments.length < 2 ? 'Verdeel het totaal over minstens twee betaalwijzen, of kies één betaalwijze.'
            : 'Het totale bedrag is verdeeld.'}
        </p>}
      </fieldset>}
      <div className="pos-total"><strong>Totaal</strong><strong>{money(total, draft.currency)}</strong></div>
      {canCheckout && change > 0 && <p className="pos-change" role="status">
        <strong>Wisselgeld terug</strong><strong>{money(change, draft.currency)}</strong>
      </p>}
      <button className="primary pos-checkout" disabled={busy || !canCheckout}>
        {busy ? 'Opslaan…' : draft.submitted ? 'Opnieuw proberen' : 'Verkoop opslaan'}
      </button>
    </form>}
    {tab === 'Kassa' && !draft && <aside className="pos-cart-empty">
      <h3>Huidige verkoop</h3>
      <p>Tik op een artikel om het toe te voegen.</p>
    </aside>}
    </div>}

    {tab === 'Verkopen' && <section className="pos-sales">
      <div className="pos-sales-header">
        <div className="pos-sales-periods pos-filter-buttons" role="group" aria-label="Periode">
          {salesPeriods.map(value => <button className="secondary" type="button" key={value}
            aria-pressed={period === value} onClick={() => {
              if (value !== period) { setPeriod(value); resetSalesPage(); }
            }}>{posPeriods[value].label}</button>)}
        </div>
        {period !== 'all' && <label className="pos-sales-date">{period === 'day' ? 'Verkoopdatum' : 'Datum in periode'}
          <input type="date" value={day} max={surinameDay()} min="2000-01-01"
            onChange={event => {
              const next = event.target.value;
              if (next !== day && posSalesWindow(next, 'day')) { setDay(next); resetSalesPage(); }
            }} />
        </label>}
      </div>
      <div className="pos-sales-heading"><h3>{salesTitle}</h3>{rangeLabel && <p>{rangeLabel}</p>}</div>
      {!sales && !loadError && <p role="status">Verkopen laden…</p>}
      {sales && <>
        {sales.totals.length ? currencies.map(currency => {
          const payments = sales.totals.filter(row => row.currency === currency);
          if (!payments.length) return null;
          const periodTotal = payments.reduce((sum, row) => sum + Number(row.total_cents), 0);
          return <dl className="pos-sales-totals" aria-label={salesTitle + ' in ' + currency} key={currency}>
            <div className="pos-sales-total-card is-total">
              <dt><ReceiptText size={19} aria-hidden /> Totaal</dt>
              <dd>{money(periodTotal, currency)}</dd>
            </div>
            {paymentOptions.map(payment => {
              const row = payments.find(entry => entry.payment === payment);
              if (!row) return null;
              const Icon = paymentIcons[payment];
              return <div className="pos-sales-total-card" data-payment={payment} key={payment}>
                <dt><Icon size={19} aria-hidden /> {posPayments[payment]}</dt>
                <dd>{money(row.total_cents, currency)}</dd>
              </div>;
            })}
          </dl>;
        }) : <p className="pos-sales-empty">Geen geboekte omzet in deze periode.</p>}

        <h3>Transacties</h3>
        {sales.sales.length ? <ul className="pos-sales-list">
          {sales.sales.map(sale => <li key={sale.id}>
            <details className="pos-sale">
              <summary>
                <span className="pos-sale-icon"><ReceiptText size={21} aria-hidden /></span>
                <span className="pos-sale-heading">
                  <strong>{money(sale.total_cents, sale.currency)}</strong>
                  <span className="pos-sale-meta">
                    <time dateTime={sale.created_at}>{(period === 'day' ? salesTime : salesDateTime).format(new Date(sale.created_at))}</time>
                    <span>{sale.payments?.length ? 'Meerdere betaalwijzen' : posPayments[sale.payment]}</span>
                  </span>
                  {sale.voided_at && <span className="pos-sale-voided">Geannuleerd</span>}
                </span>
                <ChevronDown className="pos-sale-chevron" size={20} aria-hidden />
              </summary>
              <div className="pos-sale-content">
                <h4>Artikelen</h4>
                <ul className="pos-sale-lines">{sale.lines.map(line => <li key={line.id}>
                  <span>{line.quantity} × {line.name}</span><strong>{money(line.quantity * line.price_cents, sale.currency)}</strong>
                </li>)}</ul>
                {!!sale.payments?.length && <>
                  <h4>Betalingen</h4>
                  <dl className="pos-sale-payments">{sale.payments.map(part => <div key={part.payment} data-payment={part.payment}>
                    <dt>{posPayments[part.payment]}</dt>
                    <dd>{money(part.amount_cents, sale.currency)}</dd>
                  </div>)}</dl>
                </>}
                <div className="pos-sale-actions">
                  <button type="button" className="secondary pos-receipt-open" onClick={() => setReceipt({ sale })}>
                    <Printer size={18} aria-hidden /> Kassabon
                  </button>
                  {!sale.voided_at && confirmVoid !== sale.id && <button type="button" className="text-button pos-void" disabled={busy} onClick={() => {
                    setActionError(''); setConfirmVoid(sale.id);
                  }}>Verkoop annuleren</button>}
                </div>
                {!sale.voided_at && confirmVoid === sale.id && <div className="pos-confirm">
                  <p>De artikelen gaan terug op voorraad. De verkoop blijft zichtbaar als geannuleerd.</p>
                  <div className="pos-sale-actions">
                    <button className="secondary" type="button" disabled={busy} onClick={() => void voidSale(sale.id)}>Bevestig annulering</button>
                    <button className="text-button" type="button" disabled={busy} onClick={() => setConfirmVoid(undefined)}>Terug</button>
                  </div>
                </div>}
              </div>
            </details>
          </li>)}
        </ul> : <p className="pos-sales-empty">{period === 'day' ? 'Geen verkopen op deze datum.' : 'Geen verkopen in deze periode.'}</p>}
        {pageButtons(page, sales.more, next => { setSales(undefined); setPage(next); })}
      </>}
    </section>}

    {receipt && <PosReceipt key={receipt.sale.id} sale={receipt.sale} fresh={receipt.fresh} cashChange={receipt.cashChange}
      businessName={businessName} close={() => setReceipt(undefined)} />}
  </div>;
}

function ListingLinkPicker({ listing, close, create, select }: { listing:PosCatalogListing; close:()=>void; create:()=>void; select:(item:PosItem)=>void }) {
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [result,setResult]=useState<{items:PosItem[];more:boolean}>();
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    call<{items:PosItem[];more:boolean}>('seller-pos',{signal:controller.signal},{
      section:'items',inventory:'1',linkable:'1',kind:listing.kind,q:query,page:String(page),
    }).then(data=>{if(!controller.signal.aborted)setResult(data);})
      .catch(reason=>{if(!controller.signal.aborted)setError(errorText(reason));});
    return ()=>controller.abort();
  },[listing.kind,query,page]);
  return <section className="shared-stock" data-guide="stock-link">
    <h3>Koppel {listing.name}</h3>
    <p>Kies een bestaand kassa-artikel om dezelfde voorraad te gebruiken.</p>
    <label>Zoek in je kassalijst<input type="search" maxLength={100} value={query}
      onChange={event=>{setQuery(event.target.value);setPage(0);setResult(undefined);setError('');}} /></label>
    {error&&<p role="alert">{error}</p>}
    {result?.items.length === 0 && <p>Geen ongekoppelde artikelen gevonden.</p>}
    <ul className="pos-rows">{result?.items.map(item=><li className="pos-item" key={item.id}>
      <span>{item.name} · {money(item.price_cents,item.currency)} · {itemStatus(item)}</span>
      <button type="button" className="secondary" onClick={()=>select(item)}>Kies {item.name}</button>
    </li>)}</ul>
    {result&&pageButtons(page,result.more,setPage)}
    <div className="shared-stock-actions">
      <button type="button" className="primary" onClick={create}>Nieuw artikel</button>
      <button type="button" className="text-button" onClick={close}>Terug naar het overzicht</button>
    </div>
  </section>;
}
