import { readOrderNotice, type OrderSide } from './orderNotices';
import { Drafts } from './Drafts';
import { Support } from './Support';
import { AdultConfirmation } from './AdultConfirmation';
import { adultStatement } from './marketRules';
import { fullNameError, hasFullName } from './fullName';
import { CategoryBrowser } from './CategoryBrowser';
import { MarketplaceLayout } from './MarketplaceLayout';
import './responsive-market.css';
import type { PosPublishItem } from './pos';
import { ListingPickup, PickupOrders } from './SharedStock';
import { RaffleAdmin, RaffleAdminLink, RaffleBanner, RaffleFilm, RaffleLive, RaffleProfileTickets, useRaffleSummary } from './Kerstloting';
import { rafflePath } from './raffle';
import { RaffleWelcome, shouldOfferRafflePoster } from './RaffleWelcome';
import { lazy, Suspense } from 'react';
import { CopyAction, CopySummary, EditableCopy, LayoutHandle, SiteCopyProvider, SiteCopyToggle, useCopyText } from './SiteCopyEditor';
import { ListingViewedCount, ViewedCount } from './VisitorCounts';
import { ModuleNotices } from './ModuleNotices';
import { LanguageSelector, LocaleProvider, useT } from './Locale';
import { allowsTrafficMeasurement, useSiteTraffic } from './siteTraffic';
import { AccountWelcome, rememberAccountWelcome, shouldOfferAccountWelcome } from './AccountWelcome';
import { HomeExplainer } from './HomeExplainer';
import { CurrencySelector, DisplayPrice, ExchangeRateStrip, PricingProvider, useDealsLabel } from './Pricing';
import { ListingCategoryBadge } from './ListingCategoryBadge';
import { AccountType, BusinessDirectory, BusinessFields, ListingRow, MarketplaceTabs, PublicMarketplaceProfile } from './MarketplaceProfiles';
import { blankBusiness, publicHandleFromPath, publicProfilePath, type CatalogKind, type SearchType } from './marketplace';
import { PhotoScan } from './PhotoScan';
import type { PhotoOffer } from './photo-market';
import { AdminDashboard, ProfileOverview, type AdminSection } from './AccountDashboards';
import { listingShareLink } from './listingLink';
import { clearReferral, invitationCodePattern, pendingReferral, rememberReferral, sharedReferral } from './referrals';
import { ReferralAdmin, ReferralPanel } from './ReferralCampaign';
import { MarketplaceStats } from './MarketplaceStats';
import { ReleaseNotes } from './ReleaseNotes';
import { UserReport } from './UserReport';
import { CloseAccount, Policies, Recovery } from './AccountTools';
import { EmailConfirmation, Verification } from './Verification';
import { SellerSlots } from './Slots';
import { Guide, FeniIntro } from './Guide';
import { phone,android,AndroidAlerts } from './PhoneAlerts';
import { Feni, say } from './Feni';
import { setCarouselPivot, useScreenGesture } from './useScreenGesture';
import { ScreenRefresh, useRefreshRequest } from './ScreenRefresh';
import { refreshSignal } from './refreshSignal';
import { Moderation } from './Moderation';
import { ListingReport } from './ListingReport';
import { StrictMode, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type Ref } from 'react';
import { createRoot } from 'react-dom/client';
import { Bell, Bookmark, Boxes, ChartNoAxesColumn, ClipboardList, ScanLine, ChevronDown, ChevronRight, Heart, Home, LogOut, MapPin, MessageCircle, Pause, Pencil, Play, Search, Settings, Share2, ShieldCheck, ShoppingBag, SlidersHorizontal, Tag, Tags, Trash2, UserRoundPlus, Wallet, X } from 'lucide-react';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import { categories, conditions, districts, initialDiscovery, listingHasCondition, listingStatusLabels, payments, searchPricePattern, serviceCategoryGroups, type DiscoveryFilters, type DiscoveryPage, type DiscoverySort, type Listing, type ListingStatus } from './catalog';
import { call, errorText, post, type Draft } from './client';
import { Options, Seller } from './Seller';
import { MySearchRequests, NewSearchRequest, RequestOffer, type SearchRequest } from './SearchRequests';
import { OpportunityDigestPanel, readOpportunityDigest, useOpportunityDigest } from './OpportunityDigest';
import { OpportunityWelcome } from './OpportunityWelcome';
import { Opportunities, type Opportunity } from './Opportunities';
import { Chat, ChatInbox } from './Chat';
import { SellerCard, type SellerSummary } from './SellerCard';
import { ListView, useListView } from './ListView';
import { SearchFeed, type FeedAction } from './SearchFeed';
import { DiscoveryHome, listingPhoto, rememberListing } from './Discovery';
import { ListingPhoto } from './ListingPhoto';
import { Notifications } from './Notifications';
import { ProfileQuickMenu, type ProfileNotice } from './ProfileQuickMenu';
import { profilePhotoUrl } from './ProfileAppearance';
import { ProfileSettings, type ProfileDetails } from './ProfileSettings';
import { disableCurrentPush, PushSettings } from './PushSettings';
import { NotificationEmailSettings } from './NotificationEmailSettings';
import { registerWebWorker, useOffline } from './offline';
import './style.css';
import './marketplace.css';
import './interaction.css';

type User = { id: string; name: string; email: string; emailVerified?: boolean };
type Page = 'home' | 'search' | 'opportunities' | 'referrals' | 'notifications' | 'profile' | 'sell' | 'mine' | 'drafts' | 'support' | 'orders' | 'saved' | 'requests' | 'new-request' | 'profile-edit' | 'push' | 'moderation' | 'admin-users' | 'photo-scan' | 'kerstloting' | 'kerstloting-beheer';
const tabs = [
  { page: 'home', copyId: 'nav-home', Icon: Home },
  { page: 'search', copyId: 'nav-search', Icon: Search },
  { page: 'notifications', copyId: 'nav-messages', Icon: MessageCircle },
] as const;

type Crumb = { label: string; onClick?: () => void };

function Breadcrumb({ trail }: { trail: Crumb[] }) {
  const t = useT();
  return <nav className="breadcrumb" aria-label="Kruimelpad">
    <ol>{trail.map(({ label, onClick }, index) => <li key={index}>
      {index > 0 && <ChevronRight aria-hidden />}
      {onClick ? <button type="button" onClick={onClick}>{t(label)}</button> :
        <span aria-current="page">{t(label)}</span>}
    </li>)}</ol>
  </nav>;
}

const profileLinks = [
  { page: 'saved', copyId: 'profile-favorites', Icon: Bookmark },
  { page: 'requests', copyId: 'profile-requests', Icon: Search },
  { page: 'push', copyId: 'profile-push', Icon: Bell },
] as const;

function ProfileManagement({ id, email, navigate, onLogout, openItem, counts, openAlerts, accountEntry }: {
  id: string; email: string; navigate: (page: Page) => void;
  onLogout: () => void; openItem: (id: string) => void; counts: Record<string,number>;
  openAlerts: (tab: typeof alertTabs[number]['id']) => void; accountEntry: boolean;
}) {
  const [moderator, setModerator] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    call<{ allowed: boolean }>('moderation', { signal: controller.signal }, { access: '1' })
      .then(result => { if (!controller.signal.aborted) setModerator(result.allowed); }).catch(() => {});
    return () => controller.abort();
  }, []);
  return <section className="owner-profile-management site-layout-profile-menu" aria-label="Profiel beheren" data-guide="profile-management">
    <LayoutHandle region="profile-menu" />
    <CopyAction copyId="profile-listings-title" type="button" className="owner-menu-row" onClick={() => navigate('mine')}>
      <Tag aria-hidden /><EditableCopy id="profile-listings-title" insideAction /><ChevronRight aria-hidden />
    </CopyAction>
    <button className="owner-menu-row" type="button" onClick={() => navigate('drafts')}>
      <Boxes aria-hidden />Mijn concepten<ChevronRight aria-hidden />
    </button>
    <button className="owner-menu-row" type="button" onClick={() => navigate('support')}>
      <MessageCircle aria-hidden />Hulp en klachten<ChevronRight aria-hidden />
    </button>
    <details className="owner-menu-group">
      <CopySummary copyId="profile-activity" className="owner-menu-row"><Bell aria-hidden /><EditableCopy id="profile-activity" insideAction /><ChevronDown aria-hidden /></CopySummary>
      <div className="owner-menu-panel">
        {alertTabs.map(({ id, copyId, Icon }) => <CopyAction copyId={copyId} className="owner-menu-row" key={id} type="button" onClick={() => openAlerts(id)}>
          <Icon aria-hidden /><EditableCopy id={copyId} insideAction />
          {counts[id] > 0 ? <b className="profile-count" aria-label={counts[id] + ' nieuw'}>{counts[id] > 99 ? '99+' : counts[id]}</b> : <ChevronRight aria-hidden />}
        </CopyAction>)}
      </div>
    </details>
    {profileLinks.map(({ page, copyId, Icon }) => <CopyAction copyId={copyId} key={page} type="button" className="owner-menu-row" onClick={() => navigate(page)}>
      <Icon aria-hidden /><EditableCopy id={copyId} insideAction /><ChevronRight aria-hidden />
    </CopyAction>)}
    <details className="owner-menu-group">
      <CopySummary copyId="profile-management" className="owner-menu-row"><ChartNoAxesColumn aria-hidden /><EditableCopy id="profile-management" insideAction /><ChevronDown aria-hidden /></CopySummary>
      <div className="owner-menu-panel owner-menu-dashboard">
        <ProfileOverview openListings={() => navigate('mine')} openItem={openItem} openAdmin={() => navigate('admin-users')} compact />
        {moderator && <CopyAction copyId="profile-moderation" type="button" className="owner-menu-row" onClick={() => navigate('moderation')}>
          <ShieldCheck aria-hidden /><EditableCopy id="profile-moderation" insideAction /><ChevronRight aria-hidden />
        </CopyAction>}
      </div>
    </details>
    <SiteCopyToggle />
    <details className="owner-menu-group owner-account-group" open={accountEntry || undefined}>
      <CopySummary copyId="profile-settings" className="owner-menu-row"><Settings aria-hidden /><EditableCopy id="profile-settings" insideAction /><ChevronDown aria-hidden /></CopySummary>
      <div className="owner-menu-panel owner-menu-account">
        <p className="owner-login-email"><strong><EditableCopy id="profile-login-email" /></strong><br />{email}</p>
        <Verification email={email} />
        <CopyAction copyId="profile-meet-feni" className="text-button meet-again" type="button" onClick={() => window.dispatchEvent(new Event('meet-seri'))}><EditableCopy id="profile-meet-feni" insideAction /></CopyAction>
        <Policies />
        <CloseAccount id={id} />
        <CopyAction copyId="profile-logout" className="text-button profile-logout" type="button" onClick={onLogout}><LogOut aria-hidden /> <EditableCopy id="profile-logout" insideAction /></CopyAction>
      </div>
    </details>
  </section>;
}

function ProfileMore({ initiallyOpen, children }: { initiallyOpen: boolean; children: ReactNode }) {
  const [expanded, setExpanded] = useState(initiallyOpen);
  return <div className="owner-profile-more site-layout-profile-sections"><LayoutHandle region="profile-sections" />
    <div className="owner-profile-more-heading"><h2>Mijn profiel beheren</h2><CopyAction copyId="profile-more" type="button" className="secondary owner-profile-more-toggle" aria-expanded={expanded}
      aria-controls="owner-profile-management" onClick={() => setExpanded(value => !value)}>
      <EditableCopy id="profile-more" insideAction /> <ChevronDown aria-hidden />
    </CopyAction></div>
    <div id="owner-profile-management" hidden={!expanded}>{expanded && children}</div>
  </div>;
}

