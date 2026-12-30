import { Support } from './Support';
import { isReminderKind, reminderLabels } from './adminReminders';
import { ListView, useListView } from './ListView';
import { AdminWork } from './AdminWork';
import type { ExchangeRate } from './currency';
import { ViewedCount, VisitorCounts, type TrafficTotals } from './VisitorCounts';
import { sellerModules, type SellerModule } from './sellerModules';
import { android } from './PhoneAlerts';
import { DisplayPrice, useExchangeRate, useSaveExchangeRate } from './Pricing';
import type { ListingAmount } from './marketplace';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, BadgeCheck, Ban, BarChart3, Bell, Boxes, Check, ChevronRight, Image, ExternalLink, Eye, LayoutDashboard, Mail, MessageCircle, Settings, ShieldCheck, Tag, UserRound, UserRoundPlus, Users, X } from 'lucide-react';
import { call, endpoint, errorText, post } from './client';
import { listingStatusLabels, type ListingStatus } from './catalog';
import { AdminNotificationStatus, notificationDate, ReminderSummary, type ReminderStatus } from './AdminNotificationStatus';
import { VerificationReminderButton } from './AdminVerificationReminder';
import { Guide } from './Guide';
import { listingLink } from './listingLink';
import './admin-dashboard.css';

type Metrics = { active: number; sold: number; paused?: number; total: number; views: number };
type Item = ListingAmount & { id: string; title: string; status: ListingStatus; view_count: number };
type ProfileProgress = { verified?: boolean; hasPhoto?: boolean; hasPushDevice?: boolean };

type Account = ProfileProgress & { id: string; name: string; email: string; verified: boolean; blocked: boolean; admin: boolean; activeListings?: number; totalListings?: number; reminder?: ReminderStatus | null };
type AdminStats = { users: number; verified: number; blocked: number; active: number; sold: number; views: number };
type AccountList = { accounts: Account[]; stats: AdminStats; more: boolean };
type MemberListing = Item & {
  description: string; district: string; is_example: boolean; category: string; condition: string; payment: string; seller_note: string;
};
type AccountDetail = { account: Account & { registered: string; username?: string; adultConfirmed?: boolean; supportAdmin?: boolean; superAdmin?: boolean; extra: number; capacity: number; business: boolean }; metrics: Metrics; traffic?: TrafficTotals | null;
  listings: MemberListing[]; more: boolean };

const number = new Intl.NumberFormat('nl-SR');
const date = new Intl.DateTimeFormat('nl-SR', { dateStyle: 'medium', timeZone: 'America/Paramaribo' });

type Figure = [label: string, count: number, tone?: string, Icon?: typeof Users];
function Figures({ rows }: { rows: Figure[] }) {
  return <dl className="account-figures">
    {rows.map(([label, value, tone, Icon]) => <div key={label} data-tone={tone}>
      {Icon && <Icon className="admin-stat-icon" size={19} aria-hidden />}
      <dt>{label}</dt><dd>{number.format(value)}</dd>
    </div>)}
  </dl>;
}

export function ProfileOverview({ openListings, openItem, openAdmin, compact = false }: {
  openListings: () => void; openItem: (id: string) => void; openAdmin: () => void; compact?: boolean;
}) {
  const [summary,setSummary] = useState<{ metrics: Metrics; listings: Item[]; admin: boolean }>();
  const [error,setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    call<NonNullable<typeof summary>>('profile-dashboard',{signal:controller.signal})
      .then(result => { if (!controller.signal.aborted) setSummary(result); })
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, []);
  return <section className="profile-overview" aria-label={compact ? "Advertentiestatistieken" : undefined} aria-labelledby={compact ? undefined : "my-items"}>
    {!compact && <div className="dashboard-heading"><h2 id="my-items">Mijn advertenties</h2>
      <button type="button" className="text-button" onClick={openListings}>Alles bekijken <ChevronRight size={17} aria-hidden /></button>
    </div>}
    {summary ? <>
      <Figures rows={[[ 'Actief',summary.metrics.active ],[ 'Verkocht',summary.metrics.sold ],[ 'Advertenties bekeken',summary.metrics.views ]]} />
      {summary.listings.length ? <ul className="account-rows">
        {summary.listings.map(item => <li key={item.id}><button type="button" onClick={() => openItem(item.id)}>
          <img src={endpoint('photo',{id:item.id})} alt="" loading="lazy" />
          <span><strong>{item.title}</strong><small>{listingStatusLabels[item.status]} · <DisplayPrice item={item} /></small><ViewedCount count={item.view_count} /></span>
          <ChevronRight size={18} aria-hidden />
        </button></li>)}
      </ul> : <p>Je hebt nog geen eigen advertenties.</p>}
      {summary.admin && <button type="button" className="secondary open-admin" onClick={openAdmin}>
        <ShieldCheck size={19} aria-hidden /> Beheerdashboard
      </button>}
    </> : <p role={error ? 'alert' : 'status'}>{error || 'Je advertenties laden…'}</p>}
  </section>;
}

