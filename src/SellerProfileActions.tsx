import type { PosPublishItem } from './pos';
import { CopyAction, EditableCopy, LayoutHandle } from './SiteCopyEditor';
import type { CopyKey } from './siteCopy';
import { useT } from './Locale';
import { ArrowUp, ChevronRight, Grid2X2Plus, Package, Plus, Store, ShoppingBag, Users, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { call, errorText, post } from './client';
import { Guide } from './Guide';
import { SellerPos } from './SellerPos';
import { type CatalogKind } from './marketplace';
import { moduleStatusLabels, sellerModules, type ModuleRequests, type SellerModule } from './sellerModules';
import { SlotPanel, useSellerSlots } from './Slots';

type Sheet = 'profile-listing-type' | 'seller-upgrade' | 'seller-modules' | 'seller-pos';
const moduleIcons = { customers: Users, inventory: Package, orders: ShoppingBag };
const moduleKeys = ['customers', 'inventory', 'orders'] as const;

type ModulePanelProps = { ownerId: string; businessName: string; publishItem?: (item: PosPublishItem) => void; editListing?: (id: string) => void };
const modulePanels: Partial<Record<SellerModule, { topic: Sheet; title: CopyKey; Panel: ComponentType<ModulePanelProps> }>> = {
  inventory: { topic: 'seller-pos', title: 'profile-pos', Panel: SellerPos },
};

function moduleCanOpen(module: SellerModule, requests?: ModuleRequests) {
  return !!modulePanels[module] && requests?.[module] === 'approved';
}

export function useSellerModuleAccess(ownerId?: string) {
  const [result, setResult] = useState<{ ownerId: string; requests?: ModuleRequests; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const activeLoad = useRef<AbortController>(null);
  useEffect(() => {
    if (!ownerId) return;
    function load() {
      activeLoad.current?.abort();
      const controller = new AbortController();
      activeLoad.current = controller;
      call<ModuleRequests>('seller-modules', { signal: controller.signal })
        .then(requests => {
          if (!controller.signal.aborted && ownerId) setResult({ ownerId, requests });
        }).catch(reason => {
          if (!controller.signal.aborted && ownerId) setResult(previous => ({ ownerId,
            requests: previous?.ownerId === ownerId ? previous.requests : undefined, error: errorText(reason) }));
        });
    }
    load();
    window.addEventListener('focus', load);
    window.addEventListener('seller-module-access-refresh', load);
    return () => {
      activeLoad.current?.abort();
      window.removeEventListener('focus', load);
      window.removeEventListener('seller-module-access-refresh', load);
    };
  }, [ownerId, attempt]);
  const current = result?.ownerId === ownerId ? result : undefined;
  return {
    requests: current?.requests, error: current?.error,
    retry: () => { setResult(undefined); setAttempt(value => value + 1); },
    submit: async (module: SellerModule) => {
      if (!ownerId) return;
      activeLoad.current?.abort();
      const requests = await call<ModuleRequests>('seller-modules', post({ module }));
      setResult({ ownerId, requests });
    },
  };
}
type ModuleAccess = ReturnType<typeof useSellerModuleAccess>;

export function SellerModuleShortcuts({ requests, open }: {
  requests?: ModuleRequests; open: (module: SellerModule) => void;
}) {
  const t = useT();
  return <>{moduleKeys.filter(module => moduleCanOpen(module, requests)).map(module => {
    const Icon = moduleIcons[module];
    return <button type="button" className="secondary seller-module-shortcut" key={module} aria-haspopup="dialog"
      onClick={() => open(module)}><Icon size={18} aria-hidden /> {t(sellerModules[module].label)}</button>;
  })}</>;
}

export function SellerModuleSheet({ ownerId, businessName, publishItem, editListing, module, requests, close }: ModulePanelProps & {
  module: SellerModule; requests?: ModuleRequests; close: () => void;
}) {
  const panel = modulePanels[module];
  if (!panel || !moduleCanOpen(module, requests)) return null;
  return <ProfileSheet topic={panel.topic} title={panel.title} close={close}>
    <panel.Panel ownerId={ownerId} businessName={businessName} publishItem={publishItem} editListing={editListing} />
  </ProfileSheet>;
}

function ProfileSheet({ topic, title, children, close }: { topic: Sheet; title: CopyKey; children: ReactNode; close: () => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className={'storefront-category-sheet seller-profile-sheet' + (topic === 'seller-pos' ? ' pos-sheet' : '')} data-guide={topic}
    aria-labelledby={heading} onClose={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="storefront-category-header">
      <h2 id={heading}><EditableCopy id={title} /></h2>
      <Guide screen={topic} />
      <button type="button" className="secondary storefront-category-close" aria-label={t("Sluiten")}
        onClick={() => dialog.current?.close()}><X aria-hidden /></button>
    </div>
    {children}
  </dialog>;
}

function ProfileActionRow({ icon: Icon, title, detail, copyId, onClick }: {
  icon: typeof Store; title?: string; detail: ReactNode; copyId?: CopyKey; onClick: () => void;
}) {
  const content = <>
    <span className="seller-profile-icon"><Icon aria-hidden /></span>
    <span><strong>{copyId ? <EditableCopy id={copyId} insideAction /> : title}</strong><small>{detail}</small></span>
    <ChevronRight aria-hidden />
  </>;
  return copyId ? <CopyAction copyId={copyId} type="button" className="seller-profile-row" onClick={onClick}>{content}</CopyAction>
    : <button type="button" className="seller-profile-row" onClick={onClick}>{content}</button>;
}

export function SellerProfileActions({ business, access, openModule, add }: {
  business: boolean; access: ModuleAccess; openModule: (module: SellerModule) => void; add: (kind: CatalogKind) => void;
}) {
  const [sheet, setSheet] = useState<Sheet>();
  const slots = useSellerSlots();
  const close = () => setSheet(undefined);
  return <div className="seller-profile-actions">
    <div className="seller-profile-primary site-layout-profile-actions"><LayoutHandle region="profile-actions" />
      <CopyAction copyId="profile-create" type="button" className="primary seller-profile-add" onClick={() => setSheet('profile-listing-type')}>
        <Plus aria-hidden /> <EditableCopy id="profile-create" insideAction />
      </CopyAction>
    </div>
    <div className="seller-profile-rows">
      <ProfileActionRow icon={ArrowUp} copyId="profile-upgrade" detail={slots.slots
        ? <>{slots.slots.used} <EditableCopy id="profile-slots-used" insideAction /> {slots.slots.capacity} <EditableCopy id="profile-slots-caption" insideAction /></>
        : <EditableCopy id="profile-upgrade-caption" insideAction />} onClick={() => setSheet('seller-upgrade')} />
      {business && <ProfileActionRow icon={Grid2X2Plus} copyId="profile-modules" detail={<EditableCopy id="profile-modules-caption" insideAction />}
        onClick={() => setSheet('seller-modules')} />}
    </div>
    {sheet === 'profile-listing-type' && <ProfileSheet topic={sheet} title="profile-create" close={close}>
      <div className="profile-listing-choices">
        <ProfileActionRow icon={Package} copyId="profile-choose-product" detail={<EditableCopy id="profile-choose-product-caption" insideAction />} onClick={() => { close(); add('products'); }} />
        <ProfileActionRow icon={Store} copyId="profile-choose-service" detail={<EditableCopy id="profile-choose-service-caption" insideAction />} onClick={() => { close(); add('services'); }} />
      </div>
    </ProfileSheet>}
    {sheet === 'seller-upgrade' && <ProfileSheet topic={sheet} title="profile-upgrade" close={close}>
      <SlotPanel {...slots} showStatus />
    </ProfileSheet>}
    {sheet === 'seller-modules' && <ProfileSheet topic={sheet} title="profile-modules" close={close}>
      <ModuleOptions access={access} openModule={module => { close(); openModule(module); }} />
    </ProfileSheet>}
  </div>;
}

function ModuleOptions({ access, openModule }: { access: ModuleAccess; openModule: (module: SellerModule) => void }) {
  const t = useT();
  const { requests, error: loadError } = access;
  const [choice, setChoice] = useState<SellerModule>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function request(module: SellerModule) {
    setBusy(true);
    setError('');
    try {
      await access.submit(module);
      window.dispatchEvent(new Event('baiseri-refresh'));
    }
    catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return <>
    {!requests && !loadError && <p role="status">Modules laden…</p>}
    {(error || loadError) && <p className="error" role="alert">{error || loadError}</p>}
    {!requests && loadError && <button type="button" className="secondary" onClick={access.retry}>{t("Probeer opnieuw")}</button>}
    {requests && !choice && <div className="seller-module-list">
      {moduleKeys.map(module => <ProfileActionRow key={module} icon={moduleIcons[module]} title={t(sellerModules[module].label)}
        detail={t(requests[module] ? moduleStatusLabels[requests[module]] : sellerModules[module].description)} onClick={() => { setError(''); setChoice(module); }} />)}
    </div>}
    {requests && choice && <div className="seller-module-detail">
      <h3>{t(sellerModules[choice].label)}</h3>
      <p>{t(sellerModules[choice].description)}</p>
      {choice === 'orders' && <p className="field-hint">Afhaalbestellingen zijn al beschikbaar via Voorraad &amp; kassa.</p>}
      {!modulePanels[choice] && <p className="field-hint">Deze module is in voorbereiding. Bij goedkeuring krijg je toegang zodra de module beschikbaar is.</p>}
      {moduleCanOpen(choice, requests)
        ? <button type="button" className="primary seller-pos-open" onClick={() => openModule(choice)}>Open {t(sellerModules[choice].label)}</button>
        : requests[choice] ? <p role="status">{t(moduleStatusLabels[requests[choice]])}</p> :
        <button type="button" className="primary seller-module-request" disabled={busy}
          onClick={() => void request(choice)}>{t(busy ? 'Versturen…' : 'Vraag module aan')}</button>}
      <button type="button" className="text-button" disabled={busy} onClick={() => { setError(''); setChoice(undefined); }}>
        {t("Terug naar modules")}
      </button>
    </div>}
  </>;
}