function Account({ onUser, startRegister = false, rafflePromo }: {
  onUser: (user: User) => void; startRegister?: boolean; rafflePromo: boolean;
}) {
  const t = useT();
  const [recovery,setRecovery]=useState(false);
  const [register, setRegister] = useState(startRegister);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [registerStep, setRegisterStep] = useState(1);
  const [automaticReferral] = useState(() => sharedReferral(new URL(location.href)) ?? pendingReferral());
  const [invitationCode, setInvitationCode] = useState(automaticReferral?.kind === 'code' ? automaticReferral.value : '');
  const [businessAccount, setBusinessAccount] = useState(false);
  const [business, setBusiness] = useState(blankBusiness);
  const [confirmed, setConfirmed] = useState(false);
  const [account, setAccount] = useState({ name: '', username: '', email: '', password: '' });
  const heading = useRef<HTMLHeadingElement>(null);

  function toggleRegister() {
    setRegister(!register); setRegisterStep(1); setConfirmed(false);
    setAccount({ name: '', username: '', email: '', password: '' });
    setError(''); setMessage('');
    if (!register && rafflePromo) requestAnimationFrame(() => window.scrollTo(0, 0));
  }
  function changeRegisterStep(step: number) {
    setRegisterStep(step);
    if (rafflePromo) requestAnimationFrame(() => heading.current?.focus());
    else if (step === 2) window.scrollTo(0, 0);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    const form = new FormData(event.currentTarget);
    const details = { email: String(form.get('email') ?? '').trim(), password: String(form.get('password') ?? '') };
    if (register && registerStep === 1) {
      const name = String(form.get('name')).trim();
      if (!hasFullName(name)) {
        setError(t(fullNameError));
        event.currentTarget.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
        return;
      }
      setAccount({ ...details, name, username: String(form.get('username')).trim() });
      changeRegisterStep(2); return;
    }
    setBusy(true);
    try {
      if (register) {
        const code = invitationCode.trim();
        const referral = code ? { kind: 'code', value: code } : automaticReferral?.kind === 'code' ? undefined : automaticReferral;
        await call('register', post({ ...account, adult: form.get('adult') === 'on', referral, ...(businessAccount && { business: { ...business, enable_whatsapp: !!business.whatsapp_enabled, confirmed } }) }));
        clearReferral();
        window.dispatchEvent(new Event('sukufeni:account-registered'));
      }
      else await call('login', post(details));
      const { user } = await call<{ user: User | null }>('session');
      if (user) { onUser(user); if (register && !user.emailVerified) setTimeout(() => say("Welkom! Je kunt meteen plaatsen. Bevestig je e-mailadres voor 25 extra plaatsen en om je winkel te delen."), 250); }
      else if (register) {
        setRegister(false);
        setMessage('Account aangemaakt. Controleer zo nodig je e-mail en log daarna in.');
      } else setError('Je sessie is niet gestart. Probeer opnieuw.');
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  const submitCopy = !register ? 'account-submit-login' : registerStep === 1 ? 'field-next' : 'account-create';
  const switchCopy = register ? 'account-existing' : 'account-register-title';
  if (recovery) return <Recovery back={()=>{setRecovery(false);setError('');setMessage('');}}/>;
  return <section className="market-account">
    {register && rafflePromo && <RaffleFilm ready autoPlay />}
    {register && registerStep === 2 && businessAccount && <p className="market-crumb">{t("Ondernemer / professional")}</p>}
    <h1 ref={heading} tabIndex={-1} className="market-account-heading" data-guide={register ? 'register' : 'login'}><EditableCopy id={!register ? 'account-login-title' : registerStep === 1 ? 'account-register-title' :
      businessAccount ? 'account-business-title' : 'account-create'} /></h1>
    <form className="site-layout-account-fields" onSubmit={submit} key={register ? registerStep : 'login'}>
      <LayoutHandle region="account-fields" />
      {register && registerStep === 1 && <>
        <label><EditableCopy id="account-first-name" inLabel /><input name="name" autoComplete="name" required minLength={2} maxLength={60} defaultValue={account.name} />
          <small className="field-hint"><EditableCopy id="account-first-name-caption" inLabel /></small>
        </label>
        <label><EditableCopy id="account-username" inLabel /><input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
          required minLength={3} maxLength={24} pattern={'[A-Za-z][A-Za-z0-9_\\-]{1,22}[A-Za-z0-9]'} defaultValue={account.username} />
          <small className="field-hint"><EditableCopy id="account-username-caption" inLabel /></small>
        </label>
      </>}
      {(!register || registerStep === 1) && <>
        <label><EditableCopy id="account-email" inLabel /><input name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={account.email} /></label>
        <label><EditableCopy id="account-password" inLabel /><input name="password" type="password" required minLength={8} maxLength={128}
          autoComplete={register ? 'new-password' : 'current-password'} defaultValue={account.password} /></label>
      </>}
      {register && registerStep === 1 && <AccountType business={businessAccount} onChange={setBusinessAccount} />}
      {register && registerStep === 2 && <>
        {businessAccount && <BusinessFields value={business} onChange={setBusiness} confirmed={confirmed} onConfirm={setConfirmed} />}
        <label>{t('Uitnodigingscode (optioneel)')}
          <input name="invitation-code" autoCapitalize="characters" spellCheck={false} autoComplete="off"
            maxLength={12} pattern={invitationCodePattern} value={invitationCode}
            onChange={event => setInvitationCode(event.target.value.toUpperCase())} />
          <small className="field-hint">{t('Met een geldige code krijg je 10 extra advertentieplaatsen zodra je je e-mailadres bevestigt.')}</small>
        </label>
        <label className="checkbox market-confirm"><input name="adult" required type="checkbox" />{adultStatement}</label>
        <label className="checkbox market-confirm"><input required type="checkbox" />Ik ga akkoord met de gebruiksvoorwaarden en heb de privacyinformatie gelezen.</label>
      </>}
      {message && <p role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <CopyAction copyId={submitCopy} className="primary" disabled={busy}>{busy ? t('Even wachten…') : <EditableCopy id={submitCopy} insideAction />}</CopyAction>
      {register && registerStep === 2 ? <CopyAction copyId="account-back" className="text-button centered" type="button" disabled={busy}
        onClick={() => { changeRegisterStep(1); setError(''); }}><EditableCopy id="account-back" insideAction /></CopyAction> :
        <CopyAction copyId={switchCopy} className="text-button centered" type="button" disabled={busy} onClick={toggleRegister}>
          <EditableCopy id={switchCopy} insideAction />
        </CopyAction>}
    </form>
    {!register && <CopyAction copyId="account-forgot" className="text-button centered recovery-link" disabled={busy} onClick={()=>setRecovery(true)}><EditableCopy id="account-forgot" insideAction /></CopyAction>}
    <Policies/>
  </section>;
}

function ListingActions({ listing, onEdit, onChange }: {
  listing: Listing; onEdit: () => void; onChange: (status: ListingStatus) => void;
}) {
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const modal = dialog.current;
    if (!confirm || !modal) return;
    modal.showModal();
    return () => modal.close();
  }, [confirm]);

  function cancelDelete() {
    if (busy) return;
    setError('');
    setConfirm(false);
  }

  async function change(status: ListingStatus) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await call('status', post({ id: listing.id, status }));
      setConfirm(false);
      onChange(status);
    } catch (error) {
      say('De status is niet aangepast. Probeer het opnieuw.', 'oops');
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <div className="listing-actions">
    <p>Status · {listingStatusLabels[listing.status]}</p>
    <div className="listing-manage-row">
      {listing.deal_state ? <strong>{listing.deal_state==='confirmed'?'✓ Deal bevestigd':'Wacht op de koper'}</strong> :
        <button className="primary" disabled={busy} onClick={onEdit}><Pencil aria-hidden /> Advertentie bewerken</button>}
      <button type="button" className="listing-trash" aria-label="Advertentie verwijderen" title="Advertentie verwijderen"
        disabled={busy} onClick={() => { setError(''); setConfirm(true); }}><Trash2 aria-hidden /></button>
    </div>
    {!listing.deal_state && <button className="secondary" disabled={busy} onClick={() => void change(listing.status === 'active' ? 'paused' : 'active')}>
      {listing.status === 'active' ? <><Pause aria-hidden /> Pauzeren</> : <><Play aria-hidden /> Opnieuw activeren</>}
    </button>}
    {!listing.demo && listing.status !== 'sold' && <button className="secondary" disabled={busy} onClick={() => void change('sold')}><Tag aria-hidden /> Markeer als verkocht</button>}
    {listing.deal_state==='pending' && <small>Open het gesprek om de aanvraag in te trekken. Verwijderen stopt de bevestiging.</small>}
    {!listing.demo && !listing.deal_state && <small>Voor een bevestigde verkoop kies je Verkoop afronden in het gesprek met de koper.</small>}
    {!confirm && busy && <p role="status">Even wachten…</p>}
    {!confirm && error && <p className="error" role="alert">{error}</p>}
    {confirm && <dialog className="listing-delete-dialog" ref={dialog}
      aria-labelledby="listing-delete-title" aria-describedby="listing-delete-description"
      onCancel={event => { event.preventDefault(); cancelDelete(); }}>
      <div className="guide-delete"><Guide screen="delete"/></div><span className="delete-dialog-icon"><Trash2 aria-hidden /></span>
      <h2 id="listing-delete-title">Advertentie verwijderen?</h2>
      <p id="listing-delete-description"><strong>{listing.title}</strong> verdwijnt uit Mijn advertenties en uit de zoekresultaten.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="delete-dialog-actions">
        <button type="button" className="secondary" autoFocus disabled={busy} onClick={cancelDelete}>{t("Annuleren")}</button>
        <button type="button" className="delete-confirm" disabled={busy}
          onClick={() => void change('removed')}>{busy ? 'Verwijderen…' : 'Verwijderen'}</button>
      </div>
    </dialog>}
  </div>;
}

type SavedKind = 'listing' | 'seller';
type SavedState = Record<SavedKind, boolean> & { own: boolean };
type SavedCollection = {
  listings: { id: string; title: string | null; seller_name?: string | null }[];
  sellers: (SellerSummary & { id: string })[];
};

function ShareListing({ id, title }: { id: string; title: string }) {
  const [showLink, setShowLink] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = listingShareLink(id);
  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setShowLink(true);
    }
  }
  return <div className="listing-share">
    <button className="text-button" type="button" onClick={() => void share()}><Share2 size={18} aria-hidden /> Deel advertentie</button>
    {copied && <span role="status">Link gekopieerd</span>}
    {showLink && <input aria-label="Deellink" value={url} readOnly autoFocus onFocus={event => event.target.select()} />}
  </div>;
}

function ListingMedia({ listing, userId, onSignIn, carousel, headingRef, mine, children }: {
  listing: Listing;
  userId?: string;
  onSignIn?: () => void;
  carousel?: Parameters<typeof ListingPhoto>[0]['carousel'];
  headingRef: Ref<HTMLHeadingElement>;
  mine: boolean;
  children: (canContact: boolean) => ReactNode;
}) {
  const t = useT();
  const { id, title, status } = listing;
  const [state, setState] = useState<SavedState>();
  const [seller, setSeller] = useState<SellerSummary>();
  const [sellerRefresh, setSellerRefresh] = useState(0);
  const [views, setViews] = useState(listing.view_count);
  const publicListing = !mine && status === 'active' && !listing.test && !listing.demo;
  useSiteTraffic(!android && publicListing ? 'listing:' + id : null);

  useEffect(() => {
    if (mine || status !== 'active' || listing.test || listing.demo || !allowsTrafficMeasurement()) return;
    const controller = new AbortController();
    try {
      const storageKey = 'baiseri-viewer';
      const browser = localStorage.getItem(storageKey) ?? crypto.randomUUID();
      localStorage.setItem(storageKey, browser);
      call<{ view_count?: number }>('listing-view', { ...post({ id, browser }), signal: controller.signal })
        .then(result => { if (!controller.signal.aborted && result.view_count !== undefined) setViews(result.view_count); })
        .catch(() => {});
    } catch { /* Viewing a listing works with browser storage disabled. */ }
    return () => controller.abort();
  }, [id, status, listing.test, listing.demo, mine]);

  useEffect(() => {
    if (status !== 'active' || listing.test) return;
    const controller = new AbortController();
    call<SellerSummary>('seller-card', { signal: controller.signal }, { id })
      .then(result => { if (!controller.signal.aborted) setSeller(result); })
      .catch(() => {});
    return () => controller.abort();
  }, [id, status, sellerRefresh]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId || status !== 'active' || listing.test) return;
    const controller = new AbortController();
    call<SavedState>('saved-state', { signal: controller.signal }, { id })
      .then(setState)
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [id, userId, status, attempt]);

  async function toggle(kind: SavedKind) {
    if (!state) return;
    setError('');
    setBusy(true);
    try {
      const result = await call<{ saved: boolean }>('saved', post({ id, kind, saved: !state[kind] }));
      setState({ ...state, [kind]: result.saved });
      if (kind === 'seller') setSellerRefresh(value => value + 1);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const canContact = !mine && status === 'active' && !listing.test && !listing.demo &&
    (userId ? state?.own === false : !!onSignIn);

  const favorite = (!listing.test && status === 'active' && !state?.own && (userId ? !!state : !!onSignIn)) ? <button
    className="listing-favorite"
    type="button"
    aria-label={userId ? 'Favoriet' : 'Log in om als favoriet te bewaren'}
    title={state?.listing ? 'Verwijder uit favorieten' : 'Bewaar als favoriet'}
    aria-pressed={userId ? !!state?.listing : undefined}
    disabled={!!userId && (busy || !state)}
    onClick={() => userId ? void toggle('listing') : onSignIn?.()}>
    <Heart fill={state?.listing ? 'currentColor' : 'none'} aria-hidden />
  </button> : null;

  return <div className="listing-review-layout">
    <div className="listing-review-media"><ListingPhoto src={listingPhoto(listing)} title={title} carousel={carousel} favorite={favorite} illustration={listing.category === 'Diensten' && listing.has_photo === false} /></div>
    <div className="listing-review-info">
    <div className="listing-summary">
      {(listing.demo || listing.test) && <p className="fixture-label">{listing.demo ? 'Voorbeeldadvertentie · Niet te koop' : 'Testadvertentie · Alleen voor jouw account'}</p>}
      <p className="listing-category-context">{[listing.category, listing.subcategory].filter(Boolean).map(t).join(' · ')}</p>
      <h1 tabIndex={-1} ref={headingRef}>{title}</h1>
      <div className="listing-meta">
        {listing.seller_name && <span>Aangeboden door <a href={publicProfilePath(listing.seller_name)} data-public-profile>{listing.seller_name}</a></span>}
      </div>
      <div className="listing-price-row">
        <p className="listing-price"><DisplayPrice item={listing} details /></p>
        {listing.negotiable && !listing.demo && <span className="price-negotiable">Bespreekbaar</span>}
        {!listing.demo && !listing.test && views !== undefined && <ViewedCount count={views} />}
      </div>
    </div>
    {children(canContact)}
    {status === 'active' && !listing.test && !listing.demo && <ShareListing id={id} title={title} />}
    {canContact &&
      <ListingReport listingId={id} userId={userId} onSignIn={onSignIn} />}
    {canContact && userId && <UserReport key={id} listing={id}/>}
    {status === 'active' && !listing.test && <SellerCard seller={seller ?? { seller_name: listing.seller_name ?? null }}
      actions={state && !state.own && <button type="button" className="secondary" disabled={busy} aria-pressed={state.seller}
        onClick={() => void toggle('seller')}>{state.seller ? 'Verkoper opgeslagen' : 'Verkoper opslaan'}</button>} />}

    {error && <p className="error" role="alert">{error}</p>}
    {!state && error && <button className="secondary" onClick={() => { setError(''); setAttempt(attempt + 1); }}>{t("Probeer opnieuw")}</button>}
    </div>
  </div>;
}

function SavedListings({ userId, trail, onSimilar }: { userId: string; trail: Crumb[]; onSimilar: (filters: DiscoveryFilters) => void }) {
  const t = useT();
  const [kind, setKind] = useState<SavedKind>('listing');
  const view = useListView('favorites');
  const [collection, setCollection] = useState<SavedCollection>();
  const [selected, setSelected] = useState<{ id: string; kind: SavedKind }>();
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (selected) return;
    const controller = new AbortController();
    call<SavedCollection>('saved', { signal: controller.signal })
      .then(setCollection)
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [selected, attempt]);

  async function remove(id: string) {
    setRemoving(true);
    setError('');
    try {
      await call('saved', post({ id, kind, saved: false }));
      const group = kind === 'listing' ? 'listings' : 'sellers';
      setCollection(current => current && { ...current, [group]: current[group].filter(entry => entry.id !== id) });
    } catch (error) {
      setError(errorText(error));
    } finally {
      setRemoving(false);
    }
  }

  if (selected) return <Listings userId={userId} onSimilar={onSimilar} savedSelection={selected} trail={[
    ...trail.slice(0, -1),
    { label: 'Favorieten', onClick: () => {
      setCollection(undefined);
      setSelected(undefined);
      window.scrollTo(0, 0);
    } },
    { label: selected.kind === 'seller' ? 'Verkoper' : 'Advertentie' },
  ]} />;
  const entries = collection?.[kind === 'listing' ? 'listings' : 'sellers'];
  function openSaved(id: string) { setError(''); setSelected({ id, kind }); window.scrollTo(0, 0); }
  return <section>
    <Breadcrumb trail={trail} />
    <h1><EditableCopy id="profile-favorites" /></h1>
    <div className="segments" aria-label="Opgeslagen bekijken">
      <button disabled={removing} aria-pressed={kind === 'listing'} onClick={() => setKind('listing')}>Advertenties</button>
      <button disabled={removing} aria-pressed={kind === 'seller'} onClick={() => setKind('seller')}>Verkopers</button>
    </div>
    <ListView view={view} />
    {error && <p className="error" role="alert">{error}</p>}
    {!collection && error && <button className="secondary" onClick={() => { setError(''); setAttempt(attempt + 1); }}>{t("Probeer opnieuw")}</button>}
    {!collection && !error && <p role="status">Opgeslagen items laden…</p>}
    {entries?.length === 0 && <p>Je hebt nog geen {kind === 'listing' ? 'advertenties' : 'verkopers'} opgeslagen.</p>}
    {kind === 'seller' && !!collection?.sellers.length && <ul className="listing-list list-view-collection saved-results" data-list-view={view.mode}>{collection.sellers.map(seller => <li key={seller.id}>
      <SellerCard seller={seller} actions={<>
        <button className="secondary" disabled={removing} onClick={() => openSaved(seller.id)}>Bekijk advertenties</button>
        <button className="text-button" disabled={removing} onClick={() => void remove(seller.id)}>Verwijderen</button>
      </>} />
    </li>)}</ul>}
    {kind === 'listing' && !!collection?.listings.length && <ul className="listing-list list-view-collection saved-results" data-list-view={view.mode}>{collection.listings.map(({ id, title, seller_name }) => <li key={id} className="saved-entry">
      {title ? <button className="secondary" disabled={removing} onClick={() => openSaved(id)}>
        {title}<small className="saved-seller-name">{seller_name || 'Verkoper'}</small>
      </button> : <p>Advertentie niet beschikbaar</p>}
      <button className="text-button centered" disabled={removing} onClick={() => void remove(id)}>Uit opgeslagen halen</button>
    </li>)}</ul>}
  </section>;
}

