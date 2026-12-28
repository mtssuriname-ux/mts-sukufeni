import { ListView, useListView } from './ListView';
import { useT } from './Locale';
import { DisplayPrice, useListingPrices } from './Pricing';
import { UserReport } from './UserReport';
import { Guide } from './Guide';
import { say } from './Feni';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, ChevronRight, EllipsisVertical, MessageCircle, Paperclip, Search, Send, Tag, X } from 'lucide-react';
import { call, errorText, post } from './client';
import type { Listing } from './catalog';
import { ProfileAvatar, profilePhotoUrl } from './ProfileAppearance';
import { listingLink } from './listingLink';

type OfferStatus = 'pending' | 'countered' | 'accepted' | 'declined' | 'withdrawn';
type OfferAction = 'offer' | 'counter' | 'accept' | 'decline' | 'withdraw';
type Message = {
  id: string;
  body: string;
  mine: boolean;
  read_at: string | null;
  created_at: string;
  offer_amount: string | null;
  offer_status: OfferStatus | null;
  offer_action: OfferAction | null;
  attachment_listing_id?: string | null;
  attachment?: Pick<Listing, 'id' | 'title' | 'price' | 'currency' | 'price_mode'> | null;
};
type Thread = { id: string | null; title: string; status: string; buyer: boolean; agreed: boolean; blocked?: boolean; blocked_by_me?: boolean; deal?: 'pending'|'confirmed'|'other'; own_offer?:boolean; partner?:string; partner_rating?:number; received?:{stars:number;comment:string}; rating?: number | null; messages: Message[] };
type Conversation = {
  id: string;
  title: string;
  partner?: string | null;
  avatar_revision?: number | null;
  preview?: string | null;
  latest_mine?: boolean;
  search_preview?: string | null;
  search_mine?: boolean | null;
  created_at?: string;
  unread_count?: number;
  unread: boolean;
  unread_offer: boolean;
};
const offerLabels: Record<OfferStatus, string> = {
  pending: 'Open', countered: 'Tegenbod gedaan', accepted: 'Geaccepteerd', declined: 'Geweigerd', withdrawn: 'Ingetrokken',
};
const formatAmount = new Intl.NumberFormat('nl-SR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });


export function Chat({ conversationId, listingId, requestId, startOffer = false, sellerName, onClose }: {
  conversationId?: string; listingId?: string; requestId?: string; startOffer?: boolean; sellerName?: string; onClose: () => void;
}) {
  const t = useT();
  const { priceText } = useListingPrices();
  const [thread, setThread] = useState<Thread>();
  const [body, setBody] = useState('');
  const [enterSends, setEnterSends] = useState(() => {
    try { return localStorage.getItem('baiseri-chat-enter') !== 'newline'; }
    catch { return true; }
  });
  const [attachment, setAttachment] = useState<Listing>();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [myListings, setMyListings] = useState<Listing[]>();
  const [pickerError, setPickerError] = useState('');
  useEffect(() => {
    if (!pickerOpen) return;
    const controller = new AbortController();
    setPickerError('');
    setMyListings(undefined);
    call<Listing[]>('mine', { signal: controller.signal }, { attach: '1' })
      .then(items => { if (!controller.signal.aborted) setMyListings(items); })
      .catch(error => { if (!controller.signal.aborted) setPickerError(errorText(error)); });
    return () => controller.abort();
  }, [pickerOpen]);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');
  const [offerDraft, setOfferDraft] = useState<{ prior?: string } | null>(startOffer ? {} : null);
  const [amount, setAmount] = useState('');
  const [confirming,setConfirming] = useState(false);
  const [stars, setStars] = useState('');
  const offerRetry = useRef<{ key: string; id: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const retry = useRef<{ key: string; id: string } | null>(null);
  const messages = useRef<HTMLDivElement>(null);
  const chat = useRef<HTMLDialogElement>(null);
  const followLatest = useRef(true);

  useLayoutEffect(() => {
    const dialog = chat.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const id = thread?.id ?? conversationId;
  const requestChat = !!requestId || thread?.status === 'request';
  const pendingMessage = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => pendingMessage.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    const params: Record<string, string> = id ? { id } : requestId ? { requestId } : { listingId: listingId! };
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const next = await call<Thread>('chat', { signal: controller.signal }, params);
        if (controller.signal.aborted) return;
        setThread(next);
        setError('');
        const unread = next.messages.filter(message => !message.mine && !message.read_at);
        if (next.id && unread.length && document.visibilityState === 'visible') {
          await call('chat', { ...post({ action: 'read', ids: unread.map(message => message.id) }), signal: controller.signal }, { id: next.id });
          window.dispatchEvent(new Event('baiseri-refresh'));
        }
      } catch (error) {
        if (!controller.signal.aborted) setError(errorText(error));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 5000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, listingId, requestId, refresh]);

  const previousDeal = useRef<Thread['deal']>(undefined);
  useEffect(()=>{
    if (!thread?.buyer && previousDeal.current==='pending' && thread?.deal==='confirmed')
      say('De koper heeft de ontvangst bevestigd. Gefeliciteerd met je verkoop!', 'win');
    previousDeal.current=thread?.deal;
  },[thread?.deal,thread?.buyer]);

  const lastMessage = thread?.messages.at(-1)?.id;
  useLayoutEffect(() => {
    const list = messages.current;
    if (list && followLatest.current) list.scrollTop = list.scrollHeight;
  }, [lastMessage]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if ((!text && !attachment) || sending) return;
    const key = JSON.stringify([text, attachment?.id]);
    const messageId = retry.current?.key === key ? retry.current.id : crypto.randomUUID();
    retry.current = { key, id: messageId };
    setSendError('');
    setSending(true);
    const controller = new AbortController();
    pendingMessage.current = controller;
    try {
      const result = await call<{ id: string }>('chat', {
        ...post({ listingId, requestId, body: text, messageId, attachmentListingId: attachment?.id }),
        signal: controller.signal,
        confirmAdult: requestChat ? 'Na je bevestiging versturen we je bericht.' : undefined,
      }, id ? { id } : {});
      if (controller.signal.aborted) return;
      setThread(current => current && { ...current, id: result.id });
      followLatest.current = true;
      setBody('');
      setAttachment(undefined);
      setPickerOpen(false);
      retry.current = null;
      setRefresh(value => value + 1);
    } catch (error) {
      say('Dat is niet gelukt. Controleer de melding in je gesprek.', 'oops');
      setSendError(errorText(error));
    } finally {
      pendingMessage.current = undefined;
      if (!controller.signal.aborted) setSending(false);
    }
  }

  async function sendOffer(operation: OfferAction, offerId?: string) {
    if (sending) return;
    const key = JSON.stringify([operation, offerId, amount]);
    const messageId = offerRetry.current?.key === key ? offerRetry.current.id : crypto.randomUUID();
    offerRetry.current = { key, id: messageId };
    setSendError('');
    setSending(true);
    try {
      const result = await call<{ id: string }>('chat',
        post({ action: 'offer', operation, offerId, listingId, amount, messageId }), id ? { id } : {});
      setThread(current => current && { ...current, id: result.id });
      followLatest.current = true;
      setOfferDraft(null);
      setAmount('');
      offerRetry.current = null;
      say(operation === 'accept' ? 'Bod geaccepteerd! Spreek nu af hoe jullie betalen en ophalen.' :
        operation === 'offer' ? 'Je bod is verstuurd. Succes!' : operation === 'counter' ? 'Tegenbod verstuurd.' : 'Bod bijgewerkt.', operation === 'decline' || operation === 'withdraw' ? 'oops' : 'happy');
    } catch (error) {
      say('Dat is niet gelukt. Controleer de melding in je gesprek.', 'oops');
      setSendError(errorText(error));
    } finally {
      setRefresh(value => value + 1);
      setSending(false);
    }
  }

  async function deal(operation:'request'|'confirm'|'cancel') {
    if (!id || sending) return;
    setSending(true);
    setSendError('');
    try {
      await call('chat',post({action:'deal',operation}),{id});
      setConfirming(false);
      followLatest.current=true;
      if (operation==='confirm') say('Deal afgerond! Jullie kunnen elkaar nu beoordelen.','win');
      else say(operation==='request'?'Overdracht gemeld! De koper kan nu de ontvangst bevestigen.':'Aanvraag gesloten. De advertentie blijft op verkocht.', operation === 'cancel' ? 'oops' : 'happy');
    } catch(e){setSendError(errorText(e));}
    finally {setSending(false);setRefresh(n=>n+1);}
  }

  const openOffer = thread?.messages.find(message => message.offer_status === 'pending');
  const canNegotiate = !requestChat && thread?.status === 'active' && !thread.agreed;
  const canStartOffer = canNegotiate && thread?.buyer && !openOffer;
  const counterTarget = offerDraft?.prior;
  const canSubmitOffer = counterTarget
    ? canNegotiate && openOffer?.id === counterTarget && !openOffer.mine
    : canStartOffer;

  return <dialog className="chat" ref={chat} aria-label="Gesprek" onCancel={event => {
    event.preventDefault();
    onClose();
  }}>
    <header className="chat-header">
      <Guide screen={offerDraft && canSubmitOffer ? 'offer' : thread?.deal==='confirmed' ? 'review' : confirming || thread?.deal==='pending' ? 'deal' : 'chat'}/>
      <div>
        <h2>{thread?.partner || 'Gesprek'}{thread?.partner_rating && <small> · ★ {thread.partner_rating}</small>}</h2>
        {thread ? <p>{thread.title}</p> : sellerName && <p>Met {sellerName}</p>}
      </div>
      {thread && <details className="chat-menu">
        <summary title="Gespreksopties" aria-label="Gespreksopties"><EllipsisVertical aria-hidden /></summary>
        <div className="chat-menu-panel">
          <strong>Chatinstellingen</strong>
            <label className="checkbox"><input type="checkbox" checked={enterSends} onChange={event => {
              const enabled = event.target.checked;
              setEnterSends(enabled);
              try { localStorage.setItem('baiseri-chat-enter', enabled ? 'send' : 'newline'); } catch { /* Device storage unavailable */ }
            }} /> Enter verstuurt bericht</label>
            <small>{enterSends ? 'Shift + Enter geeft een nieuwe regel.' : 'Enter geeft een nieuwe regel. Gebruik de verzendknop.'}</small>
      {id && <div className="chat-safety"><strong>Veiligheid</strong>
      <UserReport thread={id}/>
      {id && (!thread.blocked || thread.blocked_by_me) && <button type="button" className="text-button" disabled={sending} onClick={async () => {
        const blocked = !thread.blocked_by_me;
        if (blocked && !window.confirm('Deze gebruiker blokkeren? Jullie kunnen elkaar dan geen berichten of biedingen sturen.')) return;
        setSending(true);
        setSendError('');
        try {
          await call('chat', post({ action: 'block', blocked }), { id });
          setThread(current => current && { ...current, blocked: true, blocked_by_me: blocked });
          setRefresh(value => value + 1);
        } catch (error) {
          say('Dat is niet gelukt. Controleer de melding in je gesprek.', 'oops');
          setSendError(errorText(error));
        } finally {
          setSending(false);
        }
      }}>{thread.blocked_by_me ? 'Deblokkeer gebruiker' : 'Blokkeer gebruiker'}</button>}
      </div>}
        </div>
      </details>}
      <button type="button" className="chat-close" aria-label="Gesprek sluiten" autoFocus onClick={onClose}><X aria-hidden /></button>
    </header>
    {thread?.own_offer && !thread.deal && <p className="chat-agreement"><CheckCircle2 aria-hidden /> Bod geaccepteerd</p>}
    {error && <p className="chat-feedback error" role="alert">{error}</p>}
    {!thread && !error && <p className="chat-feedback" role="status">Gesprek laden…</p>}
    {thread && <>
      <div className="chat-transcript" ref={messages} tabIndex={0} aria-label="Berichtgeschiedenis" onScroll={event => {
        const list = event.currentTarget;
        followLatest.current = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
      }}>
        {thread.messages.length === 0 && <p className="chat-empty">Stel je vraag over deze advertentie.</p>}
        <ol className="chat-messages" aria-label={t("Berichten")}>
          {thread.messages.map((message, index) => {
            const date = new Date(message.created_at);
            const previous = thread.messages[index - 1];
            const newDate = !previous || new Date(previous.created_at).toDateString() !== date.toDateString();
            return <li className={message.mine ? 'chat-own' : ''} key={message.id}>
              {newDate && <div className="chat-date">{date.toLocaleDateString('nl-SR', { dateStyle: 'long' })}</div>}
              <div className={message.offer_action ? 'chat-bubble offer-card' : 'chat-bubble'}>
                <small className="chat-message-meta">{message.offer_action && <Tag aria-hidden />}{message.mine ? 'Jij' : thread.partner || sellerName || 'Ander'} · <time dateTime={message.created_at}>{date.toLocaleTimeString('nl-SR', { hour: '2-digit', minute: '2-digit' })}</time></small>
                {!(message.attachment && message.body === 'Advertentie gedeeld') && <p>{message.body}{message.offer_amount && <strong> · SRD {formatAmount.format(Number(message.offer_amount))}
                  {priceText({ price: message.offer_amount }).startsWith('≈') && <> ({priceText({ price: message.offer_amount })})</>}</strong>}</p>}
                {message.attachment && <a className="chat-listing-card" href={listingLink(message.attachment.id)}>
                  <Tag aria-hidden /><span><strong>{message.attachment.title}</strong><br /><DisplayPrice item={message.attachment} /> · Bekijk advertentie</span>
                </a>}
                {!message.attachment && message.attachment_listing_id && <small>Deze advertentie is niet meer beschikbaar.</small>}
                {message.offer_status && <span className="chat-offer-status">{offerLabels[message.offer_status]}</span>}
                {message.offer_action === 'accept' && <p>Stem betaling en ophalen samen af. Na de overdracht kiest de verkoper Verkoop afronden in dit gesprek.</p>}
                {message.offer_status === 'pending' && !thread.blocked && canNegotiate && <div className="offer-actions">
                  {message.mine && <button className="secondary" disabled={sending} onClick={() => void sendOffer('withdraw', message.id)}>Intrekken</button>}
                  {!message.mine && thread.status === 'active' && <>
                    {canNegotiate && <button className="primary" disabled={sending} onClick={() => void sendOffer('accept', message.id)}>Accepteren</button>}
                    <button className="secondary" disabled={sending} onClick={() => void sendOffer('decline', message.id)}>Weigeren</button>
                    {canNegotiate && <button className="secondary" disabled={sending} onClick={() => {
                      setAmount('');
                      setOfferDraft({ prior: message.id });
                    }}>Tegenbod</button>}
                  </>}
                </div>}
              </div>
            </li>;
          })}
        </ol>
      </div>
      <div className="chat-footer">
      {sendError && <p className="error" role="alert">{sendError}</p>}
      {thread.deal==='confirmed' && <div className="deal-note">
        <strong>✓ Deal door beiden bevestigd</strong>
        {thread.rating && <small>Jouw beoordeling · {thread.rating}/5</small>}
        {thread.received && !thread.blocked && <small>Ontvangen · {thread.received.stars}/5 {thread.received.comment}</small>}
      </div>}
      {id && thread.status!=='removed' && thread.deal==='pending' && <div className="deal-note">
        {thread.buyer ? <>
          <strong>Heb je het artikel ontvangen?</strong>
          <small>Bevestig pas na controle en betaling. Dit rondt de deal definitief af.</small>
          {!thread.blocked && <button className="primary" disabled={sending} onClick={()=>deal('confirm')}>Ontvangst bevestigen</button>}
        </> : <strong>Wachten op bevestiging van de koper</strong>}
        <button className="text-button" disabled={sending} onClick={()=>deal('cancel')}>{thread.buyer?'Verkoop ging niet door':'Aanvraag intrekken'}</button>
      </div>}
      {id && !requestChat && !thread.buyer && !thread.blocked && !thread.deal && (!thread.agreed || thread.own_offer) && thread.status!=='removed' &&
        (confirming ? <div className="deal-note">
          <strong>Verkocht aan {thread.partner || 'deze koper'}?</strong>
          <small>Bevestig alleen na betaling en overdracht. De advertentie gaat uit de verkoop.</small>
          <button className="primary" disabled={sending} onClick={()=>deal('request')}>Overdracht bevestigen</button>
          <button className="text-button" disabled={sending} onClick={()=>setConfirming(false)}>{t("Annuleren")}</button>
        </div> : <button className="secondary" onClick={()=>setConfirming(true)}>Verkoop afronden</button>)}
      {thread.blocked && <p role="status">Berichten en biedingen zijn geblokkeerd.</p>}
      {!thread.blocked && canStartOffer && !offerDraft && <button className="secondary" disabled={sending} onClick={() => setOfferDraft({})}>Doe een bod</button>}
      {!thread.blocked && offerDraft && canSubmitOffer && <form className="offer-form" onSubmit={event => {
        event.preventDefault();
        void sendOffer(counterTarget ? 'counter' : 'offer', counterTarget);
      }}>
        <label>{counterTarget ? 'Jouw tegenbod (SRD)' : 'Jouw bod (SRD)'}
          <input autoFocus inputMode="decimal" placeholder="0,00" maxLength={12}
            value={amount} onChange={event => setAmount(event.target.value)} required disabled={sending} />
        </label>
        <div className="offer-actions">
          <button className="primary" disabled={sending}>{counterTarget ? 'Verstuur tegenbod' : 'Verstuur bod'}</button>
          <button className="secondary" type="button" disabled={sending} onClick={() => { setOfferDraft(null); setAmount(''); }}>{t("Annuleren")}</button>
        </div>
      </form>}
      {thread.deal==='confirmed' && !thread.rating && !thread.blocked && id && <details><summary>{thread.buyer?'Beoordeel de verkoper':'Beoordeel de koper'}</summary><form className="offer-form" onSubmit={async event => {
        event.preventDefault();
        setSending(true);
        setSendError('');
        try {
          const result = await call<{ stars: number }>('chat', post({ action: 'rate', stars: Number(stars), comment:new FormData(event.currentTarget).get('comment') }), { id });
          setThread(current => current && { ...current, rating: result.stars });
          setStars('');
          say('Bedankt voor je beoordeling!');
          setRefresh(value => value + 1);
        } catch (error) {
          say('Dat is niet gelukt. Controleer de melding in je gesprek.', 'oops');
          setSendError(errorText(error));
        } finally {
          setSending(false);
        }
      }}>
        <label>Hoe ging de deal?
          <select value={stars} onChange={event => setStars(event.target.value)} required disabled={sending}>
            <option value="">Kies het aantal sterren</option>
            {[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value} {value === 1 ? 'ster' : 'sterren'}</option>)}
          </select>
        </label>
        <label>Toelichting voor de ander (optioneel)<textarea name="comment" maxLength={300} rows={2}/></label>
        <button className="secondary" disabled={sending || !stars}>Beoordeling opslaan</button>
      </form></details>}
      {thread.status === 'removed' && <p>Deze advertentie is verwijderd.</p>}
      {!thread.blocked && thread.status !== 'removed' && !(offerDraft && canSubmitOffer) &&
        <>
        {pickerOpen && <div className="chat-picker" id="chat-listing-picker">
          {pickerError && <p role="alert">{pickerError}</p>}
          {!pickerError && !myListings && <p role="status">Je aanbod laden…</p>}
          {myListings?.length === 0 && <p>Je hebt nog geen actieve advertenties om bij te voegen.</p>}
          {myListings && myListings.length > 0 && <label>Kies uit je actieve advertenties
            <select value="" onChange={event => {
              const selected = myListings.find(item => item.id === event.target.value);
              if (selected) { setAttachment(selected); setPickerOpen(false); }
            }}>
              <option value="">Kies een advertentie</option>
              {myListings.map(item => <option key={item.id} value={item.id}>{item.title} · {priceText(item)}</option>)}
            </select>
          </label>}
        </div>}
        {attachment && <div className="chat-attachment"><span><Paperclip size={16} aria-hidden /> {attachment.title}</span>
          <button type="button" className="text-button" aria-label="Verwijder bijlage" disabled={sending} onClick={() => setAttachment(undefined)}><X size={18} aria-hidden /></button>
        </div>}
        <form className="chat-composer" onSubmit={send}>
          <button className="attach-listing secondary" type="button" disabled={sending} aria-expanded={pickerOpen}
            aria-controls={pickerOpen ? 'chat-listing-picker' : undefined} aria-label="Advertentie bijvoegen"
            title="Advertentie bijvoegen" onClick={() => setPickerOpen(!pickerOpen)}><Paperclip aria-hidden /></button>
          <textarea aria-label={t("Bericht")} placeholder={t("Schrijf een bericht…")} rows={2} value={body} maxLength={2000} readOnly={sending}
            onChange={event => setBody(event.target.value)}
            onKeyDown={event => {
              if (!enterSends || event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.repeat) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }} />
          <button className="primary" aria-label="Verstuur bericht" title="Verstuur bericht" disabled={sending || (!body.trim() && !attachment)}><Send aria-hidden /></button>
        </form></>}
      </div>
    </>}
  </dialog>;
}

const inboxTime = new Intl.DateTimeFormat('nl-SR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Paramaribo' });
const inboxDate = new Intl.DateTimeFormat('nl-SR', { day: 'numeric', month: 'short', timeZone: 'America/Paramaribo' });
const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Paramaribo' });

