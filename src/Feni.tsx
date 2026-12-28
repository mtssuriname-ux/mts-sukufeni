import type { ReactNode } from 'react';
import { Guide } from './Guide';
import { Mascot, type FeniMood } from './Mascot';
import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { call } from './client';
import { android } from './PhoneAlerts';
import { playSuccessSound, type SuccessCue } from './successSound';
import './seri.css';

type Inbox = 'chats' | 'matches' | 'opportunities' | 'module-notices';
type AlertDestination = Inbox | 'registrations' | 'raffle' | 'admin-modules' | 'order-buyer' | 'order-seller';
type Note = { text: string; mood: FeniMood; tab?: AlertDestination; id?: string; thread?: string };
const alertMoods: Partial<Record<string, FeniMood>> = {
  offer: 'happy',
  counter: 'happy',
  accept: 'happy',
  'deal-request': 'happy',
  'deal-confirm': 'win',
  'raffle-prize': 'win',
  match: 'happy',
  opportunity: 'happy',
  decline: 'oops',
  withdraw: 'oops',
  'deal-cancel': 'oops',
  approved: 'happy',
  declined: 'oops',
};

function notificationDialog() {
  return [...document.querySelectorAll<HTMLDialogElement>('dialog[open]:not(.seri-guide)')].at(-1) ?? null;
}
const events = new EventTarget();
export function say(text: string, mood: FeniMood = 'happy', tab?: AlertDestination, cue?: SuccessCue) {
  if (mood === 'win' && !tab) playSuccessSound(cue);
  events.dispatchEvent(new CustomEvent<Note>('say', { detail: { text, mood, tab } }));
}

export function Feni({ userId, onCounts, open, openRegistrations, openModules, openRaffle, openOrder, moderator, intro }: {
  intro?: ReactNode;
  userId?: string; onCounts:(counts:Record<string,number>)=>void; open: (tab: Inbox, thread?: string) => void; openRegistrations: (id?: string) => void; openModules: () => void; openRaffle: () => void; openOrder: (thread?: string) => void; moderator: boolean;
}) {
  const [queue, setQueue] = useState<Note[]>([]);
  const note = queue[0];
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const dismiss = () => setQueue(q => q.slice(1));
  useEffect(() => {
    function receive(e: Event) {
      const next = (e as CustomEvent<Note>).detail;
      setQueue(q => {
        const rest = q.filter(n => n.mood !== 'tip' && n.text !== next.text);
        return next.tab ? [...rest, next] : [next, ...rest.filter(n => n.tab)];
      });
    }
    events.addEventListener('say', receive);
    return () => events.removeEventListener('say', receive);
  }, []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setQueue(q => q[0] === note ? q.slice(1) : q), 6500);
    return () => clearTimeout(timer);
  }, [note]);

  useLayoutEffect(() => {
    if (!note || note.tab) {
      setDialog(null);
      return;
    }
    const sync = () => setDialog(notificationDialog());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ['open'], childList: true, subtree: true });
    return () => observer.disconnect();
  }, [note]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    let busy = false;
    const latest:Partial<Record<AlertDestination,string>>={};
    let pending=false;
    async function check() {
      if (document.hidden || !navigator.onLine) return;
      if (busy) {pending=true;return}
      busy=true;
      try {
        const data=await call<{owner:string;items:{tab:AlertDestination;kind:string;text:string;id?:string;thread?:string;created_at:string;total:number}[]}>('alerts',options, { moduleNotices: '1', raffleNotices:'1', ...(!android && { adminRegistrations: '1' }) });
        if(controller.signal.aborted||data.owner!==userId)return;
        onCounts(Object.fromEntries(data.items.map(item=>[item.tab,item.total])));
        for(const item of data.items){
          if (item.created_at <= (latest[item.tab] ?? '')) continue;
          if (document.querySelector('dialog[open]')) continue;
          if (item.tab === 'module-notices' && (item.kind === 'approved' || item.kind === 'declined'))
            window.dispatchEvent(new Event('seller-module-access-refresh'));
          const mood = Object.hasOwn(alertMoods, item.kind) ? alertMoods[item.kind] : undefined;
          const tab = item.tab === 'module-notices' && item.kind === 'requested' ? 'admin-modules' : item.tab;
          events.dispatchEvent(new CustomEvent<Note>('say', { detail: { text: item.text, mood: mood ?? 'news', tab, id: item.id, thread: item.thread } }));
          latest[item.tab] = item.created_at;
        }
      } catch { /* Keep previous counts during a connection interruption. */ }
      finally {
        busy=false;
        if(pending&&!controller.signal.aborted){pending=false;void check()}
      }
    }
    window.addEventListener('baiseri-refresh',check,options);
    void check();
    const timer = setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    document.addEventListener('close', check, { capture: true, signal: controller.signal });
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [userId]);

  const host = note && !note.tab ? dialog : null;
  const notification = note && <div className={host ? 'seri seri-modal' : 'seri'} data-mood={note.mood} key={note.text}>
    {note.mood === 'win' && <div className="seri-burst" aria-hidden="true">
      {Array.from({ length: 32 }, (_, i) => <i key={i} style={{
        '--dx': (-8 - (i*31)%80) + 'vw', '--dy': (-90 - (i*47)%230) + 'px',
        animationDelay: (i%6)*38 + 'ms',
      } as CSSProperties} />)}
    </div>}
    <div className="seri-msg">
      {note.tab ? <>
        <span role="status" className="sr-only">{note.text}</span>
        <button type="button" className="seri-open" onClick={() => {
          dismiss();
          if (note.tab === 'registrations') openRegistrations(note.id);
          else if (note.tab === 'admin-modules') openModules();
          else if (note.tab === 'raffle') openRaffle();
          else if (note.tab === 'order-buyer' || note.tab === 'order-seller') openOrder(note.thread);
          else if (note.tab) open(note.tab, note.thread);
        }}><strong>Feni</strong><span>{note.text}</span>
          <span className="seri-link">{({
            chats: 'Open gesprek', opportunities: 'Bekijk verkoopkansen', registrations: 'Bekijk registraties',
            'module-notices': 'Bekijk modulemeldingen', 'admin-modules': 'Open moduleaanvragen',
            raffle: 'Bekijk je lotingsuitslag', matches: 'Bekijk matches',
            'order-buyer': 'Bekijk bestelling', 'order-seller': 'Bekijk bestelling',
          })[note.tab]}</span>
        </button>
      </> : <div role="status"><strong>Feni</strong>{note.text}</div>}
      <button type="button" className="seri-close" aria-label="Sluit melding" onClick={dismiss}><X size={18} aria-hidden /></button>
    </div>
    {host && <Mascot mood={note.mood} speaking />}
  </div>;

  return <div className="feni-nav-anchor" data-mood={host ? undefined : note?.mood}>
    <Guide navigation intro={intro} moderator={moderator} feedback={host ? undefined : note} />
    {host ? createPortal(notification, host) : notification}
  </div>;
}