function Listings({ mine = false, mineEdit = false, onDrafts, userId, onSignIn, savedSelection, onRequestSaved, openRequests, trail, filters = initialDiscovery, preview, previewCollection, mineSelection, openPhotoScan, onSimilar }: {
  mine?: boolean; mineEdit?: boolean; onDrafts?: () => void; userId?: string; onSignIn?: () => void; savedSelection?: { id: string; kind: SavedKind }; onRequestSaved?: (request: SearchRequest) => void; openRequests?: () => void; trail: Crumb[];
  onSimilar?: (filters: DiscoveryFilters) => void;
  filters?: DiscoveryFilters; preview?: Listing; previewCollection?: Listing[]; mineSelection?: string; openPhotoScan?: (filters: DiscoveryFilters) => void;
}) {
  const t = useT();
  const browse = !mine && !savedSelection && !preview;
  const [query, setQuery] = useState(filters.q);
  const [params, setParams] = useState(filters);
  const [priceDraft, setPriceDraft] = useState({ min: filters.minPrice ?? '', max: filters.maxPrice ?? '' });
  const [filterError, setFilterError] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(() => !!filters.category || filters.sort !== 'recent');
  const [items, setItems] = useState<Listing[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Listing | null>(preview ?? null);
  const [editing, setEditing] = useState(false);
  const [chatListing, setChatListing] = useState<{ id: string; startOffer: boolean }>();
  const view = useListView(mine ? 'my-listings' : savedSelection ? 'saved-seller' : 'search');
  const businessView = useListView('businesses');
  const layout = view.mode;
  const dealsLabel = useDealsLabel();
  const districtLabel = useCopyText('search-district');
  const searchPlaceholder = useCopyText("search-placeholder");
  const [searchType, setSearchType] = useState<SearchType>(() => filters.category === 'Diensten' ? 'services' : filters.category ? 'products' : 'all');
  const [suggestions, setSuggestions] = useState<Listing[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadCursor, setLoadCursor] = useState<string | null>(null);
  const [pageError, setPageError] = useState('');
  const listRefresh = useRefreshRequest();
  const listHeading = useRef<HTMLHeadingElement>(null);
  const carouselSlide = useRef<HTMLDivElement>(null);
  const carouselExit = useRef<Animation | undefined>(undefined);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const selectedCard = useRef<HTMLButtonElement>(null);
  const returnCard = useRef<string | null>(null);
  const returnScroll = useRef<number | null>(null);
  const loadMore = useRef<HTMLDivElement>(null);
  const [direction, setDirection] = useState<-1 | 1>();
  const [detailRefresh, setDetailRefresh] = useState(0);
  const detailRequest = useRef<AbortController | null>(null);

  useEffect(() => () => detailRequest.current?.abort(), []);

  useLayoutEffect(() => () => {
    carouselExit.current?.cancel();
    carouselExit.current = undefined;
  }, [open?.id, editing]);

  useLayoutEffect(() => {
    if (open && !editing) {
      if (carouselSlide.current) setCarouselPivot(carouselSlide.current);
      detailHeading.current?.focus({ preventScroll: true });
    }
    else if (!open && returnScroll.current !== null) {
      (selectedCard.current ?? listHeading.current)?.focus({ preventScroll: true });
      window.scrollTo(0, returnScroll.current);
      returnScroll.current = null;
    }
  }, [open, editing]);

  function openListing(item: Listing, action?: FeedAction, moveDirection?: -1 | 1) {
    detailRequest.current?.abort();
    detailRequest.current = null;
    setDirection(moveDirection);
    if (item.demo || item.test) action = undefined;
    setSuggestOpen(false);
    setChatListing(action ? { id: item.id, startOffer: action === 'offer' } : undefined);
    if (action && !userId) onSignIn?.();
    if (!open) {
      returnCard.current = item.id;
      returnScroll.current = window.scrollY;
    }
    if (!mine) rememberListing(item, userId);
    setOpen(item);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    if (preview || (browse && searchType === 'businesses')) return;
    const controller = new AbortController();
    const pulling = listRefresh.request?.pending() ? listRefresh.request : undefined;
    const signal = pulling ? refreshSignal(controller.signal, pulling.signal) : controller.signal;
    const options: RequestInit = { signal, cache: pulling ? 'no-store' : undefined };
    const source = savedSelection?.kind === 'listing'
      ? call<Listing>('listing', options, { id: savedSelection.id }).then(item => ({ items: [item], next: null }))
      : savedSelection
        ? call<Listing[]>('saved-seller', options, { id: savedSelection.id })
          .then(items => ({ items, next: null }))
        : call<DiscoveryPage>(mine ? 'mine-page' : 'discovery', options, { ...params, ...(browse && { kind: searchType === 'all' ? '' : searchType }) });
    if (!pulling) {
      setItems(null);
      setCursor(null);
    }
    setLoadCursor(null);
    const selectedMine = mineSelection ? call<Listing>('mine-listing', options, { id: mineSelection }).catch(error => {
      if (!controller.signal.aborted) setError(errorText(error));
      return null;
    }) : Promise.resolve(null);
    Promise.all([source, selectedMine]).then(([result, own]) => {
      if (controller.signal.aborted) return;
      setItems(result.items);
      setCursor(result.next);
      if (savedSelection?.kind === 'listing') setOpen(result.items[0]);
      if (mineSelection) { setOpen(own); setEditing(!!own && mineEdit); }
      pulling?.finish(navigator.onLine);
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (!pulling || (!pulling.signal.aborted && !items)) setError(errorText(error));
      pulling?.finish(false);
    });
    return () => controller.abort();
  }, [mine, params, savedSelection, preview, userId, listRefresh.request, mineSelection, mineEdit, browse, searchType]);

  useEffect(() => {
    if (!loadCursor || (browse && searchType === 'businesses')) return;
    const controller = new AbortController();
    call<DiscoveryPage>(mine ? 'mine-page' : 'discovery', { signal: controller.signal }, {
      ...params, ...(browse && { kind: searchType === 'all' ? '' : searchType }), after: loadCursor,
    }).then(result => {
      if (controller.signal.aborted) return;
      setItems(current => {
        const known = new Set(current?.map(item => item.id));
        return [...current ?? [], ...result.items.filter(item => !known.has(item.id))];
      });
      setCursor(result.next);
      setLoadCursor(null);
    }).catch(error => {
      if (controller.signal.aborted) return;
      setPageError(errorText(error));
      setLoadCursor(null);
    });
    return () => controller.abort();
  }, [loadCursor, params, mine, browse, searchType]);

  useEffect(() => {
    if (!loadMore.current || !cursor || loadCursor || open || pageError || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setLoadCursor(cursor);
    }, { rootMargin: '120px' });
    observer.observe(loadMore.current);
    return () => observer.disconnect();
  }, [cursor, loadCursor, open, pageError]);

  useEffect(() => {
    const term = query.trim().replace(/\s+/g, ' ');
    setSuggestions([]);
    if (!browse || searchType === 'businesses' || !suggestOpen || term.length < 2 || term === params.q) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      call<DiscoveryPage>('discovery', { signal: controller.signal }, { ...params, kind: searchType === 'all' ? '' : searchType, q: term, limit: '5' })
        .then(result => { if (!controller.signal.aborted) setSuggestions(result.items); }).catch(() => {});
    }, 230);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [browse, params, query, suggestOpen, searchType]);

  function search(next: DiscoveryFilters = { ...params, q: query.trim().replace(/\s+/g, ' ') }) {
    setError('');
    setPageError('');
    setLoadCursor(null);
    setCursor(null);
    setItems(null);
    setSuggestOpen(false);
    setParams({ ...next, q: next.q.trim().replace(/\s+/g, ' ') });
  }

  function applySearch() {
    const min = priceDraft.min.trim();
    const max = priceDraft.max.trim();
    if ((min && !searchPricePattern.test(min)) || (max && !searchPricePattern.test(max))) {
      setFilterError('Vul een geldig bedrag in SRD in, met maximaal twee decimalen.');
      return;
    }
    if (min && max && Number(min.replace(',', '.')) > Number(max.replace(',', '.'))) {
      setFilterError('De minimumprijs moet lager zijn dan of gelijk zijn aan de maximumprijs.');
      return;
    }
    setFilterError('');
    search({ ...params, q: query, minPrice: min.replace(',', '.'), maxPrice: max.replace(',', '.') });
  }

  function clearFilters() {
    setFilterError('');
    setPriceDraft({ min: '', max: '' });
    search({ ...initialDiscovery, q: query, category: searchType === 'services' ? 'Diensten' : '' });
  }

  function switchSearchType(type: SearchType) {
    if (searchType === type) return;
    setSearchType(type);
    setFilterError('');
    const price = type === 'businesses' ? {} : { minPrice: params.minPrice ?? '', maxPrice: params.maxPrice ?? '' };
    if (type === 'businesses') setPriceDraft({ min: '', max: '' });
    search({ ...initialDiscovery, ...price, q: query, district: params.district, category: type === 'services' ? 'Diensten' : '' });
  }

  function broadenSearch() {
    setQuery(params.q);
    search({ ...params, district: '' });
  }
  function changed(status: ListingStatus) {
    if (!open) return;
    if (status === 'removed') {
      setItems(current => current?.filter(item => item.id !== open.id) ?? null);
      setOpen(null);
      say('Advertentie verwijderd.');
    } else {
      const updated = { ...open, status };
      setItems(current => current?.map(item => item.id === open.id ? updated : item) ?? null);
      setOpen(updated);
      if (status === 'sold' && open.status !== 'sold') say('Gemarkeerd als verkocht. Rond de deal af in het gesprek met de koper.');
      else say('Status bijgewerkt.');
    }
  }

  const collection = previewCollection ?? items;
  const carouselIndex = !mine && savedSelection?.kind !== 'listing' && open && collection
    ? collection.findIndex(item => item.id === open.id) : -1;
  const previousPhoto = carouselIndex > 0 && collection ? listingPhoto(collection[carouselIndex - 1]) : undefined;
  const following = carouselIndex >= 0 ? collection?.[carouselIndex + 1] : undefined;
  const nextPhoto = following ? listingPhoto(following) : undefined;
  useEffect(() => {
    for (const src of [previousPhoto, nextPhoto]) {
      if (src) {
        const image = new Image();
        image.src = src;
        void image.decode().catch(() => {});
      }
    }
  }, [previousPhoto, nextPhoto]);

  const carousel = collection && collection.length > 1 && carouselIndex >= 0 ? {
    index: carouselIndex,
    total: collection.length,
    move(nextDirection: -1 | 1) {
      const next = collection[carouselIndex + nextDirection];
      if (!next || carouselExit.current) return;
      const slide = carouselSlide.current;
      if (!slide || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        openListing(next);
        return;
      }
      if (slide.hasAttribute('data-direction')) return;
      const transform = getComputedStyle(slide).transform;
      setCarouselPivot(slide);
      slide.dataset.exiting = '';
      const exit = slide.animate([
        { transform, opacity: 1 },
        { transform: `perspective(var(--listing-perspective)) rotateY(${-nextDirection * 42}deg)`, opacity: 0 },
      ], { duration: 160, easing: 'cubic-bezier(.25, .55, .5, 1)', fill: 'forwards' });
      carouselExit.current = exit;
      void exit.finished.then(() => {
        // Keep the finished frame in place until React replaces the slide.
        if (slide === carouselSlide.current) openListing(next, undefined, nextDirection);
      }).catch(() => {});
    },
  } : undefined;

  async function refreshDetail(item: Listing, gestureSignal: AbortSignal) {
    if (detailRequest.current || item.status !== 'active') return false;
    const controller = new AbortController();
    detailRequest.current = controller;
    try {
      const signal = refreshSignal(controller.signal, gestureSignal);
      const updated = await call<Listing>('listing', { signal, cache: 'no-store' }, { id: item.id });
      if (signal.aborted || !navigator.onLine) return false;
      setOpen(current => current?.id === item.id ? updated : current);
      setItems(current => current?.map(row => row.id === item.id ? updated : row) ?? null);
      setDetailRefresh(value => value + 1);
      return true;
    } finally {
      if (detailRequest.current === controller) {
        detailRequest.current = null;
      }
    }
  }

  const listGesture = useScreenGesture({ refresh: preview ? undefined : signal => {
    setError('');
    setPageError('');
    setSuggestOpen(false);
    return listRefresh.refresh(signal);
  } });
  const detailGesture = useScreenGesture({
    swipe: carousel?.move,
    refresh: open && open.status === 'active' ? signal => refreshDetail(open, signal) : undefined,
  });

  const detailTrail = preview || savedSelection?.kind === 'listing' ? trail : [
    ...trail.slice(0, -1),
    { label: trail[trail.length - 1].label, onClick: () => { detailRequest.current?.abort(); detailRequest.current = null; setOpen(null); } },
    { label: 'Advertentie' },
  ];

  if (open && editing) return <>
    <Breadcrumb trail={[
      ...detailTrail.slice(0, -1),
      { label: 'Advertentie', onClick: () => { setEditing(false); window.scrollTo(0, 0); } },
      { label: 'Bewerken' },
    ]} />
    <Seller listing={open} userId={userId} signIn={() => {}} onBack={() => setEditing(false)} onPublished={() => {
      setEditing(false);
      setOpen(null);
      say('Wijzigingen opgeslagen.');
      search();
    }} />
  </>;
  if (open) return <section data-guide={mine ? 'manage' : open.demo || open.test ? 'example' : 'listing'} className="screen-enter listing-detail" data-screen-refresh
    {...detailGesture.gesture}>
    <ScreenRefresh indicator={detailGesture.indicator} />
    <div ref={carouselSlide} key={open.id} className="listing-slide" data-direction={direction}
      onAnimationEnd={event => {
        if (event.target === event.currentTarget && event.animationName === 'listing-swipe') setDirection(undefined);
      }}>
    <Breadcrumb trail={detailTrail} />
    <ListingMedia key={open.id + (userId ?? 'guest') + detailRefresh} listing={open} userId={userId} onSignIn={onSignIn} carousel={carousel}
      headingRef={detailHeading} mine={mine}>
    {canContact => <>
    {canContact && <div className="listing-contact site-layout-listing-actions"><LayoutHandle region="listing-actions" />
      {[false, true].map(startOffer => {
        const Icon = startOffer ? Tag : MessageCircle;
        const copyId = startOffer ? 'listing-offer' : 'listing-contact';
        return <CopyAction copyId={copyId} key={String(startOffer)} className={startOffer ? 'secondary' : 'primary'} onClick={() => {
          if (!userId && !onSignIn) return;
          setChatListing({ id: open.id, startOffer });
          if (!userId) onSignIn?.();
        }}><Icon aria-hidden /> <EditableCopy id={copyId} insideAction /></CopyAction>;
      })}
    </div>}
    {onSimilar && !mine && !open.demo && !open.test && open.status === 'active' && <button
      type="button" className="secondary listing-similar" onClick={() => {
        const category = Object.hasOwn(categories, open.category) ? open.category : '';
        const subcategory = categories[category]?.includes(open.subcategory) ? open.subcategory : '';
        onSimilar({ ...initialDiscovery, category, subcategory, exclude: open.id });
      }}>
      <Search size={19} aria-hidden /><span><strong>{t(open.category === 'Diensten' ? 'Vergelijkbare diensten' : 'Vergelijkbare producten')}</strong>
        <small>{t(open.subcategory || open.category)}</small></span><ChevronRight size={18} aria-hidden />
    </button>}
    {!mine && !open.demo && open.category !== 'Diensten' && <ListingPickup key={open.id+(userId ?? '')}
      listingId={open.id} userId={userId} signIn={onSignIn} />}
    {canContact && chatListing?.id === open.id && userId &&
      <Chat key={open.id + userId} listingId={open.id} startOffer={chatListing.startOffer}
        sellerName={open.seller_name ?? undefined} onClose={() => setChatListing(undefined)} />}
    <section className="listing-facts">
      <h2><EditableCopy id={open.category === 'Diensten' ? 'listing-service-details' : 'listing-product-details'} /></h2>
      <dl>{[
        { label: 'Conditie', value: t(open.condition), Icon: ShieldCheck },
        { label: 'District', value: open.district, Icon: MapPin },
        { label: 'Categorie', value: [open.category, open.subcategory].filter(Boolean).map(t).join(' · '), Icon: Tags },
        { label: 'Betaalmethode', value: t(open.payment), Icon: Wallet },
      ].filter(detail => detail.value && (listingHasCondition(open.category) || detail.label !== 'Conditie')).map(({ label, value, Icon }) => <div key={label}>
        <dt><Icon aria-hidden /> <span>{t(label)}</span></dt>
        <dd>{value}</dd>
      </div>)}</dl>
    </section>
    {open.description && <details className="listing-copy listing-extra-details">
      <CopySummary copyId="listing-extra-details">
        <EditableCopy id="listing-extra-details" insideAction /><ChevronDown aria-hidden />
      </CopySummary>
      <p className="listing-description">{open.description}</p>
    </details>}
    {open.seller_note && <section className="listing-copy seller-note"><h2><EditableCopy id="listing-note-title" /></h2>
      <p className="listing-description">{open.seller_note}</p></section>}
    </>}
    </ListingMedia>
    </div>
    {mine && <ListingActions listing={open} onEdit={() => {
      setEditing(true);
      window.scrollTo(0, 0);
    }} onChange={changed} />}
  </section>;
  const activeFilterCount = [
    params.district, params.serviceGroup, searchType === 'products' && params.category, params.subcategory,
    params.condition, params.payment, params.minPrice || params.maxPrice,
  ].filter(Boolean).length;
  const subcategories = serviceCategoryGroups.find(group => group.label === params.serviceGroup)?.choices ??
    categories[searchType === 'services' ? 'Diensten' : params.category] ?? [];
  return <section data-guide={browse ? 'search' : savedSelection?.kind === 'seller' ? 'seller' : undefined}
    className={browse ? 'market-search' : undefined} data-screen-refresh {...listGesture.gesture}>
    <ScreenRefresh indicator={listGesture.indicator} />
    {!browse && <Breadcrumb trail={trail} />}
    <div className={browse ? 'market-search-heading' : undefined}>
      <h1 tabIndex={-1} ref={listHeading}>{mine ? <EditableCopy id="profile-listings-title" /> : savedSelection?.kind === 'listing' ? t('Advertentie') :
        savedSelection ? t('Advertenties van deze verkoper') : <EditableCopy id={searchType === 'businesses' ? 'business-directory-title' : 'search-title'} />}</h1>
      {browse && openRequests && <CopyAction copyId="profile-requests" className="secondary market-search-requests" type="button" onClick={openRequests}>
        <ClipboardList aria-hidden /><EditableCopy id="profile-requests" insideAction />
      </CopyAction>}
    </div>
    {!browse && (mine || savedSelection?.kind === 'seller') && <ListView view={view} />}
    {mine && onDrafts && <button className="secondary" type="button" onClick={onDrafts}>Mijn concepten</button>}
    {mine && userId && <SellerSlots key={userId} />}
    {browse && <form className="market-search-form" onSubmit={event => { event.preventDefault(); applySearch(); }}>
      <div className="discovery-searchbox" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setSuggestOpen(false);
      }}>
        <div className="market-query">
          <button type="submit" aria-label={t("Zoeken")}><Search aria-hidden /></button>
          <input type="search" aria-label={searchPlaceholder} value={query} maxLength={100} placeholder={searchPlaceholder}
            onFocus={() => setSuggestOpen(true)} onKeyDown={event => { if (event.key === 'Escape') setSuggestOpen(false); }}
            onChange={event => { setQuery(event.target.value); setSuggestOpen(true); if (!event.target.value && params.q) search({ ...params, q: '' }); }} />
        </div>
        {suggestOpen && suggestions.length > 0 && <ul className="discovery-suggestions" aria-label="Zoeksuggesties">
          {suggestions.map(item => <li key={item.id}>
            <button type="button" onClick={() => openListing(item)}><Search aria-hidden />{item.title}</button>
          </li>)}
        </ul>}
      </div>
      <MarketplaceTabs value={searchType} onChange={switchSearchType} directory />
      <ListView view={searchType === 'businesses' ? businessView : view} expanded={searchType !== 'businesses'}
        label={<EditableCopy id="search-view" />} />
      <div className="market-search-tools">
        {searchType !== 'businesses' && <CategoryBrowser label="Categorieën" choose={next => {
          const type = next.category === 'Diensten' ? 'services' : 'products';
          setSearchType(type);
          search({ ...params, q: query, category: next.category, subcategory: next.subcategory ?? '',
            serviceGroup: next.serviceGroup ?? '', condition: listingHasCondition(next.category) ? params.condition ?? '' : '' });
        }} />}
        <label><MapPin aria-hidden /><select aria-label={districtLabel} value={params.district}
          onChange={event => search({ ...params, q: query.trim(), district: event.target.value })}>
          <Options choices={districts} empty="Alle districten" />
        </select></label>
        {openPhotoScan && (searchType === 'products' || searchType === 'all') && <button type="button" className="market-scan"
          onClick={() => openPhotoScan({ ...params, q: query.trim() })}><ScanLine aria-hidden />{t('Foto scannen')}</button>}
      </div>
      {!!(params.subcategory || params.serviceGroup || (searchType === 'products' && params.category)) && searchType !== 'businesses' &&
        <button type="button" className="secondary search-category-chip" onClick={() => search({ ...params, subcategory: '', serviceGroup: '',
          category: searchType === 'services' ? 'Diensten' : '', exclude: '' })}>
          {t(params.subcategory || params.serviceGroup || params.category)} <X size={15} aria-label="Categoriefilter wissen" />
        </button>}
      {searchType !== 'businesses' && <details className="market-more-filters" data-guide={filtersOpen ? 'filters' : undefined} open={filtersOpen}
        onToggle={event => setFiltersOpen(event.currentTarget.open)}>
        <CopySummary copyId="search-filters"><SlidersHorizontal aria-hidden /> <EditableCopy id="search-filters" insideAction />
          {!!activeFilterCount && <span className="search-filter-count" aria-label={activeFilterCount + ' actieve filters'}>{activeFilterCount}</span>}
        </CopySummary>
        <div className="feed-filter-fields">
          {searchType === 'products' && <label><EditableCopy id="search-category" inLabel /><select value={params.category}
            onChange={event => search({ ...params, q: query.trim(), category: event.target.value, subcategory: '',
              condition: listingHasCondition(event.target.value) ? params.condition ?? '' : '' })}>
            <Options choices={Object.keys(categories).filter(category => category !== 'Diensten')} empty="Alle categorieën" />
          </select></label>}
          {!!subcategories.length && <label>{t(searchType === 'services' ? 'Soort dienst' : 'Subcategorie')}
            <select name="subcategory" value={params.subcategory ?? ''}
              onChange={event => search({ ...params, q: query, category: searchType === 'services' ? 'Diensten' : params.category, subcategory: event.target.value })}>
              <Options choices={subcategories} empty={searchType === 'services' ? 'Alle soorten diensten' : 'Alle subcategorieën'} />
            </select>
          </label>}
          {searchType === 'products' && listingHasCondition(params.category) && <label>{t('Conditie')}<select name="condition" value={params.condition ?? ''}
            onChange={event => search({ ...params, q: query, condition: event.target.value })}>
            <Options choices={conditions} empty="Alle condities" />
          </select></label>}
          <label>{t('Betaalmethode')}<select name="payment" value={params.payment ?? ''}
            onChange={event => search({ ...params, q: query, payment: event.target.value })}>
            <Options choices={payments.filter(method => method !== 'Alle betaalmethoden')} empty="Alle betaalmethoden" />
          </select></label>
          <fieldset className="market-price-filter">
            <legend>{t('Prijs in SRD')}</legend>
            <label>{t('Minimum')}<input name="minPrice" inputMode="decimal" maxLength={15} value={priceDraft.min}
              onChange={event => { setFilterError(''); setPriceDraft({ ...priceDraft, min: event.target.value }); }} /></label>
            <label>{t('Maximum')}<input name="maxPrice" inputMode="decimal" maxLength={15} value={priceDraft.max}
              onChange={event => { setFilterError(''); setPriceDraft({ ...priceDraft, max: event.target.value }); }} /></label>
          </fieldset>
          {filterError && <p className="error market-filter-error" role="alert">{filterError}</p>}
          <label><EditableCopy id="search-sort" inLabel /><select name="sort" value={params.sort} onChange={event => search({ ...params, q: query.trim(), sort: event.target.value as DiscoverySort })}>
            <option value="recent">{t("Nieuw binnen")}</option>
            <option value="popular">{t("Populair op SukuFeni")}</option>
            <option value="deals">{dealsLabel}</option>
            <option value="price-asc">{t('Prijs laag naar hoog')}</option>
            <option value="price-desc">{t('Prijs hoog naar laag')}</option>
            {userId && <option value="personal">{t("Voor jou")}</option>}
          </select></label>
          <div className="search-filter-actions">
            <button className="primary" type="submit">{t('Toepassen')}</button>
            <button className="secondary" type="button" onClick={clearFilters}>{t('Wis filters')}</button>
          </div>
        </div>
      </details>}
    </form>}
    {browse && searchType === 'businesses' ? <BusinessDirectory q={params.q} district={params.district} layout={businessView.mode} refresh={listRefresh.request} /> : <>
    {error ? <><p className="error" role="alert">{error}</p><button className="secondary" onClick={() => search(params)}>{t("Probeer opnieuw")}</button></> :
      items === null ? <div>
        <p role="status">{t("Advertenties laden…")}</p>
        <div className="listing-list" aria-hidden="true">
          {[0, 1, 2].map(row => <div className="listing listing-skeleton" key={row}>
            <span className="skeleton-photo" /><span className="skeleton-lines"><i /><i /><i /></span>
          </div>)}
        </div>
      </div> :
      !items.length ? <div className="empty">
        <p role="status">{mine ? 'Je hebt nog geen advertenties geplaatst.' : 'Geen advertenties gevonden.'}</p>
        {onRequestSaved && params.q &&
          <RequestOffer key={JSON.stringify(params)} scope={searchType === 'services' ? { ...params, category: 'Diensten' } : params} userId={userId} signIn={onSignIn} onSaved={onRequestSaved} />}
        {(params.subcategory || params.serviceGroup) && <button type="button" className="text-button" onClick={() => search({ ...params, subcategory: '', serviceGroup: params.subcategory ? params.serviceGroup ?? '' : '' })}>
          {t(searchType === 'services' ? 'Bekijk alle diensten' : 'Bekijk de hele categorie')}
        </button>}
        {params.district && <button className="text-button" onClick={broadenSearch}>{t("Zoek in alle districten")}</button>}
      </div> : !mine && !savedSelection
      ? layout === 'compact' ? <div className="market-results site-layout-search-results"><LayoutHandle region="search-results" />{items.map(item => <ListingRow key={item.id} item={item}
          open={() => openListing(item)} buttonRef={returnCard.current === item.id ? selectedCard : undefined} />)}</div>
        : <SearchFeed items={items} userId={userId} signIn={onSignIn} open={openListing} selected={returnCard.current} selectedRef={selectedCard} grid={layout === 'grid'} />
      : <ul className="listing-list results-enter list-view-collection" data-list-view={layout}>{items.map(item => <li key={item.id}>
        <button className="listing" ref={returnCard.current === item.id ? selectedCard : undefined} onClick={() => openListing(item)}>
          <img src={listingPhoto(item)} alt="" loading="lazy" />
          <span><strong>{item.title}</strong><ListingCategoryBadge item={item} /><b><DisplayPrice item={item} /></b>{item.demo && <small className="fixture-label">Voorbeeld</small>}<span>{item.seller_name || 'Verkoper'} · {item.district}{listingHasCondition(item.category) && ` · ${t(item.condition)}`}{mine && ` · ${listingStatusLabels[item.status]}`}</span><ListingViewedCount item={item} /></span>
        </button>
      </li>)}</ul>}
    <div className="discovery-more" ref={loadMore}>
      {pageError && <p className="error" role="alert">{pageError}</p>}
      {cursor && <button type="button" className="secondary" disabled={!!loadCursor} onClick={() => { setPageError(''); setLoadCursor(cursor); }}>
        {t(loadCursor ? 'Advertenties laden…' : 'Meer advertenties')}
      </button>}
    </div></>}
  </section>;
}

