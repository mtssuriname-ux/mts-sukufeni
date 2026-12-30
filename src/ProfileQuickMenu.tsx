import { Bell, Boxes, ChevronDown, ClipboardList, LogOut, MessageCircle, Pencil, ShoppingBag, ShieldCheck, UserRound } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ProfileAvatar } from './ProfileAppearance';
import { useT } from './Locale';
import { CopyAction, EditableCopy } from './SiteCopyEditor';

export type ProfileNotice = { id: string; label: ReactNode; icon: ReactNode; count: number; open: () => void };

export function ProfileQuickMenu({ signedIn, active, avatar, notices, signingOut, view, edit, notifications, notificationsActive, manage, requests, requestsActive, drafts, support, orders, logout }: {
  signedIn: boolean; active: boolean; avatar?: string; notices: ProfileNotice[]; signingOut: boolean;
  view: () => void; edit: () => void; manage?: () => void; requests: () => void; requestsActive: boolean; drafts: () => void; support: () => void; orders: () => void; logout: () => void;
  notifications: () => void; notificationsActive: boolean;
}) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const visible = open && signedIn;
  const count = notices.reduce((total, item) => total + item.count, 0);

  useEffect(() => {
    if (!visible) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !group.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [visible]);

  function choose(action: () => void) {
    setOpen(false);
    trigger.current?.focus();
    action();
  }

  const copyId = signedIn ? 'header-profile' : 'header-sign-in';
  return <div className="profile-quick-menu" ref={group}
    onBlur={event => {
      if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => {
      if (!visible || event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }}>
    <CopyAction ref={trigger} copyId={copyId} editWhole className="top-profile" type="button"
      onClick={() => signedIn ? setOpen(value => !value) : view()}
      aria-current={!signedIn && active ? 'page' : undefined}
      aria-busy={signingOut || undefined} aria-expanded={signedIn ? visible : undefined} aria-controls={signedIn ? id : undefined}
      labelSuffix={signedIn && count ? ', ' + count + (count === 1 ? ' nieuwe melding' : ' nieuwe meldingen') : ''}>
      <ProfileAvatar src={signedIn ? avatar : undefined} className="top-profile-avatar" fallback={<UserRound aria-hidden />} />
      <EditableCopy id={copyId} insideAction />
      {signedIn && count > 0 && <b className="profile-count top-profile-count" aria-hidden="true">{count > 99 ? '99+' : count}</b>}
    </CopyAction>
    {signedIn && <div id={id} className="profile-quick-options" hidden={!visible}>
      {notices.length > 0 && <section className="profile-quick-notices" aria-labelledby={id + '-notices'}>
        <h2 id={id + '-notices'}>{t('Nieuwe meldingen')}</h2>
        {notices.map(notice => <button type="button" className="profile-quick-notice" key={notice.id} onClick={() => choose(notice.open)}>
          {notice.icon}<span className="profile-quick-notice-label">{notice.label}</span>
          <b className="profile-count" aria-label={notice.count + ' nieuw'}>{notice.count > 99 ? '99+' : notice.count}</b>
        </button>)}
      </section>}

      <details name={id} className="profile-quick-group">
        <summary><UserRound aria-hidden />{t('Profiel')}<ChevronDown className="profile-quick-chevron" aria-hidden /></summary>
        <button type="button" aria-current={active ? 'page' : undefined} onClick={() => choose(view)}>
          {t('Profiel bekijken')}
        </button>
        <CopyAction copyId="profile-edit" type="button" onClick={() => choose(edit)}>
          <Pencil aria-hidden /><EditableCopy id="profile-edit" insideAction />
        </CopyAction>
      </details>
      <button type="button" aria-current={notificationsActive ? 'page' : undefined} onClick={() => choose(notifications)}>
        <Bell aria-hidden />{t('Notificaties')}
      </button>
      <details name={id} className="profile-quick-group">
        <summary><ClipboardList aria-hidden />{t('Mijn activiteit')}<ChevronDown className="profile-quick-chevron" aria-hidden /></summary>
        <CopyAction copyId="profile-requests" type="button" aria-current={requestsActive ? 'page' : undefined} onClick={() => choose(requests)}>
          <ClipboardList aria-hidden /><EditableCopy id="profile-requests" insideAction />
        </CopyAction>
        <button type="button" onClick={() => choose(drafts)}><Boxes aria-hidden />Mijn concepten</button>
        <button type="button" onClick={() => choose(orders)}><ShoppingBag aria-hidden />Bestellingen</button>
      </details>
      {manage && <button type="button" onClick={() => choose(manage)}><ShieldCheck aria-hidden />{t('Beheerdashboard')}</button>}
      <button type="button" onClick={() => choose(support)}><MessageCircle aria-hidden />Hulp en klachten</button>
      <CopyAction copyId="profile-logout" type="button" disabled={signingOut} onClick={() => choose(logout)}>
        <LogOut aria-hidden /><EditableCopy id="profile-logout" insideAction />
      </CopyAction>
    </div>}
  </div>;
}