function ConversationRow({ thread, open }: { thread: Conversation; open: (id: string) => void }) {
  const date = thread.created_at ? new Date(thread.created_at) : undefined;
  const count = thread.unread_count ?? (thread.unread ? 1 : 0);
  const preview = thread.search_preview || thread.preview;
  const mine = thread.search_preview ? thread.search_mine : thread.latest_mine;
  const initials = thread.partner?.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
  return <li>
    <button type="button" className="inbox-row chat-notice" data-unread={count > 0} onClick={() => open(thread.id)}>
      <ProfileAvatar className="inbox-avatar"
        src={thread.partner && thread.avatar_revision != null ? profilePhotoUrl(thread.partner, 'avatar', thread.avatar_revision) : undefined}
        fallback={initials || <MessageCircle size={20} />} />
      <span className="inbox-content">
        <strong>{thread.partner || thread.title}</strong>
        {thread.partner && <span className="inbox-subject">{thread.title}</span>}
        {preview && <span className="inbox-preview">{mine && 'Jij: '}{preview}</span>}
        {thread.unread_offer && <span className="inbox-offer"><Tag size={13} aria-hidden /> Bodupdate</span>}
      </span>
      <span className="inbox-meta">
        {date && <time dateTime={thread.created_at}>{(localDay.format(date) === localDay.format(new Date()) ? inboxTime : inboxDate).format(date)}</time>}
        {count > 0 ? <span className="inbox-unread" aria-label={count + ' ongelezen berichten'}>{count > 99 ? '99+' : count}</span>
          : <ChevronRight size={17} aria-hidden />}
      </span>
    </button>
  </li>;
}