const alertTabs = [
  { id: 'chats', copyId: 'messages-chats', Icon: MessageCircle },
  { id: 'matches', copyId: 'messages-matches', Icon: Search },
  { id: 'opportunities', copyId: 'messages-opportunities', Icon: Tags },
  { id: 'module-notices', copyId: 'messages-modules', Icon: Boxes },
] as const;

function activePublicProfile() {
  return publicHandleFromPath(location.pathname);
}

function readUuid(value?: string | null) {
  return value && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value) ? value.toLowerCase() : undefined;
}

const onRafflePath = () => location.pathname.replace(/\/$/,'') === rafflePath;
const pageView = { opportunities: 'opportunities', requests: 'mijn-zoekvragen', referrals: 'uitnodigingsactie' } as const;
function pageFromView(view: string | null) {
  return view === pageView.requests ? 'requests' : view === pageView.opportunities ? 'opportunities' : view === pageView.referrals ? 'referrals' : undefined;
}
const RafflePreview = lazy(() => import('./KerstlotingPreview').then(module => ({default:module.RafflePreview})));

function App({ preview = false, exampleProfile = false }: { preview?: boolean; exampleProfile?: boolean }) {
  const t = useT();
  const raffleStatus = useRaffleSummary();
  const showRafflePromo = raffleStatus === 'open';
  const raffleReturn = useRef<'sell'|'profile-edit'|undefined>(undefined);

  const offline = useOffline();
  const [pushView] = useState(() => new URLSearchParams(window.location.search).get('view'));
  const [orderFocus, setOrderFocus] = useState(() => pushView === 'orders' ? readOrderNotice(new URLSearchParams(location.search).get('thread')) : undefined);
  const [orderSide, setOrderSide] = useState<OrderSide>(() => orderFocus?.side ?? 'buyer');
  const officialNameEntry = pushView === 'officiele-naam';
  const pushSettingsEntry = pushView === 'pushmeldingen';
  const appearanceEntry = pushView === 'profielfoto';
  const invitationRegistration = pushView === 'registreren';
  const verifyEmailEntry = pushView === 'bevestig-email';
  const adminPushSection = pushView === 'registrations' ? 'registrations' : pushView === 'admin-modules' ? 'modules' : undefined;
  const [publicUsername, setPublicUsername] = useState(activePublicProfile);
  const [profileListing, setProfileListing] = useState<Listing>();
  const [profileScroll, setProfileScroll] = useState(0);
  const [profileSignIn, setProfileSignIn] = useState<false | 'login' | 'register'>(false);
  const originScroll = useRef(0);
  useEffect(() => {
    function readLocation() {
      const name = activePublicProfile();
      const route = pageFromView(new URLSearchParams(location.search).get('view'));
      setPage(previous => onRafflePath() ? 'kerstloting' : route ??
        (previous === 'kerstloting' || previous === 'opportunities' || previous === 'requests' || previous === 'referrals' ? 'home' : previous));
      setConfirmedRequest(undefined);
      setFeaturedOpportunity(route === 'opportunities' ? readUuid(new URLSearchParams(location.search).get('request')) : undefined);
      setRequestConversation(undefined);
      setAuthDialog(false);
      setPublicUsername(name); setProfileListing(undefined); setProfileSignIn(false);
      if (!name) requestAnimationFrame(() => window.scrollTo(0, originScroll.current));
    }
    window.addEventListener('popstate', readLocation);
    return () => window.removeEventListener('popstate', readLocation);
  }, []);
  const [searchFilters, setSearchFilters] = useState(initialDiscovery);
  const [homeListing, setHomeListing] = useState<Listing>();
  const [homeCollection, setHomeCollection] = useState<Listing[]>([]);
  const homeRefresh = useRefreshRequest();
  const [homeRevision, setHomeRevision] = useState(0);
  const [homeVisit, setHomeVisit] = useState(0);
  const homeScroll = useRef(0);
  const [sharedId, setSharedId] = useState(() => {
    const value = new URLSearchParams(location.search).get('listing');
    return value && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value) ? value : null;
  });
  const sharedSelection = useMemo(() => sharedId ? { id: sharedId, kind: 'listing' as const } : undefined, [sharedId]);
  const [sharedRegister, setSharedRegister] = useState(false);
  const [page, setPage] = useState<Page>(() => pushSettingsEntry ? 'push' : appearanceEntry || officialNameEntry ? 'profile-edit' : exampleProfile || verifyEmailEntry || invitationRegistration ? 'profile' : onRafflePath() ? 'kerstloting' : sharedId ? 'search' : pageFromView(pushView) ?? (pushView === 'chats' || pushView === 'notifications' || pushView === 'module-notices' ? 'notifications' : pushView === 'orders' ? 'orders' : pushView === 'voorbeelden' ? 'search' : pushView === 'account' ? 'profile' : adminPushSection ? 'admin-users' : 'home'));
  const [user, setUser] = useState<User>();
  const [profile, setProfile] = useState<ProfileDetails>();
  const [profileError, setProfileError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [guestConfirmed, setGuestConfirmed] = useState(false);
  const [welcomeVisit] = useState(() => !preview && shouldOfferAccountWelcome());
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [opportunityWelcomeDismissed, setOpportunityWelcomeDismissed] = useState(false);
  const [dismissedDigest, setDismissedDigest] = useState<string>();
  const [offerRafflePoster, setOfferRafflePoster] = useState(shouldOfferRafflePoster);
  const [profileRegister, setProfileRegister] = useState(invitationRegistration);
  const [authDialog, setAuthDialog] = useState(false);
  const [adminEntry, setAdminEntry] = useState<{ section: AdminSection; revision: number; registrationId?: string }>(() => ({
    section: adminPushSection ?? 'overview', revision: 0, registrationId: readUuid(new URLSearchParams(location.search).get('registration')),
  }));
  const [opportunityTotal, setOpportunityTotal] = useState<number>();
  const [counts,setCounts]=useState<Record<string,number>>({});
  const [mineSelection,setMineSelection]=useState<string>();
  useEffect(()=>setCounts({}),[user?.id]);
  useEffect(()=>{
    if(!preview && android && user)void phone.reconnect({owner:user.id}).catch(()=>{});
  },[user?.id]);
  const badge=(n:number)=>user&&n>0?<b className="alert-count" aria-label={n+' ongelezen'}>{n>99?'99+':n}</b>:null;
  const [conversation, setConversation] = useState<string|undefined>(()=>pushView==='chats'?readUuid(new URLSearchParams(location.search).get('thread')):undefined);
  useEffect(()=>{
    if(!android || preview)return;
    const listener=phone.addListener('openAlert',({tab,thread})=>{
      if (readOrderNotice(thread)) { openOrderNotice(thread); return; }
      if(!alertTabs.some(item=>item.id===tab))return;
      openAlerts(tab, thread);
    });
    return ()=>{void listener.then(handle=>handle.remove())};
  },[]);
  const [confirmedRequest, setConfirmedRequest] = useState<SearchRequest>();
  const [matchListing, setMatchListing] = useState<{ id: string; kind: 'listing' }>();
  const [profileCatalogKind, setProfileCatalogKind] = useState<CatalogKind>();
  const [posPublishItem, setPosPublishItem] = useState<PosPublishItem>();
  const [profileSellKind, setProfileSellKind] = useState<CatalogKind>();
  const [startingDraft, setStartingDraft] = useState<Draft>();
  const [mineEdit, setMineEdit] = useState(false);
  const [featuredOpportunity, setFeaturedOpportunity] = useState(() =>
    pushView === 'opportunities' ? readUuid(new URLSearchParams(location.search).get('request')) : undefined);
  const [requestConversation, setRequestConversation] = useState<string>();
  const [selectedOpportunity, setSelectedOpportunity] = useState<Opportunity>();
  const [photoOffer,setPhotoOffer] = useState<PhotoOffer>();
  const [alertTab, setAlertTab] = useState<typeof alertTabs[number]['id']>(
    () => pushView === 'module-notices' ? 'module-notices' : pushView === 'notifications' ? 'matches' : 'chats',
  );
  const [sessionError, setSessionError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [sessionRefresh, setSessionRefresh] = useState(0);
  useEffect(() => {
    const refresh = () => setSessionRefresh(previous => previous+1);
    window.addEventListener('sukufeni:email-confirmed',refresh);
    return () => window.removeEventListener('sukufeni:email-confirmed',refresh);
  },[]);
  const main = useRef<HTMLElement>(null);
  const siteHeader = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const header = siteHeader.current;
    if (!header) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--site-header-height', header.offsetHeight + 'px');
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(header);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--site-header-height');
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setGuestConfirmed(false);
    if (offline) { setLoaded(true); return; }
    call<{ user: User | null }>('session', { signal: controller.signal })
      .then(({ user }) => {
        if (controller.signal.aborted) return;
        setUser(user ?? undefined);
        setGuestConfirmed(user === null);
        setSessionError('');
      })
      .catch(error => { if (!controller.signal.aborted) setSessionError(errorText(error)); })
      .finally(() => { if (!controller.signal.aborted) setLoaded(true); });
    return () => controller.abort();
  }, [offline,sessionRefresh]);

  useEffect(() => {
    if (!user?.id) return;
    const controller = new AbortController();
    function loadProfile() {
      void call<ProfileDetails | null>('profile', { signal: controller.signal })
        .then(details => { if (!controller.signal.aborted) setProfile(details ?? undefined); })
        .catch(error => { if (!controller.signal.aborted) setProfileError(errorText(error)); });
    }
    loadProfile();
    window.addEventListener('sukufeni:profile-appearance-saved', loadProfile, { signal: controller.signal });
    return () => controller.abort();
  }, [user?.id, user?.emailVerified]);

  useEffect(() => {
    if (pushView === 'chats' || pushView === 'notifications' || pushView === 'account' || pushView === 'orders' || adminPushSection || pushView === 'module-notices') {
      const url = new URL(window.location.href);
      url.searchParams.delete('view');
      url.searchParams.delete('thread');
      url.searchParams.delete('registration');
      window.history.replaceState(null, '', url);
    }
  }, [pushView, adminPushSection]);

  function go(next: Page, section: AdminSection = 'overview', registrationId?: string) {
    if (next !== raffleReturn.current) raffleReturn.current=undefined;
    const currentRoute = pageFromView(new URLSearchParams(location.search).get('view'));
    const routedPage = next === 'requests' || next === 'opportunities' || next === 'referrals' ? next : undefined;
    const destination = next === 'kerstloting' ? rafflePath : routedPage ? '/?view=' + pageView[routedPage] : '/';
    if (!publicUsername && ((next === 'kerstloting') !== onRafflePath() || routedPage !== currentRoute)) {
      history.pushState(null, '', destination);
    }
    setConfirmedRequest(undefined);
    if (next === 'admin-users') setAdminEntry(current => ({ section, registrationId: readUuid(registrationId), revision: current.revision + 1 }));
    setProfileRegister(false);
    if (next === 'profile' && page !== 'profile') setProfileCatalogKind(undefined);
    setProfileSellKind(undefined);
    setStartingDraft(undefined);
    setPosPublishItem(undefined);
    if (publicUsername) {
      history.replaceState(null, '', destination);
      setPublicUsername(undefined); setProfileListing(undefined); setProfileSignIn(false);
    }
    setMineSelection(undefined);
    setMineEdit(false);
    if (next === 'orders') { setOrderFocus(undefined); setOrderSide('buyer'); }
    if (next !== 'sell' && next !== 'photo-scan') setPhotoOffer(undefined);
    if (sharedId) {
      const url = new URL(location.href);
      url.searchParams.delete('listing');
      history.replaceState(null, '', url);
      setSharedId(null);
    }
    setPage(next);
    setHomeListing(undefined);
    if (next === 'home') setHomeVisit(value => value + 1);
    if (next === 'search') {
      setSearchFilters(initialDiscovery);
    }
    if (new URLSearchParams(window.location.search).get('view') === 'voorbeelden') {
      const url = new URL(window.location.href);
      url.searchParams.delete('view');
      url.searchParams.delete('thread');
      window.history.replaceState(null, '', url);
    }
    setConversation(undefined);
    setSelectedOpportunity(undefined);
    setFeaturedOpportunity(undefined);
    setRequestConversation(undefined);
    setMatchListing(undefined);
    setAuthDialog(false);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => main.current?.focus());
  }

  function openOrderNotice(thread?: string) {
    const target = readOrderNotice(thread);
    go('orders');
    if (target) { setOrderFocus(target); setOrderSide(target.side); }
  }

  function finishAccountWelcome(action: 'register' | 'login' | 'browse') {
    rememberAccountWelcome();
    setWelcomeDismissed(true);
    if (action === 'browse') {
      requestAnimationFrame(() => main.current?.focus());
    } else {
      go('profile');
      setProfileRegister(action === 'register');
    }
  }

  function browse(filters: DiscoveryFilters) {
    go('search');
    setSearchFilters(filters);
  }

  function showHomeListing(item: Listing, collection: Listing[]) {
    setHomeCollection(collection);
    rememberListing(item, user?.id);
    homeScroll.current = window.scrollY;
    setHomeListing(item);
    window.scrollTo(0, 0);
  }

  function closeHomeListing() {
    setHomeListing(undefined);
    setHomeRevision(value => value + 1);
    requestAnimationFrame(() => window.scrollTo(0, homeScroll.current));
  }

  function openSavedRequest(request: SearchRequest) {
    go('requests');
    setConfirmedRequest(request);
    if (request.status === 'active') window.dispatchEvent(new Event('baiseri-refresh'));
  }

  function openAlerts(tab: typeof alertTabs[number]['id'] = 'chats', thread?: string) {
    if (tab === 'opportunities') { go('opportunities'); return; }
    setAlertTab(tab);
    go('notifications');
    if (tab === 'chats') setConversation(readUuid(thread));
  }

  function dismissOpportunityWelcome() {
    if (dailyDigest) {
      setDismissedDigest(dailyDigest.id);
      void readOpportunityDigest(dailyDigest.id);
    } else setOpportunityWelcomeDismissed(true);
  }

  function openWelcomeOpportunities(featured?: string) {
    dismissOpportunityWelcome();
    openOpportunity(featured);
  }

  function openOpportunity(featured?: string) {
    openAlerts('opportunities');
    if (!featured) return;
    const url = new URL(location.href);
    url.searchParams.set('request', featured);
    history.replaceState(null, '', url);
    setFeaturedOpportunity(featured);
  }

  function openRequestConversation(id: string) {
    setRequestConversation(id);
    if (!user) {
      setAuthDialog(true);
      window.scrollTo(0, 0);
      requestAnimationFrame(() => main.current?.focus());
    }
  }

  async function logout() {
    if (signingOut) return;
    setSigningOut(true);
    setSessionError('');
    try {
      await disableCurrentPush().catch(() => {});
      await call('logout', post({}));
      setUser(undefined);
      setProfile(undefined);
      setProfileError('');
      setCounts({});
      go('home');
    } catch (error) {
      setSessionError(errorText(error));
    } finally {
      setSigningOut(false);
    }
  }

  function showPublicProfile(event: React.MouseEvent<HTMLElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[data-public-profile]') : null;
    if (!link) return;
    event.preventDefault();
    if (!publicUsername) originScroll.current = window.scrollY;
    history.pushState(null, '', link.pathname + link.search + link.hash);
    setPublicUsername(activePublicProfile()); setProfileListing(undefined); setProfileSignIn(false);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => main.current?.focus());
  }

  const canManage = !!user && user.emailVerified === true && profile?.owner_id === user.id && profile.admin === true;
  const profileNotices: ProfileNotice[] = alertTabs.flatMap(({ id, copyId, Icon }) => {
    const count = counts[id] ?? 0;
    return count > 0 ? [{ id, count, label: <EditableCopy id={copyId} insideAction />,
      icon: <Icon aria-hidden />, open: () => openAlerts(id) }] : [];
  });
  for (const [id, side, label] of [['order-buyer', 'buyer', 'Mijn bestellingen'], ['order-seller', 'seller', 'Verkoopbestellingen']] as const) {
    if (counts[id] > 0) profileNotices.push({ id, count: counts[id], label, icon: <ShoppingBag aria-hidden />,
      open: () => { go('orders'); setOrderSide(side); } });
  }
  if (canManage && counts.registrations > 0) profileNotices.push({
    id: 'registrations', label: t('Nieuwe registraties'), icon: <UserRoundPlus aria-hidden />,
    count: counts.registrations, open: () => go('admin-users', 'registrations'),
  });
  const homeVisible = page === 'home' && !homeListing && !publicUsername && !authDialog;
  const homeGesture = useScreenGesture({ refresh: homeVisible ? homeRefresh.refresh : undefined });
  const onHome = homeVisible && !pushView;
  useEffect(() => {
    if (!homeVisible || offline) return;
    let controller: AbortController | undefined;
    function load() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      call<{ total: number }>('opportunities', { signal: request.signal }, { view: 'count' })
        .then(data => { if (!request.signal.aborted) setOpportunityTotal(data.total); })
        .catch(() => {});
    }
    setOpportunityTotal(undefined);
    load();
    window.addEventListener('baiseri-refresh', load);
    window.addEventListener('focus', load);
    return () => {
      controller?.abort();
      window.removeEventListener('baiseri-refresh', load);
      window.removeEventListener('focus', load);
    };
  }, [homeVisible, offline, user?.id, homeRefresh.request, homeRevision]);
  const guestOnHome = loaded && guestConfirmed && !offline && !user && onHome;
  const showRafflePoster = guestOnHome && raffleStatus === 'open' && offerRafflePoster;
  const showAccountWelcome = guestOnHome && !showRafflePoster && welcomeVisit && !welcomeDismissed;
  const daily = useOpportunityDigest(!preview && homeVisible && loaded && !offline, user?.id).data;
  const dailyDigest = daily?.app && daily.digest?.unread && daily.digest.id !== dismissedDigest ? daily.digest : undefined;
  const showOpportunityWelcome = !preview && loaded && !offline && homeVisible &&
    (user ? !!dailyDigest : !opportunityWelcomeDismissed) && !showRafflePoster && !showAccountWelcome;
  useSiteTraffic(preview || android || page === 'kerstloting-beheer' || page === 'admin-users' || page === 'moderation' || sharedId || homeListing || profileListing ? null :
    publicUsername ? 'public-profile:' + publicUsername : page);
  const compactMarketplace = !!publicUsername || page === 'kerstloting' || page === 'kerstloting-beheer' || (page === 'search' && !sharedId) || page === 'sell' || page === 'profile' || page === 'admin-users';
  const active = publicUsername ? undefined : page === 'mine' || page === 'saved' || page === 'requests' || page === 'profile-edit' || page === 'push' || page === 'moderation' || page === 'admin-users' || page === 'kerstloting-beheer' ? 'profile' : page === 'sell' ? profileSellKind ? 'profile' : 'home' : page === 'photo-scan' || page === 'new-request' ? 'search' : page;
  const homeCrumb = { label: 'Home', onClick: () => go('home') };
  const profileCrumb = { label: 'Profiel', onClick: () => go('profile') };
  const searchTrail = [homeCrumb, { label: 'Zoeken' }];
  const requestTrail = [homeCrumb, { label: 'Plaats een zoekvraag' }];
  const sellTrail = [
    homeCrumb,
    ...(startingDraft ? [{ label: 'Mijn concepten', onClick: () => go('drafts') }] : []),
    ...(profileSellKind ? [profileCrumb] : []),
    ...(selectedOpportunity ? [{ label: 'Verkoopkansen', onClick: () => openAlerts('opportunities') }] : []),
    ...(photoOffer ? [{ label: 'Foto scannen', onClick: () => go('photo-scan') }] : []),
    { label: 'Verkopen' },
  ];
  const alertsTrail = [homeCrumb, { label: 'Berichten' }];
  const authTrail = (parent: Crumb[]) => [
    ...parent.slice(0, -1),
    { label: parent[parent.length - 1].label, onClick: () => { setAuthDialog(false); window.scrollTo(0, 0); } },
    { label: 'Inloggen' },
  ];
  const openOwnListing = (id: string) => { go('mine'); setMineSelection(id); };
  const profileManagement = (sellerTools?: ReactNode) => user && <>
    {sellerTools}
    {!preview && <button className="secondary" type="button" onClick={() => go('referrals')}>Mijn uitnodigingen</button>}
    {!['draft','scheduled'].includes(raffleStatus) &&
      <RaffleProfileTickets key={user.id} owner={user.id} holder={user.name || profile?.username || 'jou'} open={()=>go('kerstloting')} />}
    <button className="owner-menu-row" type="button" onClick={() => go('orders')}>
      <ShoppingBag aria-hidden /> Bestellingen <ChevronRight aria-hidden />
    </button>
    <ProfileManagement id={user.id} email={user.email} navigate={go} counts={counts}
      openAlerts={openAlerts} openItem={openOwnListing} onLogout={logout} accountEntry={pushView === 'account'} />
  </>;
  return <SiteCopyProvider userId={user?.id}>
    <a className="skip" href="#inhoud">{t("Direct naar inhoud")}</a>
    <header className="site-header" ref={siteHeader}>
    <div className={publicUsername ? "top public-storefront-top" : compactMarketplace ? "top market-compact" : "top"}><div className="brand">
      <button type="button" onClick={() => go('home')} aria-label="SukuFeni home"><span className="mark" aria-hidden><img src="/icons/baiseri-mark.svg" alt="" /></span> SukuFeni</button>
      <MarketplaceLayout />
      <div className="top-actions">
      {!publicUsername && <>
        <CurrencySelector />
        <LanguageSelector />
        <ReleaseNotes showInstalledNotes={loaded && onHome && !showOpportunityWelcome && (!welcomeVisit || !!user)} offline={offline} />
      </>}
      <ProfileQuickMenu avatar={user && profile?.username && profile.avatar_revision != null
        ? profilePhotoUrl(profile.username, 'avatar', profile.avatar_revision) : undefined} key={user?.id ?? 'guest'} signedIn={!!user} active={page === 'profile' && !publicUsername}
        notices={profileNotices} signingOut={signingOut} view={() => go('profile')} edit={() => go('profile-edit')} manage={canManage ? () => go('admin-users') : undefined}
        notifications={() => go('push')} notificationsActive={page === 'push'}
        requests={() => go('requests')} requestsActive={page === 'requests' && !publicUsername} drafts={() => go('drafts')} support={() => go('support')} orders={() => go('orders')} logout={() => void logout()} />
      </div>
    </div></div>
    <ExchangeRateStrip />
    </header>
    {import.meta.env.VITE_SUKUFENI_REVIEW === '1' && <p className="market-review-banner" role="status">Testomgeving · Voorbeeldgegevens</p>}
    {!compactMarketplace && <MarketplaceStats />}
    <main className={page === 'admin-users' && canManage ? 'admin-workspace' : undefined} onClick={showPublicProfile} ref={main} id="inhoud" tabIndex={-1}>
      {sessionError && <p role="alert" className="error">{sessionError}</p>}
      {preview && <aside className="slot-panel raffle-preview-banner"><strong>Preview · fictieve gegevens</strong>
        <small>Gebruik een testnaam, testmailadres en testwachtwoord. Gegevens blijven in dit tabblad.</small>
        <a href={rafflePath+'?preview=beheer'}>Open oefenbeheer</a>
      </aside>}
      {pushView === 'account' && page === 'profile' && <p className="slot-panel">Account verwijderen? Log in en kies onder Profiel → Meer → Accountinstellingen voor Account verwijderen. Bevestig met je wachtwoord en typ VERWIJDEREN.</p>}
      {offline && <p className="offline-status" role="status">Je bent offline. Eerder geladen advertenties en lokale concepten zijn beschikbaar.</p>}
      {publicUsername && <>
        {profileListing && !profileSignIn && <Listings onSimilar={browse} preview={profileListing} userId={user?.id}
          onSignIn={() => { setProfileScroll(window.scrollY); setProfileSignIn('login'); window.scrollTo(0, 0); }} trail={[{ label: 'Profiel', onClick: () => {
            setProfileListing(undefined); requestAnimationFrame(() => window.scrollTo(0, profileScroll));
          } }, { label: 'Advertentie' }]} />}
        {profileSignIn && <>
          <button type="button" className="text-button back" onClick={() => {
            setProfileSignIn(false); requestAnimationFrame(() => window.scrollTo(0, profileScroll));
          }}>{t("Terug naar profiel")}</button>
          <Account rafflePromo={showRafflePromo} key={profileSignIn} startRegister={profileSignIn === 'register'}
            onUser={next => {
              setUser(next);
              if (profileSignIn === 'register') go('profile');
              else setProfileSignIn(false);
            }} />
        </>}
        <div hidden={!!profileListing || !!profileSignIn}>
          <PublicMarketplaceProfile key={publicUsername} username={publicUsername} ownUsername={profile?.username}
            recordPublicShop={!preview && !android && loaded && (!user || !!profile) && !profileListing && !profileSignIn}
            userId={user?.id} accountEmail={user?.email} emailVerified={user?.emailVerified} signIn={() => { setProfileScroll(window.scrollY); setProfileSignIn('login'); window.scrollTo(0, 0); }}
            registerSeller={() => { setProfileScroll(window.scrollY); setProfileSignIn('register'); window.scrollTo(0, 0); }}
            openListing={item => { setProfileScroll(window.scrollY); setProfileListing(item); window.scrollTo(0, 0); }} />
        </div>
      </>}
      <div hidden={!!publicUsername} className="screen-enter" data-guide={page === 'notifications' ? alertTab : page} key={page}>
        {page === 'home' && <>
          <section hidden={!!homeListing || authDialog} key={homeVisit} data-screen-refresh {...homeGesture.gesture}>
          <ScreenRefresh indicator={homeGesture.indicator} />
          {!['draft','scheduled'].includes(raffleStatus) && <RaffleBanner status={raffleStatus} open={event => {
            if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault();go('kerstloting'); }
          }} />}
          <div className="market-home-opening">
          <div className="market-home-hero">
          <h1><EditableCopy id="home-title" /></h1>
          <p className="discovery-intro">Vind producten en diensten in Suriname.</p>
          <form className="market-home-query" onSubmit={event => {
            event.preventDefault();
            const q = String(new FormData(event.currentTarget).get('q') ?? '').trim();
            browse({ ...initialDiscovery, q });
          }}>
            <Search aria-hidden /><input name="q" type="search" maxLength={100} aria-label="Zoekterm" placeholder="Zoek bijvoorbeeld fotograaf of laptop" />
            <button type="submit">{t('Zoeken')}</button>
          </form>
          {loaded && !user && !offline && <CopyAction copyId="home-register" className="primary home-register" type="button"
            onClick={() => { go('profile'); setProfileRegister(true); }}>
            <UserRoundPlus size={20} aria-hidden /><EditableCopy id="home-register" insideAction />
          </CopyAction>}
          </div>
          <div className="site-layout-home-actions market-home-actions">
            <LayoutHandle region="home-actions" />
            <CopyAction copyId="home-buy-title" className="home-action buy" onClick={() => go('search')}>
              <Search aria-hidden /><span><strong><EditableCopy id="home-buy-title" insideAction /></strong>
                <small><EditableCopy id="home-buy-caption" insideAction /></small></span><ChevronRight className="home-action-arrow" aria-hidden />
            </CopyAction>
            <CopyAction copyId="home-sell-title" className="home-action sell" onClick={() => go('sell')}>
              <Tag aria-hidden /><span><strong><EditableCopy id="home-sell-title" insideAction /></strong>
                <small><EditableCopy id="home-sell-caption" insideAction /></small></span><ChevronRight className="home-action-arrow" aria-hidden />
            </CopyAction>
            <CopyAction copyId="home-opportunities" className="opportunities" onClick={() => openAlerts('opportunities')}>
              <Tags aria-hidden /><span><strong><EditableCopy id="home-opportunities" insideAction /></strong><small>{t('Zie wat kopers zoeken en bied het aan.')}</small></span>
              {!!opportunityTotal && !offline && <span className="market-opportunities-count" aria-label={opportunityTotal + ' beschikbare verkoopkansen'}>{opportunityTotal}</span>}
            </CopyAction>
          </div>
          </div>
          <DiscoveryHome key={user?.id ?? 'guest'} userId={user?.id} district={profile?.district} refresh={homeRefresh.request} revision={homeRevision} browse={browse} open={showHomeListing} />
          </section>
          {homeListing && <div hidden={authDialog}><Listings onSimilar={browse} key={homeListing.id} preview={homeListing} previewCollection={homeCollection} userId={user?.id}
            trail={[{ label: 'Home', onClick: closeHomeListing }, { label: 'Advertentie' }]}
            onSignIn={() => { setAuthDialog(true); window.scrollTo(0, 0); requestAnimationFrame(() => main.current?.focus()); }} /></div>}
          {authDialog && <><Breadcrumb trail={authTrail([homeCrumb, { label: homeListing ? 'Advertentie' : 'Home' }])} />
            <Account rafflePromo={showRafflePromo} onUser={next => { setUser(next); setAuthDialog(false); }} /></>}
        </>}
        {page === 'kerstloting' &&
          <RaffleLive key={user?.id??'guest'} owner={user?.id} back={()=>go('home')}
            signIn={register=>{go('profile');setProfileRegister(register);}}
            sell={()=>{go('sell');raffleReturn.current='sell';setProfileSellKind('products');}}
            edit={()=>{go('profile-edit');raffleReturn.current='profile-edit';}}
            seen={()=>window.dispatchEvent(new Event('baiseri-refresh'))} />}
        {page === 'kerstloting-beheer' && user && <><Breadcrumb trail={[homeCrumb,profileCrumb,
          {label:'Beheerdashboard',onClick:()=>go('admin-users')},{label:'Kerstloting beheren'}]} /><RaffleAdmin /></>}
        {page === 'search' && sharedId && <>
          <div hidden={authDialog}>
            <Listings onSimilar={browse} savedSelection={sharedSelection} trail={[homeCrumb, { label: 'Advertentie' }]} userId={user?.id}
              onSignIn={() => { setSharedRegister(false); setAuthDialog(true); window.scrollTo(0, 0); }} />
            {loaded && !user && <section className="slot-panel">
              <p><EditableCopy id="account-invite" /></p>
              <CopyAction copyId="account-invite-create" className="primary" type="button" onClick={() => { setSharedRegister(true); setAuthDialog(true); window.scrollTo(0, 0); }}><EditableCopy id="account-invite-create" insideAction /></CopyAction>
            </section>}
          </div>
          {authDialog && <><Breadcrumb trail={authTrail([homeCrumb, { label: 'Advertentie', onClick: () => setAuthDialog(false) }])} />
            <Account rafflePromo={showRafflePromo} startRegister={sharedRegister} onUser={next => { setUser(next); setAuthDialog(false); }} /></>}
        </>}
        {page === 'search' && !sharedId && <>
          <div hidden={authDialog}><Listings onSimilar={browse} key={JSON.stringify(searchFilters)} filters={searchFilters} userId={user?.id} trail={searchTrail} onRequestSaved={openSavedRequest}
            openRequests={() => go('requests')}
            openPhotoScan={filters => { go('photo-scan'); setSearchFilters(filters); }}
            onSignIn={() => { setAuthDialog(true); window.scrollTo(0, 0); requestAnimationFrame(() => main.current?.focus()); }} /></div>
          {authDialog && <><Breadcrumb trail={authTrail(searchTrail)} /><Account rafflePromo={showRafflePromo}
            onUser={next => { setUser(next); setAuthDialog(false); }} /></>}
        </>}
        {page === 'new-request' && <>
          <div hidden={authDialog}>
            <Breadcrumb trail={requestTrail} />
            <NewSearchRequest userId={user?.id} onSaved={openSavedRequest}
              signIn={() => { setAuthDialog(true); window.scrollTo(0, 0); requestAnimationFrame(() => main.current?.focus()); }} />
          </div>
          {authDialog && <><Breadcrumb trail={authTrail(requestTrail)} />
            <Account rafflePromo={showRafflePromo} onUser={next => { setUser(next); setAuthDialog(false); }} /></>}
        </>}
        {page === 'requests' && <>
          <Breadcrumb trail={[homeCrumb, profileCrumb, { label: 'Mijn zoekvragen' }]} />
          {user ? <MySearchRequests key={user.id} userId={user.id} confirmed={confirmedRequest} onCreate={() => go('new-request')}
            openMatches={() => openAlerts('matches')} /> :
            loaded && <Account rafflePromo={showRafflePromo} onUser={setUser} />}
        </>}
        {page === 'saved' && user && <SavedListings onSimilar={browse} userId={user.id} trail={[homeCrumb, profileCrumb, { label: 'Favorieten' }]} />}
        {page === 'drafts' && <><Breadcrumb trail={[homeCrumb, ...(user ? [profileCrumb] : []), { label: 'Mijn concepten' }]} />
          <Drafts key={user?.id ?? 'guest'} owner={user?.id ?? 'guest'} open={draft => { go('sell'); setStartingDraft(draft); }} create={() => go('sell')} /></>}
        {page === 'support' && user && <><Breadcrumb trail={[homeCrumb,profileCrumb,{label:'Hulp en klachten'}]} /><Support /></>}
        {page === 'orders' && <><Breadcrumb trail={[homeCrumb,profileCrumb,{label:'Bestellingen'}]} />
          {user ? <section data-guide="orders" className="shared-stock">
            <h1>Bestellingen</h1>
            <div className="segments" role="group" aria-label="Bestellingen bekijken">
              <button type="button" aria-pressed={orderSide==='buyer'} onClick={() => { setOrderSide('buyer'); setOrderFocus(undefined); }}>Mijn aankopen {badge(counts['order-buyer'] ?? 0)}</button>
              <button type="button" aria-pressed={orderSide==='seller'} onClick={() => { setOrderSide('seller'); setOrderFocus(undefined); }}>Mijn verkopen {badge(counts['order-seller'] ?? 0)}</button>
            </div>
            {orderFocus && <button type="button" className="secondary" onClick={() => setOrderFocus(undefined)}>Alle bestellingen</button>}
            <PickupOrders key={orderFocus?.id ?? orderSide} seller={orderSide==='seller'} focusOrder={orderFocus?.id} />
          </section> : loaded && <Account rafflePromo={showRafflePromo} onUser={next => setUser(next)} />}
        </>}
        {page === 'mine' && <><Listings mineEdit={mineEdit} onDrafts={() => go('drafts')} mine mineSelection={mineSelection} userId={user?.id} trail={[homeCrumb, profileCrumb, { label: 'Mijn advertenties' }]} /></>}
        {page === 'photo-scan' && <>
          <Breadcrumb trail={[homeCrumb,{label:'Zoeken',onClick:() => { go('search'); setSearchFilters(searchFilters); }},{label:'Foto scannen'}]} />
          <PhotoScan initial={photoOffer} offer={details => { go('sell'); setPhotoOffer(details); }} />
        </>}
        {page === 'sell' && <><div hidden={authDialog}><Breadcrumb trail={sellTrail} /><Seller key={startingDraft?.id ?? 'new'} startingDraft={startingDraft} onDrafts={() => go('drafts')} userId={user?.id} initialKind={profileSellKind} posItem={posPublishItem} photoOffer={photoOffer} prefill={selectedOpportunity && { title: selectedOpportunity.query, category: selectedOpportunity.category, district: selectedOpportunity.district, targetRequest: selectedOpportunity.id }} signIn={() => { setAuthDialog(true); window.scrollTo(0, 0); requestAnimationFrame(() => main.current?.focus()); }} onBack={() => startingDraft ? go('drafts') : raffleReturn.current === 'sell' ? go('kerstloting') : profileSellKind ? go('profile') : photoOffer ? go('photo-scan') : selectedOpportunity ? openAlerts('opportunities') : go('home')} onPublished={targetRequest => {
          go(targetRequest ? 'opportunities' : profileSellKind ? 'profile' : 'mine');
          say(targetRequest ? 'Je aanbod staat online. De koper kan het zien bij Passende advertenties.' : 'Je advertentie staat online! Goed bezig, hou je berichten in de gaten.', 'win');
        }} /></div>
          {authDialog && <><Breadcrumb trail={authTrail(sellTrail)} /><Account rafflePromo={showRafflePromo} onUser={next => { setUser(next); setAuthDialog(false); }} /></>}</>}
        {page === 'notifications' && matchListing && <Listings onSimilar={browse} userId={user?.id} onSignIn={() => go('profile')} savedSelection={matchListing} trail={[
          homeCrumb,
          { label: 'Passende advertenties', onClick: () => { setMatchListing(undefined); window.scrollTo(0, 0); } },
          { label: 'Advertentie' },
        ]} />}
        {page === 'notifications' && conversation && user &&
          <Chat key={conversation + user.id} conversationId={conversation} onClose={() => setConversation(undefined)} />}
        {page === 'opportunities' && <>
          <div hidden={authDialog}>
            <Breadcrumb trail={[homeCrumb, { label: 'Verkoopkansen' }]} />
            {user && !preview && <OpportunityDigestPanel key={user.id} userId={user.id} open={openOpportunity} />}
            {!user && location.hash === '#meldingsinstellingen' && <button type="button" className="secondary" onClick={() => setAuthDialog(true)}>
              Log in voor meldingsinstellingen
            </button>}
            <Opportunities featured={featuredOpportunity} message={openRequestConversation} signedIn={!!user} signIn={() => { setAuthDialog(true); window.scrollTo(0, 0); requestAnimationFrame(() => main.current?.focus()); }}
              respond={item => { go('sell'); setSelectedOpportunity(item); }} />
            {user && <CopyAction copyId="messages-configure-push" className="text-button" onClick={() => go('push')}><EditableCopy id="messages-configure-push" insideAction /></CopyAction>}
          </div>
          {user && requestConversation && !authDialog && <Chat key={requestConversation + user.id} requestId={requestConversation}
            onClose={() => setRequestConversation(undefined)} />}
          {authDialog && <><Breadcrumb trail={authTrail([homeCrumb, { label: 'Verkoopkansen' }])} />
            <Account rafflePromo={showRafflePromo} onUser={next => { setUser(next); setAuthDialog(false); }} /></>}
        </>}
        {page === 'notifications' && !matchListing && <section>
          <Breadcrumb trail={alertsTrail} />
          <h1><EditableCopy id="messages-title" /></h1>
          <div className={user ? "alert-tabs alert-tabs-with-modules site-layout-messages-tabs" : "alert-tabs site-layout-messages-tabs"} aria-label={t("Berichten")}>
            <LayoutHandle region="messages-tabs" />
            {alertTabs.filter(tab => tab.id !== 'opportunities' && (user || tab.id !== 'module-notices')).map(({ id, copyId, Icon }) => <CopyAction copyId={copyId} key={id} type="button" aria-pressed={alertTab === id}
              onClick={() => setAlertTab(id)}><span className="inbox-tab-icon"><Icon aria-hidden />{badge(counts[id])}</span><EditableCopy id={copyId} insideAction /></CopyAction>)}
          </div>
          {alertTab === 'chats' && (user ? <ChatInbox key={user.id} open={setConversation} /> :
            <CopyAction copyId="messages-sign-in" className="secondary" onClick={() => go('profile')}><EditableCopy id="messages-sign-in" insideAction /></CopyAction>)}
          {alertTab === 'module-notices' && (user
            ? <ModuleNotices key={user.id} count={counts['module-notices'] ?? 0} openAdmin={() => go('admin-users', 'modules')} />
            : <button className="secondary" onClick={() => go('profile')}>Log in om modulemeldingen te bekijken</button>)}
          {alertTab === 'matches' && <Notifications userId={user?.id} signIn={() => go('profile')} openListing={id => {
            setMatchListing({ id, kind: 'listing' });
            window.scrollTo(0, 0);
          }} />}

        </section>}
        {page === 'profile-edit' && (appearanceEntry) && loaded && !user && <Account rafflePromo={showRafflePromo} onUser={next => setUser(next)} />}
        {page === 'profile-edit' && user && <>
          <Breadcrumb trail={[homeCrumb, profileCrumb, { label: 'Profiel bewerken' }]} />
          {profileError && <p className="error" role="alert">{profileError}</p>}
          {raffleReturn.current==='profile-edit' && <button className="text-button back" onClick={()=>go('kerstloting')}>Terug naar Kerstloting</button>}
          <ProfileSettings focusName={officialNameEntry} startAppearance={appearanceEntry || raffleReturn.current==='profile-edit'}
            onAppearanceBack={raffleReturn.current==='profile-edit' ? ()=>go('kerstloting') : undefined} profile={profile ?? { name: user.name, username: '', district: '' }} email={user.email}
            onSave={details => { setProfile(details); setUser(current => current ? { ...current, name: details.name } : current); setProfileError(''); }} />
        </>}
        {page === 'push' && loaded && !user && <><Breadcrumb trail={[homeCrumb, { label: 'Notificaties' }]} />
          <p>Log in om pushmeldingen op dit apparaat in te schakelen.</p>
          <Account rafflePromo={showRafflePromo} onUser={next => setUser(next)} /></>}
        {page === 'push' && user && <>
          <Breadcrumb trail={[homeCrumb, profileCrumb, { label: 'Notificaties' }]} />
          {android ? <><AndroidAlerts owner={user.id}/><NotificationEmailSettings /></> : <PushSettings />}
        </>}
        {page === 'admin-users' && loaded && !user && <Account rafflePromo={showRafflePromo} onUser={next => setUser(next)} />}
        {page === 'admin-users' && user && !canManage && (profile
          ? <p role="alert">Je hebt geen toegang tot het beheerdashboard.</p>
          : profileError ? <p role="alert">{profileError}</p> : <p role="status">Toegang controleren…</p>)}
        {page === 'admin-users' && canManage && <>
          <Breadcrumb trail={[homeCrumb, profileCrumb, { label: 'Beheerdashboard' }]} />
          <AdminDashboard key={adminEntry.revision} initialSection={adminEntry.section} registrationId={adminEntry.registrationId}
            unreadRegistrations={counts.registrations ?? 0} openProfile={() => go('profile')} openModeration={() => go('moderation')}
            campaign={<><RaffleAdminLink open={() => go('kerstloting-beheer')} />{!preview && <ReferralAdmin />}</>} />
        </>}
        {page === 'moderation' && user && <>
          <Breadcrumb trail={[homeCrumb, profileCrumb, { label: 'Moderatie' }]} />
          <Moderation />
        </>}
        {page === 'referrals' && <>
          <Breadcrumb trail={[homeCrumb, { label: 'Mijn uitnodigingen' }]} />
          <h1>Mijn uitnodigingen</h1>
          {!loaded ? <p role="status">{t('Even wachten…')}</p> : user
            ? <ReferralPanel key={user.id} email={user.email} emailVerified={user.emailVerified===true} />
            : <><p>Log in om je persoonlijke uitnodigingscode en link te bekijken.</p>
              <Account rafflePromo={false} onUser={next => { setUser(next); setSessionError(''); }} /></>}
        </>}
        {page === 'profile' && <>
          {verifyEmailEntry && loaded && (user
            ? user.emailVerified
              ? <p className="slot-panel" role="status">Je e-mailadres is bevestigd.</p>
              : <EmailConfirmation key={user.id} email={user.email}
                done={() => setUser(current => current?.id === user.id ? { ...current, emailVerified: true } : current)} />
            : <p className="slot-panel">Log in om je e-mailadres te bevestigen.</p>)}
          {!loaded ? <p role="status">{t("Profiel laden…")}</p> : user ? (
            profile?.username
              ? <PublicMarketplaceProfile key={profile.username} username={profile.username} ownUsername={profile.username}
                userId={user.id} accountEmail={user.email} emailVerified={user.emailVerified} ownerActions={profileManagement} ownerToolsInitiallyOpen={pushView === 'account'}
                ownerCatalog={{ kind: profileCatalogKind, select: setProfileCatalogKind,
                  add: kind => { go('sell'); setProfileSellKind(kind); setProfileCatalogKind(kind); },
                  publishItem: item => { go('sell'); setProfileSellKind('products'); setPosPublishItem(item); },
                  editListing: id => { openOwnListing(id); setMineEdit(true); } }}
                editProfile={() => go('profile-edit')} openAdmin={canManage ? () => go('admin-users') : undefined} openListing={item => openOwnListing(item.id)} />
              : <><h1>{t("Profiel")}</h1>{profileError ? <p className="error" role="alert">{profileError}</p> :
                  <p role="status">Openbaar profiel laden…</p>}
                  <CopyAction copyId="profile-edit" className="secondary" type="button" onClick={() => go('profile-edit')}><EditableCopy id="profile-edit" insideAction /></CopyAction>
                  <ProfileMore key={user.id} initiallyOpen={pushView === 'account'}>{profileManagement()}</ProfileMore></>
          ) : <Account rafflePromo={showRafflePromo} startRegister={profileRegister} onUser={next => { setUser(next); setSessionError(''); }} />}
        </>}
      </div>
    </main>
    {showRafflePoster && <RaffleWelcome preview={preview} onDone={action => {
      setOfferRafflePoster(false);
      setWelcomeDismissed(true);
      if (action === 'open') go('kerstloting');
    }} />}
    {showAccountWelcome && <AccountWelcome onDone={finishAccountWelcome} />}
    {showOpportunityWelcome &&
      <OpportunityWelcome digest={dailyDigest} onShown={dismissOpportunityWelcome} onOpen={openWelcomeOpportunities} />}
    {user && !preview && <><AdultConfirmation key={user.id} /><FeniIntro key={user.id} owner={user.id}/></>}
    {!publicUsername && <nav className="bottom" aria-label="Hoofdnavigatie"><div className="tab-track" style={{ '--active-tab': tabs.findIndex(tab => tab.page === active) } as CSSProperties}>{tabs.map(({ page, copyId, Icon }) => <CopyAction key={page} copyId={copyId} type="button" aria-current={active === page ? 'page' : undefined} onClick={() => page === 'notifications' ? openAlerts() : go(page)}>
      <span className="tab-icon"><Icon aria-hidden />{page==='notifications'&&badge((counts.chats ?? 0) + (counts['module-notices'] ?? 0) + (counts.raffle ?? 0))}</span><EditableCopy id={copyId} insideAction />
    </CopyAction>)}<Feni onCounts={setCounts} key={user?.id ?? 'guest'} userId={user?.id}
      open={openAlerts} openRegistrations={id => go('admin-users', 'registrations', id)}
      intro={!android && !offline && <HomeExplainer />} openModules={() => go('admin-users', 'modules')} openRaffle={()=>go('kerstloting')} openOrder={openOrderNotice} moderator={page === 'moderation'} /></div></nav>}
  </SiteCopyProvider>;
}

