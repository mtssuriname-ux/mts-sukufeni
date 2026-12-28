import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronRight, MessageCircle } from 'lucide-react';
import { call, errorText, post } from './client';
import { supportCategories, supportReference, supportStatuses, type SupportMessage, type SupportTicket } from './support';
import { notificationDate } from './AdminNotificationStatus';
import { ListView, useListView } from './ListView';
import './support.css';

type Queue = { items: SupportTicket[]; more: boolean };
type Thread = { ticket: SupportTicket; messages: SupportMessage[]; more: boolean };

function useRetryId() {
  const last = useRef<{ content: string; id: string } | undefined>(undefined);
  return {
    for(content: string) {
      if (last.current?.content !== content) last.current = { content, id: crypto.randomUUID() };
      return last.current.id;
    },
    clear() { last.current = undefined; },
  };
}

function Pager({ page, more, change, previous = 'Vorige', next = 'Volgende' }: {
  page: number; more?: boolean; change: (page: number) => void; previous?: string; next?: string;
}) {
  if (!page && !more) return null;
  return <div className="offer-actions">
    <button className="secondary" type="button" disabled={page === 0} onClick={() => change(page - 1)}>{previous}</button>
    <button className="secondary" type="button" disabled={!more} onClick={() => change(page + 1)}>{next}</button>
  </div>;
}

function SupportThread({ id, staff, back }: { id: string; staff: boolean; back: () => void }) {
  const [thread, setThread] = useState<Thread>();
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const retryId = useRetryId();
  const params = { id, ...(staff && { beheer: '1' }) };

  useEffect(() => {
    const controller = new AbortController();
    call<Thread>('support', { signal: controller.signal }, { id, page: String(page), ...(staff && { beheer: '1' }) })
      .then(data => { if (!controller.signal.aborted) setThread(data); })
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [id, staff, page, attempt]);

  function refresh() { setError(''); setPage(0); setAttempt(value => value + 1); }

  async function act(input: { action: string; id?: string; body?: string }, form?: HTMLFormElement) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await call('support', post(input), params);
      form?.reset();
      retryId.clear();
      refresh();
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = String(new FormData(form).get('body') ?? '').trim();
    if (body) void act({ action: 'message', id: retryId.for(body), body }, form);
  }

  return <section data-guide="support-thread" className="support-screen">
    <div className="offer-actions">
      <button type="button" className="text-button" disabled={busy} onClick={back}>Terug naar tickets</button>
      <button type="button" className="text-button" disabled={busy} onClick={refresh}>Vernieuwen</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {!thread && !error && <p role="status">Ticket laden…</p>}
    {thread && <>
      <h2>{thread.ticket.subject}</h2>
      <p>#{supportReference(id)} · {supportCategories[thread.ticket.category]} · <strong>{supportStatuses[thread.ticket.status]}</strong>
        {thread.ticket.requester && ' · ' + thread.ticket.requester}</p>
      <Pager page={page} more={thread.more} previous="Nieuwere berichten" next="Oudere berichten" change={setPage} />
      <ul className="listing-list support-thread" aria-label="Berichten in dit ticket">
        {thread.messages.map(message => <li key={message.id} className="support-message">
          <div><strong>{message.mine ? 'Jij' : message.staff ? 'SukuFeni beheer' : thread.ticket.requester ?? 'Gebruiker'}</strong>
            <small><time dateTime={message.created_at}>{notificationDate(message.created_at)}</time></small></div>
          <p>{message.body}</p>
        </li>)}
      </ul>
      {thread.ticket.status !== 'closed' && <form className="support-form" onSubmit={submit}>
        <label>Antwoord<textarea name="body" required maxLength={2000} rows={4} disabled={busy} /></label>
        <button className="primary support-reply" type="submit" disabled={busy}>Antwoord versturen</button>
      </form>}
      {staff && <button className="secondary support-close" type="button" disabled={busy}
        onClick={() => void act({ action: thread.ticket.status === 'closed' ? 'reopen' : 'close' })}>
        {thread.ticket.status === 'closed' ? 'Ticket heropenen' : 'Ticket sluiten'}
      </button>}
    </>}
  </section>;
}