export function ChatInbox({ open }: { open: (id: string) => void }) {
  const t = useT();
  const [threads, setThreads] = useState<Conversation[]>();
  const view = useListView('conversations');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const term = query.trim();

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let busy = false;
    async function load() {
      if (controller.signal.aborted || busy) return;
      clearTimeout(timer);
      busy = true;
      try {
        const result = await call<Conversation[]>('chat', { signal: controller.signal }, { q: term, unread: unreadOnly ? '1' : '0' });
        if (!controller.signal.aborted) { setThreads(result); setError(''); }
      } catch (error) {
        if (!controller.signal.aborted) setError(errorText(error));
      } finally {
        busy = false;
        if (!controller.signal.aborted) timer = setTimeout(load, 10000);
      }
    }
    setThreads(undefined);
    setError('');
    timer = setTimeout(load, term ? 250 : 0);
    window.addEventListener('baiseri-refresh', load);
    return () => { controller.abort(); clearTimeout(timer); window.removeEventListener('baiseri-refresh', load); };
  }, [term, unreadOnly, attempt]);

  return <section className="inbox" aria-label={t("Gesprekken")}>
    <ListView view={view} />
    <div className="inbox-tools">
      <div className="inbox-search">
        <Search size={19} aria-hidden />
        <input type="search" aria-label={t("Zoek in je berichten")} placeholder={t("Zoek in je berichten")} value={query}
          maxLength={100} onChange={event => setQuery(event.target.value)} />
      </div>
      <div className="inbox-filters" role="group" aria-label="Filter gesprekken">
        <button type="button" aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>{t("Alle")}</button>
        <button type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>{t("Ongelezen")}</button>
      </div>
    </div>
    {error && <p className="error" role="alert">{error} <button type="button" className="text-button" onClick={() => setAttempt(attempt + 1)}>{t("Probeer opnieuw")}</button></p>}
    {!threads && !error && <p role="status">{term ? 'Zoeken…' : 'Berichten laden…'}</p>}
    {threads?.length === 0 && <p className="empty" role="status">{term ? 'Geen gesprekken gevonden. Probeer een andere zoekterm of kies Alle.' : unreadOnly ? 'Je hebt geen ongelezen gesprekken.' : 'Je hebt nog geen gesprekken.'}</p>}
    {!!threads?.length && <ul className="listing-list inbox-list list-view-collection" data-list-view={view.mode}>{threads.map(thread => <ConversationRow key={thread.id} thread={thread} open={open} />)}</ul>}
  </section>;
}
