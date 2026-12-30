import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X, MousePointer2, BookOpen } from 'lucide-react';
import source from '../FENI.md?raw';
import { Mascot, type FeniMood } from './Mascot';
import './guide.css';

const tips = [
  'Ik ben Feni! Bekijk wat mensen zoeken. Misschien heb jij het al in huis.',
  'Een foto bij daglicht laat de kleur van je spullen beter zien.',
  'Zet de maten erbij. Zo weten kopers meteen of het past.',
  'Goed bezig! Kijk eens welke spullen je al maanden niet gebruikt.',
  'Nog niks gevonden? Bewaar je zoekvraag en ik laat je weten als er een match is.',
];

const topics = source.split(/^## /m).slice(1).map(block => {
  const [heading, ...lines] = block.trim().split(/\r?\n/);
  const [, title, id] = heading.match(/^(.+) <!-- ([\w-]+) -->$/)!;
  return { id, title, steps: lines.map(line => line.replace(/^\d+\. /, '')) };
});

// Only point to visible controls. Never trigger a transaction or submit a form.
const targets: Record<string, string[]> = {
  home: ['.home-register', '.home-action.buy', '.home-action.sell', '.opportunities', '', '', '.currency-selector', '.intro-open', '.language-selector'],
  'category-browser': ['.market-category-shortcuts button', 'input[type=search]', '.market-layout-trigger', '.market-home-actions .opportunities'],
  'adult-confirmation': ['input[name=adult]', 'form .primary, .primary', 'form .secondary'],
  'opportunity-welcome': ['.opportunity-welcome-card, .opportunity-digest-list button', '.opportunity-welcome-all', '.opportunity-welcome-later'],
  'account-welcome': ['.welcome-register', '.welcome-login', '.welcome-browse'],
  'intro-video': ['.intro-player video', '.intro-fullscreen', '.intro-close'],
  'new-request': ['.request-offer input:not([type=checkbox])', '.request-offer button[type=submit]', ''],
  'admin-cme-rate': ['', '[data-guide=admin-cme-rate] input', '[data-guide=admin-cme-rate] button[type=submit]'],
  'admin-block': ['', '[data-guide=admin-block] input[name=pause]', '[data-guide=admin-block] button[type=submit]'],
  'referral-payment': ['', '[data-guide=referral-payment] input[name=reference]'],
  'app-release': ['', '.release-actions button:last-child', '.release-close'],
  search: ['.market-query input', '.market-tabs button', '.list-view-options button[aria-pressed]', '.market-search-tools select', '.market-scan', '.market-search-requests', '.request-offer button[type=submit]'],
  'photo-scan': ['.scan-actions label', '.scan-form input', '.scan-form .primary', '.scan-requests button'],
  filters: ['.market-more-filters summary', '.market-price-filter', '.feed-filter-fields select[name=sort], .feed-filter-fields select', '.search-filter-actions .secondary'],
  listing: ['.listing-image', '.listing-favorite', '.listing-contact button', '.listing-report button', '.listing-extra-details summary', '.listing-similar', '.listing-share button'],
  example: ['.listing-image'], photo: ['[aria-label="Inzoomen"]','[aria-label="Foto sluiten"]'],
  sell: ['.market-choices button', '.photo-actions label', 'form .centered'],
  details: ['.seller-fields input, .market-service-title', '.market-service-category select', '.price-input input', 'form .primary'],
  publish: ['.seller-extra select', '.price-input input', 'form .primary'],
  manage: ['.listing-manage-row .primary', '.listing-actions > .secondary', '.listing-actions > .secondary + .secondary', '.listing-trash'],
  edit: ['.photo-actions label, .market-photo-add', '.seller-extra select, .market-service-category select', 'form .primary'],
  delete: ['.delete-dialog-actions .secondary', '.delete-confirm'],
  recovery: ['input[type=email]', 'input[name=otp]', 'input[name=password]'],
  'close-account': ['[data-guide=close-account] h2', 'input[name=password]'],
  login: ['input[name=email]', 'form .centered', '', '.recovery-link'], register: ['input[name=username]', '.market-account-type button', '', 'input[name=adult], form .primary'],
  profile: ['.profile-identity-edit', '.view-public-profile', '.profile-share', '.owner-profile-more-toggle', '.profile-admin-switch', '.seller-module-shortcut', '.top-profile', '.storefront-traffic'],
  'profile-share': ['.profile-share-card', '.profile-copy-link', '.profile-share-invitations'],
  'profile-listing-type': ['.profile-listing-choices button:first-child', '.profile-listing-choices button:nth-child(2)'],
  'seller-upgrade': ['.slot-panel progress', '.slot-request', '.seller-profile-sheet .secondary:not(.storefront-category-close)'],
  'module-notices': ['', '.module-notices-read', '.module-notices-admin'],
  'pos-receipt': ['', '.pos-print'],
  'seller-pos': ['.pos-tabs button:nth-child(2)', '.pos-new-item', '.pos-stock-views, .pos-filters select:first-of-type', '.pos-quantity .pos-remove-line', '.pos-payment-picker', '.pos-sales-periods, .pos-tabs button:last-child', '.pos-void', '.pos-sound'],
  'stock-link': ['.pos-link-item', '.shared-stock input[type=search]', '.pos-publish-item', '.pos-edit .checkbox'],
  'stock-today': ['[data-guide="stock-today"] input', '[data-guide="stock-today"] .text-button', '.shared-stock-log'],
  orders: ['.segments button[aria-pressed=true]', '.shared-stock-row .text-button', ''],
  'pos-remove-service': ['.pos-remove-service', 'form input[type=checkbox]', 'form .primary'],
  'pickup-order': ['.pickup-offer h2', '.owner-menu-group summary'],
  'pickup-sales': ['[data-guide="pickup-sales"] h3', '[data-guide="pickup-sales"] select', '[data-guide="pickup-sales"] .shared-stock-row'],
  'seller-modules': ['.seller-module-list button', '.seller-module-request', '.seller-pos-open, .seller-module-detail .text-button'],
  'site-copy': ['', '', '.site-copy-save', '.site-copy-reset', '', ''],
  'site-layout': ['', '.site-layout-sheet input:first-of-type', '.site-layout-sheet .site-copy-save', '.site-layout-sheet .site-copy-reset'],
  'email-confirmation': ['[data-guide="email-confirmation"] strong', '[data-guide="email-confirmation"] .verify-contact button'],
  referrals: ['[data-guide="referrals"] input[readonly]', '.referral-share', '.referral-leaders'],
  'referral-admin': ['[data-guide="referral-admin"] summary', '.referral-review', '.referral-finalize'],
  'profile-management': ['.owner-profile-management > button', '.owner-menu-group summary', '.owner-menu-dashboard .open-admin', '.owner-account-group summary'],
  'public-profile': ['.profile-storefront-identity', '.profile-storefront-tabs .market-tabs', '.profile-contact-buttons a', '.profile-share', '.profile-photo-trigger', '.shared-storefront-footer button'],
  'storefront-categories': ['', '.storefront-category-sheet form input', '.storefront-category-row button', '.storefront-category-select'],
  'profile-appearance': ['.profile-file-button', 'textarea', 'form .primary'],
  'profile-crop': ['.profile-crop-window', 'input[type=range]', '.profile-crop-dialog > .primary'],
  'admin-users': ['', '.admin-overview-actions', '[data-admin-section="registrations"]', '[data-admin-section="users"]', '[data-admin-section="modules"]', '[data-admin-section="traffic"]', '[data-admin-section="work"]', '[data-admin-section="settings"]'],
  'admin-registrations': ['#admin-section-title', '.admin-registration-account', '.admin-registration-read-one', '.admin-registration-read'],
  'admin-user': ['', '.save-extra', '.admin-actions .secondary', '.admin-delete', '.admin-notification-status summary', '.admin-listings button'], 'profile-edit': ['form input','form select'],
  'admin-listing': ['.admin-listing-preview h2', '.admin-public-listing, .admin-listing-preview .storefront-category-close'],
  'admin-notification-status': ['.admin-notification-status summary', '.admin-notification-refresh', '.admin-push-history'],
  'admin-reminder': ['.admin-reminder-sheet select', '.admin-reminder-address', '.admin-reminder-send', '.admin-reminder-text'],
  'admin-work': ['.admin-work-form select', '[data-guide=admin-work] > label select'],
  'admin-role': ['', '[data-guide=admin-role] > button', '[data-guide=admin-role] form'],
  drafts: ['.drafts-new', '.draft-card .secondary', '.draft-card .text-button'],
  support: ['.support-new', '.support-form input[name=subject]', '.support-tools select'],
  'support-thread': ['.support-thread', '.support-form textarea', '.support-close'],
  'admin-tickets': ['.support-tools select', '.support-tickets button', ''],
  mine: ['button.listing'], seller: ['button.listing','.breadcrumb button'],
  requests: ['.request-confirmation, .request-entry', '.request-edit', '.listing-list li .primary', '.request-reopen, .listing-actions .secondary', '.requests-create', '.request-entry input[type=checkbox]'],
  chats: ['.chat-notice, .offer-notice, .alert-tabs + button', '', '.alert-tabs button:nth-child(2)', '.inbox-search input'],
  matches: ['.match-notice, .alert-tabs + button'], opportunities: ['.opportunity-hero', '.opportunity-query input', '.opportunity-have', '.opportunity-skip, .opportunity-tabs'],
  push: ['[data-guide="push"] h1', '.push-settings input', '.push-settings .primary', '.registration-push-test', '.notification-email-settings input', '.notification-email-settings button'],
  report: ['.offer-form select','.offer-form textarea','.offer-form .primary'],
  'user-report': ['[data-guide=user-report] select','[data-guide=user-report] textarea','[data-guide=user-report] .primary'],
  deal: ['.deal-note .primary'], review: ['.chat-footer details summary'],
  chat: ['.chat-composer textarea', '.offer-actions button', '', '', '.attach-listing', '.chat-menu summary'], offer: ['.offer-form input','.offer-form .primary'],
  saved: ['.saved-entry button'], moderation: ['article', '.offer-actions .secondary', '.offer-actions .primary'],
};

