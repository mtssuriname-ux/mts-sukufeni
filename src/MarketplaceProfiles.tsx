import { CopyAction, EditableCopy, LayoutHandle, useCopyText } from './SiteCopyEditor';
import { ListingViewedCount, StorefrontTraffic, type TrafficTotals } from './VisitorCounts';
import { useSiteTraffic } from './siteTraffic';
import { ListView, useListView, type ListViewMode } from './ListView';
import { useT } from './Locale';
import { SellerModuleSheet, SellerModuleShortcuts, SellerProfileActions, useSellerModuleAccess } from './SellerProfileActions';
import type { PosPublishItem } from './pos';
import type { SellerModule } from './sellerModules';
import { DisplayPrice } from './Pricing';
import { ListingCategoryBadge, storefrontCategoryTone } from './ListingCategoryBadge';
import { StorefrontCategories } from './StorefrontCategories';
import { ProfileCover, ProfileImage, profilePhotoUrl } from './ProfileAppearance';
import { Building2, ChevronDown, ChevronRight, Globe2, MessageCircle, Pencil, Phone, Search, Share2, ShieldCheck, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useState, type ReactNode, type Ref } from 'react';
import { conditions, type Listing } from './catalog';
import { Chat } from './Chat';
import { call, errorText } from './client';
import { listingPhoto } from './Discovery';
import { listingLink } from './listingLink';
import { profilePublicUrl } from './profileShare';
import { ProfileShareDialog } from './ProfileShareDialog';
import { EmailConfirmation } from './Verification';
import type { RefreshRequest } from './ScreenRefresh';
import { refreshSignal } from './refreshSignal';
import { businessWhatsAppNumber, publicProfilePath, type BusinessInfo, type CatalogKind, type ProfileAppearanceData, type SearchType, type StorefrontCategory } from './marketplace';

const tabCopy = { all: 'catalog-all', products: 'catalog-products', services: 'catalog-services', businesses: 'catalog-businesses' } as const;

type CatalogCounts = Record<CatalogKind, number>;

export function MarketplaceTabs({ value, onChange, directory = false, counts }: {
  value: SearchType; onChange: (value: SearchType) => void; directory?: boolean; counts?: CatalogCounts;
}) {
  const types: SearchType[] = directory ? ['all', 'products', 'services', 'businesses'] : ['products', 'services'];
  const region = directory ? 'search-tabs' : 'store-tabs';
  return <div className={'market-tabs site-layout-' + region} role="group" aria-label="Soort resultaat">
    <LayoutHandle region={region} />
    {types.map(type => <CopyAction key={type} copyId={tabCopy[type]} type="button" aria-pressed={value === type}
      onClick={() => onChange(type)}><EditableCopy id={tabCopy[type]} insideAction />
      {counts && (type === 'products' || type === 'services') && <span className="catalog-count">{counts[type]}</span>}
    </CopyAction>)}
  </div>;
}

export function AccountType({ business, onChange }: { business: boolean; onChange: (value: boolean) => void }) {
  const t = useT();
  return <div className="market-account-type">
    <strong>{t("Hoe gebruik je SukuFeni?")}</strong>
    <div className="market-tabs" role="group" aria-label="Accounttype">
      <button type="button" aria-pressed={!business} onClick={() => onChange(false)}>{t("Particulier")}</button>
      <button type="button" aria-pressed={business} onClick={() => onChange(true)}>{t("Ondernemer / professional")}</button>
    </div>
  </div>;
}