const previewMode = new URLSearchParams(location.search).get('preview');
const adminDemo = previewMode === 'beheer' && onRafflePath();
let accountDemo = previewMode === '1' && onRafflePath();
try { accountDemo ||= sessionStorage.getItem('sukufeni:raffle-preview') === '1'; } catch { /* Storage is optional. */ }

const root = createRoot(document.getElementById('root')!);
let renderRevision = 0;

function StartupReady() {
  useEffect(() => {
    const screen = document.getElementById('startup');
    if (!screen) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    screen.classList.add('is-leaving');
    const remove = setTimeout(() => screen.remove(), reduced ? 0 : 220);
    return () => clearTimeout(remove);
  }, []);
  return null;
}

function renderPage(page: ReactNode) {
  const revision = ++renderRevision;
  const screen = document.getElementById('startup');
  const render = () => {
    if (revision === renderRevision) root.render(<><StartupReady />{page}</>);
  };
  if (screen && screen.dataset.ready !== 'true') screen.addEventListener('startup-ready', render, { once: true });
  else render();
}

function renderApp(preview = false, exampleProfile = false) {
  renderPage(<StrictMode><LocaleProvider><PricingProvider><App preview={preview} exampleProfile={exampleProfile} /></PricingProvider></LocaleProvider></StrictMode>);
}

if (adminDemo) {
  renderPage(<StrictMode><LocaleProvider>
    <Suspense fallback={<main>Preview laden…</main>}><RafflePreview /></Suspense>
  </LocaleProvider></StrictMode>);
} else if (accountDemo) {
  renderPage(<main>Preview laden…</main>);
  void call<{ allowed: boolean; mediaReady: boolean }>('raffle-preview').then(async result => {
    if (!result.allowed) throw new Error('Dit is geen preview-omgeving.');
    const { startRaffleAppPreview } = await import('./raffle-app-preview');
    const start = new URLSearchParams(location.search).get('start');
    const exampleProfile = start === 'robby';
    startRaffleAppPreview(result.mediaReady,exampleProfile);
    try { sessionStorage.setItem('sukufeni:raffle-preview','1'); } catch { /* Storage is optional. */ }
    if (start === 'home' || exampleProfile) history.replaceState(null,'','/');
    renderApp(true,exampleProfile);
  }).catch(() => renderPage(<main><h1>Preview niet beschikbaar</h1><a href="https://www.sukufeni.com/">Naar SukuFeni</a></main>));
} else {
  rememberReferral(new URL(location.href));
  renderApp();
  if (import.meta.env.PROD) registerWebWorker()?.catch(() => {});
}