export function Support({ staff = false, account, clearAccount }: {
  staff?: boolean; account?: { id: string; name: string }; clearAccount?: () => void;
}) {
  const view = useListView(staff ? 'admin-tickets' : 'support-tickets');
  const [filter, setFilter] = useState(staff && !account ? 'open' : '');
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [queue, setQueue] = useState<Queue>();
  const [opened, setOpened] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const retryId = useRetryId();

  useEffect(() => {
    if (opened || creating) return;
    const controller = new AbortController();
    call<Queue>('support', { signal: controller.signal }, {
      page: String(page), status: filter, ...(staff && { beheer: '1' }), ...(account && { account: account.id }),
    }).then(data => { if (!controller.signal.aborted) setQueue(data); })
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [staff, account, filter, page, attempt, opened, creating]);

  function refresh() { setError(''); setQueue(undefined); setAttempt(value => value + 1); }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const details = { subject: String(form.get('subject')).trim(), category: form.get('category'), body: String(form.get('body')).trim() };
    setBusy(true);
    setError('');
    try {
      const result = await call<{ id: string }>('support', post({ ...details, action: 'create', id: retryId.for(JSON.stringify(details)) }));
      retryId.clear();
      setCreating(false);
      setOpened(result.id);
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  if (opened) return <SupportThread key={opened} id={opened} staff={staff} back={() => { setOpened(undefined); refresh(); }} />;
  return <section className="support-screen" data-guide={staff ? 'admin-tickets' : 'support'}>
    {!staff && <>
      <h1>Hulp en klachten</h1>
      <p>Stuur een vraag, verzoek of klacht naar SukuFeni. Alleen jij en de beheerders kunnen je tickets en antwoorden lezen.</p>
    </>}
    {!staff && (creating
      ? <form className="support-form dashboard-panel" onSubmit={create}>
        <label>Type<select name="category">{Object.entries(supportCategories).map(([id,label]) => <option value={id} key={id}>{label}</option>)}</select></label>
        <label>Onderwerp<input name="subject" required minLength={3} maxLength={100} /></label>
        <label>Bericht<textarea name="body" required maxLength={2000} rows={4} /></label>
        <div className="offer-actions">
          <button className="primary" disabled={busy}>Ticket indienen</button>
          <button className="secondary" type="button" disabled={busy} onClick={() => { setCreating(false); refresh(); }}>Annuleren</button>
        </div>
      </form>
      : <button className="primary support-new" type="button" onClick={() => { setError(''); setCreating(true); }}><MessageCircle aria-hidden /> Nieuw ticket</button>)}
    {error && <p className="error" role="alert">{error}</p>}
    {!creating && <>
      {account && <p>Tickets van {account.name} <button type="button" className="text-button" onClick={clearAccount}>Alle gebruikers</button></p>}
      <div className="support-tools">
        <label>Status<select name="ticket-status" value={filter} onChange={event => { setFilter(event.target.value); setPage(0); refresh(); }}>
          <option value="">Alle statussen</option>
          {Object.entries(supportStatuses).map(([id,label]) => <option value={id} key={id}>{label}</option>)}
        </select></label>
        <ListView view={view} />
        <button className="text-button" type="button" onClick={refresh}>Vernieuwen</button>
      </div>
      {!queue && !error && <p role="status">Tickets laden…</p>}
      {queue?.items.length === 0 && <p>{staff ? 'Geen tickets gevonden.' : 'Je hebt geen tickets met deze status.'}</p>}
      {!!queue?.items.length && <ul className="account-rows list-view-collection support-tickets" data-list-view={view.mode}>
        {queue.items.map(ticket => <li key={ticket.id}>
          <button type="button" onClick={() => { setError(''); setOpened(ticket.id); }}>
            <span><strong>{ticket.subject}</strong><small>#{supportReference(ticket.id)} · {supportCategories[ticket.category]} · {supportStatuses[ticket.status]}</small>
              <small>{ticket.requester && ticket.requester + ' · '}{notificationDate(ticket.updated_at)}</small></span><ChevronRight size={17} aria-hidden />
          </button>
        </li>)}
      </ul>}
      <Pager page={page} more={queue?.more} change={next => { setPage(next); refresh(); }} />
    </>}
  </section>;
}