export function BusinessFields({ value, onChange, confirmed, onConfirm }: {
  value: BusinessInfo; onChange: (value: BusinessInfo) => void; confirmed: boolean; onConfirm: (value: boolean) => void;
}) {
  const t = useT();
  return <>
    <p className="market-public-notice"><Globe2 aria-hidden /> Iedereen kan deze gegevens zien op je profiel, ook zonder account.</p>
    <label>{t("Bedrijfsnaam")}<input autoComplete="organization" maxLength={80} minLength={2} required
      value={value.business_name} onChange={e => onChange({ ...value, business_name: e.target.value })} /></label>
    <label><span>Zakelijk contactnummer <small>optioneel</small></span><input type="tel" autoComplete="tel" maxLength={24}
      value={value.phone} onChange={e => onChange({ ...value, phone: e.target.value, whatsapp_enabled: false })} /></label>
    {businessWhatsAppNumber(value.phone) && <label className="checkbox market-confirm">
      <input type="checkbox" checked={!!value.whatsapp_enabled} onChange={e => onChange({ ...value, whatsapp_enabled: e.target.checked })} />
      Toon WhatsApp voor dit zakelijke nummer
    </label>}
    <label><span>Facebookpagina <small>optioneel</small></span><input inputMode="url" maxLength={300}
      placeholder="facebook.com/…" value={value.facebook} onChange={e => onChange({ ...value, facebook: e.target.value })} /></label>
    <label><span>Website <small>optioneel</small></span><input inputMode="url" autoComplete="url" maxLength={300}
      placeholder="https://…" value={value.website} onChange={e => onChange({ ...value, website: e.target.value })} /></label>
    <label className="checkbox market-confirm"><input type="checkbox" required checked={confirmed} onChange={e => onConfirm(e.target.checked)} />
      Ik ga akkoord dat SukuFeni deze bedrijfsgegevens openbaar toont.
    </label>
  </>;
}

export function ListingRow({ item, open, buttonRef }: { item: Listing; open?: () => void; buttonRef?: Ref<HTMLButtonElement> }) {
  const t = useT();
  const content = <>
    <img src={listingPhoto(item)} alt="" loading="lazy" />
    <span className="market-row-text"><strong>{item.title}</strong><ListingCategoryBadge item={item} /><small>{[
      item.category === 'Diensten' ? item.seller_name && (item.seller_name.startsWith('lid-') ? item.seller_name : '@' + item.seller_name) : null,
      item.district, item.category !== 'Diensten' && t(item.condition),
    ].filter(Boolean).join(' · ')}</small><b><DisplayPrice item={item} /></b>
    <ListingViewedCount item={item} />
    {item.demo && <small className="fixture-label">Voorbeeld</small>}</span>
    <ChevronRight aria-hidden />
  </>;
  return open ? <button type="button" className="market-row" ref={buttonRef} onClick={open}>{content}</button>
    : <a className="market-row" href={listingLink(item.id)}>{content}</a>;
}

type DirectoryEntry = {
  username: string; business_name: string; district?: string; specialties?: string;
  avatar?: boolean; avatar_revision?: number;
};
type ResultPage<T> = { items: T[]; next: string | null };

function useMarketPage<T, R extends ResultPage<T>>(action: string, params: Record<string, string>, key: string, refresh?: RefreshRequest) {
  const [result, setResult] = useState<{ key: string; data: R }>();
  const [after, setAfter] = useState<{ key: string; cursor: string; refresh?: RefreshRequest }>();
  const [error, setError] = useState<{ key: string; message: string }>();
  const [attempt, setAttempt] = useState(0);
  const cursor = after?.key === key && after.refresh === refresh ? after.cursor : undefined;
  useEffect(() => { setAfter(previous => previous?.key === key ? previous : undefined); }, [key]);
  useEffect(() => {
    const controller = new AbortController();
    const pulling = refresh?.pending() ? refresh : undefined;
    const signal = pulling ? refreshSignal(controller.signal, pulling.signal) : controller.signal;
    setError(undefined);
    call<R>(action, { signal, cache: pulling ? 'no-store' : undefined }, { ...params, ...(cursor && { after: cursor }) })
      .then(data => {
        if (controller.signal.aborted) return;
        setResult(current => ({ key, data: { ...data, items: cursor && current?.key === key
          ? [...current.data.items, ...data.items] : data.items } }));
        pulling?.finish(navigator.onLine);
      })
      .catch(reason => {
        if (controller.signal.aborted) return;
        if (!pulling?.signal.aborted) setError({ key, message: errorText(reason) });
        pulling?.finish(false);
      });
    return () => controller.abort();
    // The key encodes every search parameter.
  }, [action, key, cursor, attempt, refresh]);
  const data = result?.key === key ? result.data : undefined;
  const message = error?.key === key ? error.message : undefined;
  return { data, previous: result?.data, message, retry: () => setAttempt(count => count + 1),
    loadingMore: !!cursor && cursor === data?.next,
    more: () => { if (data?.next) setAfter({ key, cursor: data.next, refresh }); },
  };
}