type SiteTraffic = { visitors: number; views: number; daily: { day: string; visitors: number; views: number }[] };
const trafficDate = new Intl.DateTimeFormat('nl-SR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function SiteVisitors() {
  const [days, setDays] = useState('7');
  const [traffic, setTraffic] = useState<SiteTraffic>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    call<SiteTraffic>('admin-dashboard', { signal: controller.signal }, { section: 'site-traffic', days })
      .then(data => { if (!controller.signal.aborted) setTraffic(data); })
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [days, retry]);

  return <div className="admin-traffic">
    <label>Periode<select value={days} onChange={event => {
      setTraffic(undefined); setError(''); setDays(event.target.value);
    }}>
      <option value="7">Laatste 7 dagen</option>
      <option value="30">Laatste 30 dagen</option>
    </select></label>
    {error ? <>
      <p role="alert">{error}</p>
      <button type="button" className="secondary" onClick={() => { setError(''); setRetry(value => value + 1); }}>Opnieuw proberen</button>
    </> : traffic ? <>
      <Figures rows={[[ 'Bezoekers (geschat)', traffic.visitors ], [ 'Pagina’s bekeken', traffic.views ]]} />
      <p className="field-hint">We schatten het aantal bezoekers op basis van unieke browsers. Eén bezoeker kan meerdere pagina’s bekijken.</p>
      {traffic.daily.length ? <details className="admin-traffic-days">
        <summary>Bekijk per dag</summary>
        <table>
          <thead><tr><th scope="col">Datum</th><th scope="col">Bezoekers (geschat)</th><th scope="col">Pagina’s bekeken</th></tr></thead>
          <tbody>{traffic.daily.map(day => <tr key={day.day}>
            <th scope="row">{trafficDate.format(new Date(day.day + 'T00:00:00Z'))}</th>
            <td>{number.format(day.visitors)}</td><td>{number.format(day.views)}</td>
          </tr>)}</tbody>
        </table>
      </details> : <p>Nog geen websitebezoek gemeten in deze periode.</p>}
    </> : <p role="status">Bezoekcijfers laden…</p>}
  </div>;
}

type RegistrationNotice = ProfileProgress & {
  id: string; name: string; username: string | null; total_users: number; created_at: string; unread: boolean; verified?: boolean; blocked?: boolean; reminder?: ReminderStatus | null;
};

function AdminRegistrations({ unreadCount, revision, onUpdate, openAccount, highlight }: {
  unreadCount: number; revision: number; onUpdate: () => void; openAccount: (id: string) => void; highlight?: string;
}) {
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const view = useListView('registrations');
  const [result, setResult] = useState<{ items: RegistrationNotice[]; more: boolean }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    call<NonNullable<typeof result>>('admin-dashboard', { signal: controller.signal }, { section: 'registrations', page: String(page) })
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [page, version, unreadCount, revision]);
  const unread = result?.items.filter(item => item.unread).map(item => item.id) ?? [];

  async function markRead(ids: string[]) {
    if (!ids.length || busy) return;
    setBusy(true); setError('');
    try {
      await call('admin-dashboard', post({ action: 'read-registrations', ids }));
      setResult(current => current && { ...current, items: current.items.map(item => ids.includes(item.id) ? { ...item, unread: false } : item) });
      setVersion(value => value + 1);
      window.dispatchEvent(new Event('baiseri-refresh'));
    } catch (error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }

  return <div className="admin-registrations">
    <ListView view={view} />
    {error && <p role="alert">{error}</p>}
    {!result && !error && <p role="status">Registraties laden…</p>}
    {!result && error && <button className="secondary" type="button" onClick={() => {
      setError(''); setVersion(value => value + 1);
    }}>Opnieuw proberen</button>}
    {result && (result.items.length ? <>
      <ul className="admin-registration-list admin-registration-cards list-view-collection" data-list-view={view.mode}>
        {result.items.map(item => <li key={item.id} className={item.id === highlight ? 'admin-registration-highlight' : undefined}>
          <div className="admin-registration-header">
            <button className="admin-registration-account" type="button" onClick={() => openAccount(item.id)}>
              <span className="admin-registration-icon"><UserRound size={18} aria-hidden /></span>
              <span><strong>{item.name}</strong>{item.username && <small>@{item.username}</small>}</span>
              <ChevronRight size={18} aria-hidden />
            </button>
            {item.unread && <span className="admin-pill" data-tone="green">Nieuw</span>}
          </div>
          <div className="admin-registration-meta">
            <ProfileProgressIcons progress={item} />
            <small><time dateTime={item.created_at}>{date.format(new Date(item.created_at))}</time> · Totaal bij melding: {number.format(item.total_users)} accounts</small>
          </div>
          <ReminderSummary reminder={item.reminder} verified={item.verified} />
          {(!item.blocked || item.unread) && <div className="admin-registration-actions">
            {!item.blocked && <VerificationReminderButton id={item.id} name={item.name} verified={item.verified}
              pushPending={item.hasPushDevice === false} reminder={item.reminder} onUpdate={onUpdate} />}
            {item.unread && <button className="secondary admin-registration-read-one" type="button"
              aria-label={'Markeer als gelezen: ' + item.name} onClick={() => void markRead([item.id])} disabled={busy}>
              <Check size={17} aria-hidden /> Markeer als gelezen
            </button>}
          </div>}
        </li>)}
      </ul>
      {!!unread.length && <button className="secondary admin-registration-read" type="button" onClick={() => void markRead(unread)} disabled={busy}>Markeer getoonde meldingen als gelezen</button>}
      <Pages page={page} more={result.more} go={next => { setResult(undefined); setError(''); setPage(next); }} />
    </> : <p>Nog geen registratiemeldingen sinds deze functie beschikbaar is.</p>)}
  </div>;
}