function currentTopic() {
  const markers = Array.from(document.querySelectorAll<HTMLElement>('main [data-guide], main details.feed-filters[open]'));
  const active = markers.reverse().find(el => !el.closest('[hidden]') && el.getClientRects().length);
  return active?.matches('details') ? 'filters' : active?.dataset.guide ?? 'home';
}

export function Guide({ screen, moderator = false, navigation = false, feedback, intro }: {
  intro?: ReactNode; screen?: string; moderator?: boolean; navigation?: boolean; feedback?: { mood: FeniMood; text: string };
}) {
  const heading = useId();
  const [tip,setTip] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [start, setStart] = useState('');
  const [topic, setTopic] = useState('');
  const [query, setQuery] = useState('');
  const entry = topics.find(item => item.id === topic);
  const available = topics.filter(item => (item.id !== 'moderation' || moderator || start === 'moderation') &&
    (!['site-copy', 'site-layout', 'referrals', 'referral-admin', 'admin-block', 'referral-payment', 'admin-cme-rate', 'admin-reminder', 'admin-notification-status', 'admin-work', 'admin-role'].includes(item.id) || start === item.id ||
      (['referrals','referral-admin','admin-block','referral-payment','admin-cme-rate','admin-reminder','admin-notification-status','admin-work','admin-role'].includes(item.id) && !!document.querySelector('[data-guide="'+item.id+'"]'))) &&
    [item.title,...item.steps].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  function choose(id: string) {
    setTopic(id);
    setQuery('');
    requestAnimationFrame(() => {
      dialog.current?.scrollTo(0,0);
      dialog.current?.querySelector<HTMLElement>(id ? 'h2' : 'input')?.focus();
    });
  }
  function find(index: number) {
    const selector = targets[topic]?.[index];
    if (topic !== start || !selector) return;
    const root = trigger.current?.closest('dialog') ?? document.querySelector((selector === '.currency-selector' || selector === '.language-selector' || selector === '.market-layout-trigger' || selector === '.top-profile') ? '.top' : 'main');
    return Array.from(root?.querySelectorAll<HTMLElement>(selector) ?? []).find(el =>
      el.getClientRects().length && !el.closest('[hidden]') && !el.matches(':disabled'));
  }
  function point(el: HTMLElement) {
    dialog.current?.close();
    if (!el.isConnected) return;
    el.scrollIntoView({block:'center', inline:'nearest'});
    el.classList.add('seri-point');
    window.setTimeout(() => el.classList.remove('seri-point'), 3500);
  }
  return <>
    <button type="button" ref={trigger} className={navigation ? 'seri-help feni-nav' : 'seri-help'} aria-label="Vraag Feni om hulp" aria-haspopup="dialog"
      onClick={() => {
        const id = trigger.current?.closest('dialog')?.querySelector('[data-guide="user-report"]') ? 'user-report' : screen ?? currentTopic();
        setTip(i => (i+1)%tips.length);
        setStart(id);
        choose(id);
        dialog.current?.showModal();
      }}>
      <span className="feni-help-icon"><Mascot key={feedback?.text} mood={feedback?.mood ?? 'tip'} speaking={!!feedback} />{!feedback && <span className="feni-question" aria-hidden="true">?</span>}</span>
      {navigation && <span>Feni</span>}
    </button>
    {createPortal(<dialog ref={dialog} className="seri-guide" aria-labelledby={heading}
      onCancel={e => e.stopPropagation()}
      onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) dialog.current?.close(); }}>
      <div>
        <header><Mascot mood="happy"/><strong>Feni helpt je</strong>
          <button aria-label="Sluit uitleg" onClick={() => dialog.current?.close()}><X/></button>
        </header>
        <section>
          {intro}
          <h2 tabIndex={-1} id={heading}>{entry?.title ?? 'Alle onderwerpen'}</h2>
          {entry ? <ol>{entry.steps.map((step,i) => {
            const el = find(i);
            return <li key={step}>{step}{el && <button onClick={() => point(el)}><MousePointer2 size={16}/>Laat zien</button>}</li>;
          })}</ol> : <>
            <input type="search" aria-label="Zoek in de uitleg" placeholder="Bijvoorbeeld bieden" value={query} onChange={e => setQuery(e.target.value)}/>
            {!available.length && <p>Geen uitleg gevonden. Probeer één woord, zoals bod.</p>}
            {available.map(item => <button className="guide-row" key={item.id} onClick={() => choose(item.id)}>{item.title}</button>)}
          </>}
          {topic === 'home' && <p className="guide-tip">{tips[tip]}</p>}
        </section>
        <footer>
          {topic !== start && <button onClick={() => choose(start)}>Dit scherm</button>}
          {entry && <button onClick={() => choose('')}><BookOpen size={18}/>Alle onderwerpen</button>}
          <button onClick={() => dialog.current?.close()}>Klaar</button>
        </footer>
      </div>
    </dialog>, document.body)}
  </>;
}