export function BusinessDirectory({ q, district, layout, refresh }: { q: string; district: string; layout: ListViewMode; refresh?: RefreshRequest }) {
  const t = useT();
  const { data, message, more, loadingMore, retry } = useMarketPage<DirectoryEntry, ResultPage<DirectoryEntry>>(
    'business-directory', { q, district }, JSON.stringify([q, district]), refresh);
  return <section aria-label={t("Bedrijven")}>
    {message && <><p className="error" role="alert">{message}</p><button className="secondary" onClick={retry}>{t("Probeer opnieuw")}</button></>}
    {!data && !message && <p role="status">{t("Bedrijven laden…")}</p>}
    {data?.items.length === 0 && <p className="empty">{t("Geen bedrijven gevonden.")}</p>}
    {data && <div className="market-results site-layout-search-results list-view-collection" data-list-view={layout}><LayoutHandle region="search-results" />{data.items.map(company => {
      const logo = company.avatar ? profilePhotoUrl(company.username, 'avatar', company.avatar_revision ?? 0) : undefined;
      return <a className="market-row" key={company.username} href={publicProfilePath(company.username)} data-public-profile>
        <span className="market-tile">
          <Building2 aria-hidden />
          {logo && <ProfileImage key={logo} src={logo} className="market-business-logo" label="Bedrijfslogo" />}
        </span>
        <span className="market-row-text"><strong>{company.business_name}</strong>
          <small>{[company.specialties, company.district].filter(Boolean).join(' · ') || '@' + company.username}</small></span>
        <ChevronRight aria-hidden />
      </a>;
    })}</div>}
    {data?.next && !message && <button className="secondary market-more" onClick={more} disabled={loadingMore}>
      {loadingMore ? 'Bedrijven laden…' : 'Meer bedrijven'}
    </button>}
  </section>;
}

type ProfileResult = ResultPage<Listing> & {
  shopTraffic?: TrafficTotals | null;
  username: string; district?: string; business?: BusinessInfo; contact_listing?: string; appearance?: ProfileAppearanceData; total: number; counts?: CatalogCounts; serviceCategories?: StorefrontCategory[]; sellerIntakeLimited?: boolean };

function WhatsAppIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2a9.8 9.8 0 0 0-8.5 14.7L2 22l5.5-1.4A9.8 9.8 0 1 0 12 2Zm0 17.8a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 19.8Zm4.4-5.9c-.2-.1-1.4-.7-1.7-.8-.3-.1-.4-.1-.6.2l-.8.9c-.1.2-.3.2-.5.1-1.4-.6-2.5-1.5-3.2-2.8-.2-.3.2-.5.6-1 .1-.2.1-.4 0-.6l-.7-1.7c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4 0-.6.3-.2.2-.8.8-.8 2s.9 2.3 1 2.5c.1.2 1.8 2.7 4.3 3.8 1.6.7 2.2.7 3 .5.5-.1 1.4-.6 1.6-1.1.2-.6.2-1.1.1-1.2l-.6-.4Z" />
  </svg>;
}

function FacebookIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
    <path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.6 4.5-4.6 1.3 0 2.6.2 2.6.2v3h-1.5c-1.5 0-1.9.9-1.9 1.9V12H17l-.5 3.5h-2.8v8.4A12 12 0 0 0 24 12Z" />
  </svg>;
}