function ProfileProgressIcons({ progress, expanded = false }: { progress: ProfileProgress; expanded?: boolean }) {
  const steps = [
    { Icon: Image, done: progress.hasPhoto, yes: 'Profielfoto toegevoegd', no: 'Profielfoto ontbreekt' },
    { Icon: Mail, done: progress.verified, yes: 'E-mail bevestigd', no: 'E-mail nog niet bevestigd' },
    { Icon: Bell, done: progress.hasPushDevice, yes: 'Pushmeldingen ingesteld', no: 'Pushmeldingen nog niet ingesteld' },
  ];
  return <span className="admin-profile-status" data-expanded={expanded}>
    {steps.map(({ Icon, done, yes, no }) => {
      const label = done ? yes : no;
      return <span className="admin-status-icon" key={yes} data-complete={!!done} title={label}
        role={expanded ? undefined : 'img'} aria-label={expanded ? undefined : label}>
        <Icon size={17} aria-hidden />{done ? <Check size={11} aria-hidden /> : <X size={11} aria-hidden />}
        {expanded && label}
      </span>;
    })}
  </span>;
}

type SellerModuleReview = { id: string; name: string; username: string | null; module: SellerModule; reviewed: boolean };

function SellerModuleQueue() {
  const view = useListView('module-requests');
  const [rows, setRows] = useState<SellerModuleReview[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    call<SellerModuleReview[]>('admin-dashboard', { signal: controller.signal }, { section: 'seller-modules' })
      .then(setRows).catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [attempt]);

  async function review(row: SellerModuleReview, kind: 'viewed' | 'approved' | 'declined') {
    setBusy(true);
    setError('');
    try {
      setRows(await call<SellerModuleReview[]>('admin-dashboard', post({
        action: 'review-seller-module', id: row.id, module: row.module, kind,
      })));
      window.dispatchEvent(new Event('baiseri-refresh'));
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return <>
    {error && <p className="error" role="alert">{error}</p>}
    <ListView view={view} />
    {!rows && error && <button className="secondary" type="button" onClick={() => {
      setError(''); setAttempt(value => value + 1);
    }}>Probeer opnieuw</button>}
    {!rows && !error && <p role="status">Aanvragen laden…</p>}
    {rows?.length === 0 && <p role="status">Geen openstaande moduleaanvragen.</p>}
    {!!rows?.length && <div className="list-view-collection admin-module-results" data-list-view={view.mode}>{rows.map(row => <article key={row.id + ':' + row.module}>
      <strong>{row.name}{row.username && ' · @' + row.username}</strong>
      <span>{sellerModules[row.module].label}</span>
      <div className="offer-actions">
        {!row.reviewed && <button className="secondary" type="button" disabled={busy}
          onClick={() => void review(row, 'viewed')}>Markeer als bekeken</button>}
        <button className="primary" type="button" disabled={busy} onClick={() => void review(row, 'approved')}>Goedkeuren</button>
        <button className="secondary" type="button" disabled={busy} onClick={() => void review(row, 'declined')}>Afwijzen</button>
      </div>
    </article>)}</div>}
  </>;
}

function ManualCmeRate() {
  const acceptRate = useSaveExchangeRate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setMessage(undefined);
    try {
      const { rate } = await call<{ rate: ExchangeRate }>('admin-dashboard', post({
        action: 'save-cme-rate', usd: values.get('usd'), eur: values.get('eur'), observed: values.get('observed'),
      }));
      acceptRate(rate);
      setMessage({ text:'CME-koers opgeslagen.', error:false });
    } catch (error) { setMessage({ text:errorText(error), error:true }); }
    finally { setBusy(false); }
  }
  return <details data-guide="admin-cme-rate">
    <summary>CME-koers handmatig bijwerken</summary>
    <p>Open <a href="https://www.cme.sr/" target="_blank" rel="noopener noreferrer">CME</a>. Neem bij Cash Rate de bedragen onder We Sell en het tijdstip van CME over.</p>
    <form onSubmit={save}>
      <label>USD-verkoopkoers in SRD<input name="usd" inputMode="decimal" required maxLength={9} /></label>
      <label>EUR-verkoopkoers in SRD<input name="eur" inputMode="decimal" required maxLength={9} /></label>
      <label>Tijdstip bij CME (Surinaamse tijd)<input name="observed" type="datetime-local" required /></label>
      <button type="submit" className="secondary" disabled={busy}>CME-koers opslaan</button>
    </form>
    {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
  </details>;
}

function ReminderHistory({ id, revision }: { id: string; revision: number }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [history, setHistory] = useState<{ items: {
    id: string; kind: string; actor_name: string | null; sent_at: string;
  }[]; more: boolean }>();

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setError('');
    call<NonNullable<typeof history>>('admin-dashboard', { signal: controller.signal }, { section: 'reminder-history', id, page: String(page) })
      .then(data => { if (!controller.signal.aborted) setHistory(data); })
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [open, id, page, revision, retry]);

  return <details className="dashboard-panel admin-reminder-history" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Verstuurde herinneringen</summary>
    {open && <>
      {error && <p className="error" role="alert">{error} <button className="text-button" type="button" onClick={() => setRetry(value => value + 1)}>Opnieuw laden</button></p>}
      {!history && !error && <p role="status">Herinneringen laden…</p>}
      {history?.items.length === 0 && <p>Geen verzonden herinneringen in de historie.</p>}
      {!!history?.items.length && <ul className="account-rows">{history.items.map(item => <li key={item.id}>
        <strong>{isReminderKind(item.kind) ? reminderLabels[item.kind] : 'Herinnering'}</strong>
        <small><time dateTime={item.sent_at}>{notificationDate(item.sent_at)}</time> · {item.actor_name ?? 'Afzender onbekend'}</small>
        <small>Geaccepteerd door maildienst</small>
      </li>)}</ul>}
      <Pages page={page} more={history?.more ?? false} go={next => { setHistory(undefined); setPage(next); }} />
    </>}
  </details>;
}

const adminSections = [
  { id: 'overview', label: 'Overzicht', Icon: LayoutDashboard },
  { id: 'registrations', label: 'Nieuwe registraties', Icon: UserRoundPlus },
  { id: 'users', label: 'Gebruikers', Icon: Users },
  { id: 'modules', label: 'Moduleaanvragen', Icon: Boxes },
  { id: 'tickets', label: 'Supporttickets', Icon: MessageCircle },
  { id: 'traffic', label: 'Websitebezoek', Icon: BarChart3 },
  { id: 'work', label: 'Werkoverzicht', Icon: Tag },
  { id: 'settings', label: 'Instellingen', Icon: Settings },
] as const;
export type AdminSection = typeof adminSections[number]['id'];

export function AdminDashboard({ unreadRegistrations, initialSection, registrationId, openProfile, openModeration, campaign }: {
  unreadRegistrations: number; initialSection: AdminSection; registrationId?: string; openProfile: () => void; openModeration: () => void; campaign?: ReactNode;
}) {
  const rate = useExchangeRate();
  const [role, setRole] = useState<'owner' | 'support'>();
  const [accessError, setAccessError] = useState('');
  const [section, setSection] = useState(initialSection);
  const sectionHeading = useRef<HTMLHeadingElement>(null);
  const focusSection = useRef(initialSection !== 'overview');
  const needsAccounts = section === 'users' || section === 'overview';
  const [filter,setFilter] = useState('all');
  const [sort,setSort] = useState('new');
  const [selected,setSelected] = useState<string>();
  const [openListing, setOpenListing] = useState<MemberListing>();
  const [page,setPage] = useState(0);
  const [ticketAccount, setTicketAccount] = useState<{ id: string; name: string }>();
  const [listingPage,setListingPage] = useState(0);
  const [query,setQuery] = useState('');
  const accountView = useListView('admin-users');
  const [list,setList] = useState<AccountList>();
  const [detail,setDetail] = useState<AccountDetail>();
  const [version,setVersion] = useState(0);
  const [error,setError] = useState('');
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(false);
  const [confirming,setConfirming] = useState(false);
  const [confirmation,setConfirmation] = useState('');
  const [confirmBlock,setConfirmBlock] = useState(false);
  const [confirmRole, setConfirmRole] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    call<{ allowed: boolean; role?: 'owner' | 'support' }>('admin-dashboard', { signal: controller.signal }, { access: '1' })
      .then(result => {
        if (controller.signal.aborted) return;
        if (result.allowed && result.role) setRole(result.role);
        else setAccessError('Je hebt geen toegang tot het beheerdashboard.');
      }).catch(reason => { if (!controller.signal.aborted) setAccessError(errorText(reason)); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!focusSection.current || selected) return;
    const frame = requestAnimationFrame(() => {
      focusSection.current = false;
      sectionHeading.current?.scrollIntoView({ block: 'nearest' });
      sectionHeading.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [section, selected]);

  useEffect(() => {
    if (!selected && !needsAccounts) return;
    const controller = new AbortController();
    const options = {signal:controller.signal};
    setError('');
    const load = selected
      ? call<AccountDetail>('admin-dashboard',options,{id:selected,page:String(listingPage)}).then(data => {
        if (!controller.signal.aborted) setDetail(data);
      })
      : call<AccountList>('admin-dashboard',options,{q:query,filter,sort,page:String(page)}).then(data => {
        if (!controller.signal.aborted) setList(data);
      });
    void load.catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  },[selected,needsAccounts,page,listingPage,query,filter,sort,version,unreadRegistrations]);

  function select(id?: string) {
    if (!id) focusSection.current = true;
    setSelected(id);
    setOpenListing(undefined);
    setListingPage(0);
    setDetail(undefined);
    setConfirming(false);
    setConfirmBlock(false);
    setConfirmRole(false);
    setConfirmation('');
    setStatus('');
    window.scrollTo(0,0);
  }

  function openSection(next: AdminSection) {
    if (section === next) return;
    focusSection.current = true;
    setSection(next);
    setTicketAccount(undefined);
    setError('');
    setStatus('');
  }

  function filterUsers(next: string) {
    setFilter(next);
    setQuery('');
    setPage(0);
    openSection('users');
  }

  async function change(action: 'set-extra'|'block'|'unblock'|'delete', extra?: number, pauseListings?: boolean) {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const result=await call<{pausedCount?:number}>('admin-dashboard',post({ id:selected,action,extra,confirm:confirmation,pauseListings }));
      setConfirmBlock(false);
      if (action === 'delete') {
        select();
        setPage(0);
      }
      setVersion(value => value+1);
      setStatus(({ 'set-extra':'Aantal extra plaatsen opgeslagen.', block:result.pausedCount ? `Account geblokkeerd. Gepauzeerde advertenties: ${result.pausedCount}.` : 'Account geblokkeerd.', unblock:'Account gedeblokkeerd.', delete:'Account en bijbehorende gegevens verwijderd.' })[action]);
    } catch (error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }

  async function changeRole(grant: boolean) {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await call('admin-dashboard', post({ action: 'set-support-role', id: selected, grant }));
      setConfirmRole(false);
      setDetail(undefined);
      refreshAccounts();
      setStatus(grant ? 'Beheerdersrol toegekend.' : 'Beheerdersrol ingetrokken.');
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  const notice = <>{error && <p className="error" role="alert">{error}</p>}{status && <p className="success" role="status">{status}</p>}</>;
  const { account, metrics } = detail ?? {};
  const refreshAccounts = () => setVersion(value => value + 1);
  const sectionInfo = adminSections.find(item => item.id === section)!;
  const SectionIcon = sectionInfo.Icon;
  if (!role) return accessError ? <p role="alert">{accessError}</p> : <p role="status">Toegang controleren…</p>;
  const owner = role === 'owner';
  return selected ? <section className="admin-dashboard" data-guide="admin-user">
    <button type="button" className="text-button back" onClick={() => select()} disabled={busy}><ArrowLeft size={19} aria-hidden /> {sectionInfo.label}</button>
    {notice}
    {detail && account && metrics ? <>
      <h1>{account.name}</h1>
      <p className="dashboard-account-info">{account.email}<br />Sinds {date.format(new Date(account.registered))} · {account.verified ? 'E-mail geverifieerd' : 'E-mail nog niet geverifieerd'}{account.superAdmin ? ' · Superbeheerder' : account.admin ? ' · Beheerder' : ''}</p>
      {!account.blocked && <VerificationReminderButton id={account.id} name={account.name} verified={account.verified}
        pushPending={account.hasPushDevice === false} reminder={account.reminder} onUpdate={refreshAccounts} />}
      <p className="admin-user-progress"><ProfileProgressIcons progress={account} expanded /></p>
      <AdminNotificationStatus key={account.id} id={account.id} />
      <Figures rows={[[ 'Actieve advertenties',metrics.active ],[ 'Gepauzeerd',metrics.paused ?? 0 ],[ 'Verkocht',metrics.sold ],[ 'Advertenties totaal',metrics.total ],[ 'Advertenties bekeken',metrics.views ]]} />
      <p>{account.username && <>@{account.username} · </>}18+-verklaring {account.adultConfirmed ? 'opgeslagen' : 'ontbreekt'}</p>
      <ReminderHistory key={account.id} id={account.id} revision={version} />
      <button type="button" className="secondary" onClick={() => {
        openSection('tickets');
        setTicketAccount({ id: account.id, name: account.name });
        select();
      }}>Bekijk supporttickets</button>
      {detail.traffic && <VisitorCounts scope={account.business ? "Winkel" : "Openbaar profiel"} traffic={detail.traffic} />}
      {owner && !account.superAdmin && (account.supportAdmin || (account.verified && !account.blocked)) && <section className="dashboard-panel" data-guide="admin-role">
        <h2>Beheerdersrol</h2>
        <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmRole(value => !value)}>
          {account.supportAdmin ? 'Beheerdersrol intrekken' : 'Maak beheerder'}
        </button>
        {confirmRole && <form className="admin-confirm" onSubmit={event => { event.preventDefault(); void changeRole(!account.supportAdmin); }}>
          <p>{account.supportAdmin ? 'Trek toegang tot het beheerdashboard en de beheertaken in.'
            : 'Deze persoon kan herinneringen sturen, meldingen over advertenties afhandelen, moduleaanvragen verwerken en werk registreren.'}</p>
          <button type="submit" className="primary" disabled={busy}>Bevestig rolwijziging</button>
          <button type="button" className="text-button" disabled={busy} onClick={() => setConfirmRole(false)}>Annuleren</button>
        </form>}
      </section>}
      {owner && <section className="dashboard-panel">
        <h2>Account beheren</h2>
        <form key={account.id+':'+account.extra} onSubmit={(event:FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const input=new FormData(event.currentTarget);
          void change('set-extra',Number(input.get('extra')));
        }}>
          <label>Extra advertentieplaatsen<input type="number" name="extra" min="0" max="1000000" step="1" required defaultValue={account.extra} /></label>
          <p>Huidige limiet · {number.format(account.capacity)} actieve advertenties</p>
          <button type="submit" className="secondary save-extra" disabled={busy}>Plaatsen opslaan</button>
        </form>
        {!account.admin && <div className="admin-actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => account.blocked ? void change('unblock') : setConfirmBlock(value=>!value)}>
            {account.blocked ? 'Deblokkeren' : 'Blokkeren'}
          </button>
          <button type="button" className="text-button admin-delete" disabled={busy} onClick={() => setConfirming(value => !value)}>Account verwijderen</button>
        </div>}
        {confirmBlock && <form className="admin-confirm" data-guide="admin-block" onSubmit={event=>{
          event.preventDefault();
          void change('block',undefined,new FormData(event.currentTarget).has('pause'));
        }}>
          <p>Actieve advertenties: {number.format(metrics.active)}. Bij deblokkeren zet de verkoper gepauzeerde advertenties zelf weer online.</p>
          <label className="checkbox"><input type="checkbox" name="pause" /> Pauzeer ook alle actieve advertenties</label>
          <button type="submit" className="secondary" disabled={busy}>Account blokkeren</button>
          <button type="button" className="text-button" onClick={()=>setConfirmBlock(false)} disabled={busy}>Annuleren</button>
        </form>}
        {confirming && <form className="admin-confirm" onSubmit={event => { event.preventDefault(); void change('delete'); }}>
          <p>Dit wist het account, de advertenties en bijbehorende gegevens. Typ VERWIJDEREN om te bevestigen.</p>
          <label>Bevestiging<input value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" /></label>
          <button type="submit" className="delete-confirm" disabled={busy || confirmation !== 'VERWIJDEREN'}>Definitief verwijderen</button>
        </form>}
      </section>}
      <h2>Advertenties van {account.name}</h2>
      {detail.listings.length ? <ul className="account-rows admin-listings">
        {detail.listings.map(item => <li key={item.id}>
          <button type="button" aria-haspopup="dialog" onClick={() => setOpenListing(item)}>
            <Tag size={20} aria-hidden />
            <span><strong>{item.title}</strong><small>{item.is_example ? 'Voorbeeld' : listingStatusLabels[item.status]} · <DisplayPrice item={item} /></small></span>
            <ChevronRight size={18} aria-hidden />
          </button>
        </li>)}
      </ul> : <p>Dit account heeft geen advertenties.</p>}
      {openListing && <AdminListingPreview key={openListing.id} item={openListing} close={() => setOpenListing(undefined)} />}
      <Pages page={listingPage} more={detail.more} go={setListingPage} />
    </> : !error && <p role="status">Account laden…</p>}
  </section> : <section className="admin-dashboard admin-hub" data-guide="admin-users">
    <header className="admin-hero">
      <div className="admin-hero-brand"><ShieldCheck size={25} aria-hidden /><h1>Beheerdashboard</h1></div>
      <button className="secondary admin-back-profile" type="button" onClick={openProfile}><UserRound size={17} aria-hidden /> Mijn profiel</button>
    </header>
    <nav className="admin-sections" aria-label="Beheeronderdelen">
      {adminSections.filter(item => (item.id !== 'traffic' || !android) && (item.id !== 'settings' || owner)).map(({ id, label, Icon }) =>
        <button key={id} type="button" data-admin-section={id} aria-current={section === id ? 'page' : undefined} onClick={() => openSection(id)}>
          <Icon size={19} aria-hidden /><span>{label}</span>
          {id === 'registrations' && unreadRegistrations > 0 && <b className="admin-section-count"
            aria-label={unreadRegistrations + ' ongelezen'}>{unreadRegistrations > 99 ? '99+' : unreadRegistrations}</b>}
        </button>)}
    </nav>
    <section className="admin-surface" aria-labelledby="admin-section-title" data-section={section} data-guide={section === 'registrations' ? 'admin-registrations' : undefined}>
      <div className="admin-surface-title">
        <span className="admin-surface-icon"><SectionIcon size={23} aria-hidden /></span>
        <h2 id="admin-section-title" tabIndex={-1} ref={sectionHeading}>{sectionInfo.label}</h2>
      </div>
      {notice}
      {section === 'overview' && (list ? <>
        <div className="admin-overview-grid">
          <section className="admin-metric-group" aria-labelledby="admin-accounts-metrics">
            <div className="admin-metric-title"><h3 id="admin-accounts-metrics">Accounts</h3>
              <button className="text-button" type="button" onClick={() => filterUsers('all')}>Bekijk gebruikers <ChevronRight size={16} aria-hidden /></button>
            </div>
            <Figures rows={[
              ['Gebruikers', list.stats.users, 'blue', Users],
              ['Geverifieerd', list.stats.verified, 'green', BadgeCheck],
              ['Niet geverifieerd', list.stats.users - list.stats.verified, 'gold', Mail],
              ['Geblokkeerd', list.stats.blocked, 'rose', Ban],
            ]} />
          </section>
          <section className="admin-metric-group" aria-labelledby="admin-listing-metrics">
            <div className="admin-metric-title"><h3 id="admin-listing-metrics">Advertenties</h3></div>
            <Figures rows={[
              ['Actief', list.stats.active, 'green', Tag],
              ['Verkocht', list.stats.sold, 'gold', BadgeCheck],
              ['Bekeken', list.stats.views, 'blue', Eye],
            ]} />
          </section>
        </div>
        <div className="admin-overview-actions">
          <button className="secondary" type="button" onClick={() => openSection('registrations')}>Bekijk nieuwe registraties <ChevronRight size={17} aria-hidden /></button>
          <button className="secondary" type="button" onClick={openModeration}>Bekijk advertentiemeldingen <ChevronRight size={17} aria-hidden /></button>
          <button className="secondary" type="button" onClick={() => filterUsers('unverified')}>Bekijk onbevestigde accounts <ChevronRight size={17} aria-hidden /></button>
        </div>
      </> : !error && <p role="status">Overzicht laden…</p>)}
      {section === 'registrations' && <AdminRegistrations unreadCount={unreadRegistrations} revision={version} onUpdate={refreshAccounts}
        openAccount={select} highlight={registrationId} />}
      {section === 'traffic' && !android && <SiteVisitors />}
      {section === 'modules' && <div className="admin-seller-modules"><SellerModuleQueue /></div>}
      {section === 'work' && <AdminWork />}
      {section === 'tickets' && <Support key={ticketAccount?.id ?? 'all'} staff account={ticketAccount} clearAccount={() => setTicketAccount(undefined)} />}
      {section === 'settings' && owner && <div className="admin-settings-grid">
        <section className="admin-metric-group">
          <h3>CME-koers</h3>
          <div className="admin-rate">
            <strong>{rate ? rate.labels.join(' · ') : 'Geen koers beschikbaar'}</strong>
            {rate && <span>{rate.source} · <time dateTime={rate.observedAt}>{new Date(rate.observedAt).toLocaleString('nl-NL', {
              timeZone: 'America/Paramaribo', dateStyle: 'medium', timeStyle: 'short',
            })}</time> (Suriname)</span>}
          </div>
          <ManualCmeRate />
        </section>
        {campaign && <section className="admin-metric-group"><h3>Acties</h3>{campaign}</section>}
      </div>}
      {section === 'users' && <>
        <ListView view={accountView} />
        <label>Zoek op naam of e-mailadres<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
        <div className="admin-filters">
          <label>Accountstatus<select value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }}>
            <option value="all">Alle gebruikers</option>
            <option value="blocked">Geblokkeerd</option>
            <option value="verified">Geverifieerd</option>
            <option value="unverified">Niet geverifieerd</option>
            <option value="no-photo">Profielfoto ontbreekt</option>
            <option value="no-push">Geen pushapparaat geregistreerd</option>
            <option value="incomplete-name">Naam heeft minder dan twee woorden</option>
            <option value="admin">Beheerders</option>
          </select></label>
          <label>Sorteren op<select value={sort} onChange={event => { setSort(event.target.value); setPage(0); }}>
            <option value="default">Beheerders eerst</option>
            <option value="new">Nieuwste eerst</option>
            <option value="old">Oudste eerst</option>
            <option value="name">Naam A–Z</option>
          </select></label>
        </div>
        {list ? (list.accounts.length ? <ul className="account-rows admin-users-list list-view-collection" data-list-view={accountView.mode}>
          {list.accounts.map(person => <li key={person.id}><button className="admin-user-card" type="button" onClick={() => select(person.id)}>
            {person.admin ? <ShieldCheck size={20} aria-hidden /> : <Tag size={20} aria-hidden />}
            <span><strong>{person.name}</strong><small>{person.email}{person.blocked && ' · Geblokkeerd'}</small>
              {typeof person.totalListings === 'number' && <small className="admin-card-listings">{person.activeListings ?? 0} actief · {person.totalListings} totaal</small>}</span>
            <ProfileProgressIcons progress={person} />
            <ChevronRight size={18} aria-hidden />
          </button>
            {!person.blocked && <VerificationReminderButton id={person.id} name={person.name} verified={person.verified}
              pushPending={person.hasPushDevice === false} reminder={person.reminder} onUpdate={refreshAccounts} />}
            <ReminderSummary reminder={person.reminder} verified={person.verified} />
          </li>)}
        </ul> : <p>Geen gebruikers gevonden.</p>) : !error && <p role="status">Gebruikers laden…</p>}
        {list && <Pages page={page} more={list.more} go={setPage} />}
      </>}
    </section>
  </section>;
}

function AdminListingPreview({ item, close }: { item: MemberListing; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);

  return <dialog ref={dialog} className="storefront-category-sheet admin-listing-preview"
    data-guide="admin-listing" aria-labelledby={heading}
    onClose={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="storefront-category-header admin-listing-preview-header">
      <h2 id={heading}>{item.title}</h2>
      <Guide screen="admin-listing" />
      <button className="secondary storefront-category-close" aria-label="Advertentie sluiten" type="button"
        onClick={() => dialog.current?.close()}><X aria-hidden /></button>
    </div>
    {photoFailed ? <p className="admin-listing-photo-fallback">Foto niet beschikbaar.</p> :
      <img className="admin-listing-photo" src={endpoint('photo', { id: item.id, admin: '1' })} alt=""
        decoding="async" onError={() => setPhotoFailed(true)} />}
    <p className="admin-listing-price"><DisplayPrice item={item} /></p>
    <dl>
      <dt>Status</dt><dd>{item.is_example ? 'Voorbeeld' : listingStatusLabels[item.status]}</dd>
      {item.category && <><dt>Categorie</dt><dd>{item.category}</dd></>}
      {item.condition && item.category !== 'Diensten' && <><dt>Staat</dt><dd>{item.condition}</dd></>}
      {item.district && <><dt>District</dt><dd>{item.district}</dd></>}
      {item.payment && <><dt>Betaling</dt><dd>{item.payment}</dd></>}
      {!item.is_example && <><dt>Weergaven</dt><dd><ViewedCount count={item.view_count} /></dd></>}
    </dl>
    {item.description && <><h3>Beschrijving</h3><p className="admin-listing-description">{item.description}</p></>}
    {item.seller_note && <><h3>Notitie voor de koper</h3><p className="admin-listing-description">{item.seller_note}</p></>}
    {item.status === 'active' && <a className="secondary admin-public-listing" href={listingLink(item.id)} target="_blank" rel="noopener noreferrer">
      Bekijk openbare advertentie <ExternalLink size={17} aria-hidden />
    </a>}
  </dialog>;
}

function Pages({ page,more,go }: { page:number; more:boolean; go:(page:number)=>void }) {
  if (!page && !more) return null;
  return <div className="dashboard-pagination">
    <button className="secondary" type="button" disabled={!page} onClick={() => go(page-1)}>Vorige</button>
    <span>Pagina {page+1}</span>
    <button className="secondary" type="button" disabled={!more} onClick={() => go(page+1)}>Volgende</button>
  </div>;
}