export function FeniIntro({owner}:{owner:string}) {
  const modal=useRef<HTMLDialogElement>(null);
  const key='seri-intro-v1:'+owner;
  useEffect(()=>{
    const el=modal.current!;
    const show=()=>{
      if(el.open)return;
      const icon=document.querySelector('.bottom .seri-help')?.getBoundingClientRect();
      if(icon){
        el.style.setProperty('--seri-right',Math.max(5,innerWidth-icon.right)+'px');
        el.style.setProperty('--seri-bottom',Math.max(5,innerHeight-icon.bottom)+'px');
      }
      el.showModal();
    };
    window.addEventListener('meet-seri',show);
    const timer=setTimeout(()=>{
      try { if(localStorage.getItem(key))return; } catch { return; }
      if(!document.querySelector('dialog[open]'))show();
    },400);
    return ()=>{clearTimeout(timer);window.removeEventListener('meet-seri',show)};
  },[key]);
  function finish(guide:boolean){
    try { localStorage.setItem(key,'1'); } catch { /* Private browsing */ }
    modal.current?.close();
    const button=document.querySelector<HTMLButtonElement>('.bottom .seri-help');
    if(guide)button?.click();
    else button?.focus({preventScroll:true});
  }
  return createPortal(<dialog className="meet-seri" ref={modal} aria-labelledby="meet-title"
    onCancel={event=>{event.preventDefault();finish(false)}}>
    <div className="meet-card">
      <h2 id="meet-title">Hoi, ik ben Feni! 👋</h2>
      <p>Even vastgelopen? Tik rechtsonder op mij. Ik laat je stap voor stap zien wat je op dit scherm kunt doen.</p>
      <div><button className="primary" onClick={()=>finish(true)}>Laat me zien</button>
      <button className="text-button" onClick={()=>finish(false)}>Begrepen!</button></div>
    </div>
    <button className="meet-icon" aria-label="Vraag Feni om hulp" onClick={()=>finish(true)}><Mascot mood="happy"/></button>
  </dialog>,document.body);
}