export function PublicMarketplaceProfile({ username, ownUsername, userId, accountEmail, emailVerified, signIn, registerSeller, openListing, ownerActions, ownerToolsInitiallyOpen = false, editProfile, openAdmin, ownerCatalog, recordPublicShop }: {
  username: string; ownUsername?: string; userId?: string; signIn?: () => void; registerSeller?: () => void; openListing: (listing: Listing) => void; ownerActions?: (sellerTools: ReactNode) => ReactNode; editProfile?: () => void; openAdmin?: () => void;
  accountEmail?: string; emailVerified?: boolean;
  recordPublicShop?: boolean; ownerToolsInitiallyOpen?: boolean;
  ownerCatalog?: { kind?: CatalogKind; select: (kind: CatalogKind) => void; add: (kind: CatalogKind) => void; publishItem?: (item: PosPublishItem) => void; editListing?: (id: string) => void };
}) {
  const t = useT();
  const [localKind, setLocalKind] = useState<CatalogKind>();
  const [catalogSearch, setCatalogSearch] = useState({ products: '', services: '' });
  const [debouncedSearch, setDebouncedSearch] = useState({ products: '', services: '' });
  const [condition, setCondition] = useState('');
  const [serviceCategory, setServiceCategory] = useState('');
  const [managingCategories, setManagingCategories] = useState(false);
  const [openModule, setOpenModule] = useState<SellerModule>();
  const [showOwnerTools, setShowOwnerTools] = useState(ownerToolsInitiallyOpen);
  const ownerToolsId = useId();
  const [categoryRevision, setCategoryRevision] = useState(0);
  const editProfileLabel = useCopyText('profile-edit');
  const ownsProfile = !!userId && ownUsername === username;
  const managing = ownsProfile && !!ownerCatalog;
  const selection = ownerCatalog?.kind ?? localKind;
  const kind = selection ?? 'products';
  const services = kind === 'services';
  const query = catalogSearch[kind];
  const filters = { username, kind, q: debouncedSearch[kind].trim(), condition: services ? '' : condition,
    serviceCategory: services ? serviceCategory : '', ...(managing && { ownerTraffic: '1' }) };
  const filtered = !!(filters.q || filters.condition || filters.serviceCategory);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(catalogSearch), 220);
    return () => window.clearTimeout(timer);
  }, [catalogSearch]);

  function search(value: string) {
    setCatalogSearch(current => ({ ...current, [kind]: value }));
    if (!value) setDebouncedSearch(current => ({ ...current, [kind]: '' }));
  }

  const setKind = (type: SearchType) => {
    if (type === 'products' || type === 'services') (ownerCatalog?.select ?? setLocalKind)(type);
  };
  const [contact, setContact] = useState<string>();
  const [sharing, setSharing] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState(false);
  const { data: result, previous, message, more, loadingMore, retry } = useMarketPage<Listing, ProfileResult>(
    'public-profile', filters, JSON.stringify([filters, categoryRevision]));
  const header = result ?? previous;
  const preferServices = !selection && result?.counts?.products === 0 && result.counts.services > 0;
  const selectKind = ownerCatalog?.select ?? setLocalKind;
  const catalogView = useListView('storefront', 'grid');
  useLayoutEffect(() => {
    if (preferServices) selectKind('services');
  }, [preferServices, selectKind]);
  // Keep the profile visible while the first page of services loads.
  const data = preferServices ? undefined : result;
  const business = header?.business;
  const moduleAccess = useSellerModuleAccess(managing && business ? userId : undefined);
  const whatsapp = business?.whatsapp_enabled ? businessWhatsAppNumber(business.phone) : '';
  useSiteTraffic(recordPublicShop && header && !ownsProfile ? 'shop:' + username : null, username);
  const name = business?.business_name ?? username;
  const publicUrl = profilePublicUrl(username);

  function share() {
    if (ownsProfile && !emailVerified) {
      setConfirmEmail(true);
      return;
    }
    setSharing(true);
  }

  const searchProducts = useCopyText('store-search-products');
  const searchServices = useCopyText('store-search-services');
  const catalogFilters = <>
    <div className="storefront-search">
      <Search aria-hidden />
      <input type="search" aria-label={services ? searchServices : searchProducts}
        placeholder={services ? searchServices : searchProducts}
        maxLength={100} value={query} onChange={event => search(event.target.value)} />
      {query && <button type="button" aria-label="Wis zoekterm" onClick={() => search('')}><X aria-hidden /></button>}
    </div>
    <div className="storefront-filter-tabs" role="group" aria-label={services ? 'Dienstcategorieën' : 'Staat van producten'}>
      <CopyAction copyId="store-all" type="button" aria-pressed={!(services ? serviceCategory : condition)}
        onClick={() => (services ? setServiceCategory : setCondition)('')}><EditableCopy id="store-all" insideAction /></CopyAction>
      {(services ? header?.serviceCategories ?? [] : conditions.map(value => ({ id: value, name: value }))).map(tab =>
        <button key={tab.id} type="button" aria-pressed={tab.id === (services ? serviceCategory : condition)}
          data-category-tone={services ? storefrontCategoryTone(tab.id) : undefined}
          onClick={() => (services ? setServiceCategory : setCondition)(tab.id)}>{services ? tab.name : t(tab.name)}</button>)}
    </div>
  </>;

  return <section className={'market-public-profile' + (managing ? ' owner-storefront' : ' shared-storefront')} data-guide={managing ? 'profile' : 'public-profile'}>
    {!header && message ? <><h1>{t("Profiel")}</h1><p className="error" role="alert">{message}</p><button className="secondary" onClick={retry}>{t("Probeer opnieuw")}</button></> :
    !header ? <p role="status">{t("Profiel laden…")}</p> : <>
      <ProfileCover name={name} company={!!business} expandable
        avatar={header.appearance?.avatar ? profilePhotoUrl(username, 'avatar', header.appearance.revision) : undefined}
        cover={header.appearance?.cover ? profilePhotoUrl(username, 'cover', header.appearance.revision) : undefined}
        action={<CopyAction copyId="store-share" type="button" className="secondary profile-share" aria-label={t(business ? 'Winkel delen' : 'Profiel delen')}
            onClick={share}><Share2 aria-hidden /> <EditableCopy id="store-share" insideAction /></CopyAction>} />
      <div className="profile-storefront-identity">
        <div className="profile-identity-heading">
          <h1>{name}</h1>
          {managing && editProfile && <CopyAction copyId="profile-edit" type="button" editWhole
            className="secondary profile-icon-button profile-identity-edit" title={editProfileLabel} labelSuffix="" onClick={editProfile}>
            <Pencil aria-hidden />
          </CopyAction>}
        </div>
        {header.district && <small>{header.district}</small>}
        {(!managing || emailVerified) && <small className="profile-public-url">{publicUrl.replace(/^https:\/\/(?:www\.)?/, '')}</small>}
        {header.appearance?.bio && <p>{header.appearance.bio}</p>}
      </div>
      {managing && <div className="profile-view-actions" role="group" aria-label="Profielacties">
        <a className="secondary view-public-profile" href={publicProfilePath(username)} data-public-profile>Openbaar profiel</a>
        {openAdmin && <button className="primary profile-admin-switch" type="button" onClick={openAdmin}><ShieldCheck size={18} aria-hidden /> Beheer</button>}
        <SellerModuleShortcuts requests={moduleAccess.requests} open={setOpenModule} />
        {ownerActions && <CopyAction copyId="profile-more" type="button" className="secondary owner-profile-more-toggle"
          aria-expanded={showOwnerTools} aria-controls={ownerToolsId} onClick={() => setShowOwnerTools(value => !value)}>
          <EditableCopy id="profile-more" insideAction /> <ChevronDown aria-hidden />
        </CopyAction>}
      </div>}
      {managing && ownerCatalog && userId && ownerActions && <div id={ownerToolsId} className="owner-profile-more site-layout-profile-sections" hidden={!showOwnerTools}>
        {showOwnerTools && <>
          <LayoutHandle region="profile-sections" />
          {ownerActions(<div className="profile-owner-tools">
            {editProfile && <CopyAction copyId="profile-edit" type="button" className="secondary profile-pencil" onClick={editProfile}>
              <Pencil size={17} aria-hidden /><EditableCopy id="profile-edit" insideAction />
            </CopyAction>}
            <SellerProfileActions business={!!business} access={moduleAccess} openModule={setOpenModule} add={ownerCatalog.add} />
            {business && <CopyAction copyId="store-manage-categories" type="button" className="secondary storefront-category-manage"
              onClick={() => setManagingCategories(true)}><EditableCopy id="store-manage-categories" insideAction /></CopyAction>}
          </div>)}
        </>}
      </div>}
      {header.contact_listing && ownUsername !== username && <CopyAction copyId="store-message" type="button" className="primary profile-storefront-message"
        onClick={() => { setContact(header.contact_listing); if (!userId) signIn?.(); }}>
        <MessageCircle aria-hidden /> <EditableCopy id="store-message" insideAction />
      </CopyAction>}
      {business && (business.phone || business.website || business.facebook) && <div className="profile-contact-buttons site-layout-store-contact" aria-label="Zakelijk contact">
        <LayoutHandle region="store-contact" />
        {business.phone && <a className="secondary profile-icon-button" href={'tel:' + business.phone.replace(/[^+\d]/g, '')}
          aria-label={'Bellen ' + business.phone} title="Bellen"><Phone aria-hidden /> <span>{business.phone}</span></a>}
        {whatsapp && <a className="secondary profile-icon-button" href={'https://wa.me/' + whatsapp} target="_blank"
          rel="noopener noreferrer" aria-label="WhatsApp" title="WhatsApp"><WhatsAppIcon /> <span>WhatsApp</span></a>}
        {business.facebook && <a className="secondary profile-icon-button" href={business.facebook} target="_blank"
          rel="noopener noreferrer" aria-label="Facebook" title="Facebook"><FacebookIcon /> <span>Facebook</span></a>}
        {business.website && <a className="secondary profile-icon-button" href={business.website} target="_blank"
          rel="noopener noreferrer" aria-label="Website" title="Website"><Globe2 aria-hidden /> <span>Website</span></a>}
      </div>}
      {confirmEmail && ownsProfile && !emailVerified && accountEmail &&
        <EmailConfirmation email={accountEmail} done={() => { setConfirmEmail(false); setSharing(true); }} />}
      {(sharing || (confirmEmail && emailVerified)) && <ProfileShareDialog username={username} name={name} company={!!business}
        showInvitation={ownsProfile && emailVerified === true} bio={header.appearance?.bio} revision={header.appearance?.avatar || header.appearance?.cover ? header.appearance.revision : undefined}
        close={() => { setSharing(false); setConfirmEmail(false); }} />}
    </>}
    {managing && header?.shopTraffic && <StorefrontTraffic business={!!business} traffic={header.shopTraffic} />}
    {header && <><div className="profile-storefront-tabs">
      <MarketplaceTabs value={kind} counts={header.counts} onChange={setKind} />
      <ListView view={catalogView} />
    </div>
    <div className="seller-catalog-filters">{catalogFilters}</div>
    {data && (filtered || !header.counts) && <p className="storefront-result-count" role="status">{data.total ?? data.items.length} {services
      ? (data.total ?? data.items.length) === 1 ? 'dienst' : 'diensten'
      : (data.total ?? data.items.length) === 1 ? 'product' : 'producten'}</p>}
    </>}
    {header && !data && !message && <p role="status">{t("Advertenties laden…")}</p>}
    {data?.items.length === 0 && <p className="empty"><EditableCopy id={filtered ? 'store-empty-filtered' : services ? 'store-empty-services' : 'store-empty-products'} /></p>}
    {data && <div className="profile-catalog-grid site-layout-store-cards" data-list-view={catalogView.mode}><LayoutHandle region="store-cards" />{data.items.map(item => <button className="profile-catalog-item"
      key={item.id} type="button" onClick={() => openListing(item)}>
      <img src={listingPhoto(item)} alt="" loading="lazy" />
      <span><strong>{item.title}</strong><ListingCategoryBadge item={item}
        storefront={data.serviceCategories?.find(category => category.id === item.storefront_category_id)} />
      <span className="storefront-item-meta"><b><DisplayPrice item={item} /></b>
        {!services && <small>{t(item.condition)}</small>}</span>
        {typeof item.pickup_available === 'number' && <small>{item.pickup_available > 0 ? item.pickup_available + ' beschikbaar voor afhalen' : 'Uitverkocht'}</small>}{managing && <ListingViewedCount item={item} />}</span>
    </button>)}</div>}
    {header && message && <><p role="alert" className="error">{message}</p><button className="secondary" onClick={retry}>{t("Probeer opnieuw")}</button></>}
    {data?.next && !message && <CopyAction copyId="store-more" className="secondary market-more" onClick={more} disabled={loadingMore}>
      {loadingMore ? t('Advertenties laden…') : <EditableCopy id="store-more" insideAction />}
    </CopyAction>}
    {data && !userId && registerSeller && <footer className="shared-storefront-footer">
      <CopyAction copyId="store-register" type="button" className="text-button" onClick={registerSeller}><EditableCopy id="store-register" insideAction /></CopyAction>
    </footer>}
    {managing && business && userId && openModule && <SellerModuleSheet module={openModule} requests={moduleAccess.requests}
      ownerId={userId} businessName={business.business_name} publishItem={ownerCatalog?.publishItem} editListing={ownerCatalog?.editListing} close={() => setOpenModule(undefined)} />}
    {managing && managingCategories && <StorefrontCategories close={() => setManagingCategories(false)}
      onChange={() => setCategoryRevision(value => value + 1)} />}
    {contact && userId && <Chat listingId={contact} sellerName={name} onClose={() => setContact(undefined)} />}
  </section>;
}
