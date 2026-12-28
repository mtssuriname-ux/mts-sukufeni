import type { ListViewMode } from './ListView';
import {useEffect,useState} from 'react';
import {call,errorText,post} from './client';
import {say} from './Feni';

export function UserReport({thread,listing}:{thread?:string;listing?:string}) {
  const [open,setOpen]=useState(false);
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  if (sent) return <small role="status">Gebruiker gemeld.</small>;
  if (!open) return <button type="button" className="text-button" onClick={()=>setOpen(true)}>Meld gebruiker</button>;
  return <form data-guide="user-report" className="offer-form" onSubmit={async e=>{
    e.preventDefault();
    const fields=new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await call('user-reports',post({action:'report',thread,listing,reason:fields.get('reason'),details:fields.get('details')}));
      setSent(true);
      say('De beheerder heeft je melding ontvangen.');
    } catch(e){setError(errorText(e));} finally {setBusy(false);}
  }}>
    <label>Waarom meld je deze gebruiker?<select name="reason" required defaultValue="">
      <option value="">Kies een reden</option>
      {['Oplichting','Intimidatie','Spam','Anders'].map(r=><option key={r}>{r}</option>)}
    </select></label>
    <label>Wat gebeurde er?<textarea name="details" rows={2} maxLength={500} placeholder="Deel geen privégegevens"/></label>
    {error && <p role="alert">{error}</p>}
    <button disabled={busy} className="primary">Melding versturen</button>
    <button disabled={busy} type="button" className="secondary" onClick={()=>setOpen(false)}>Annuleren</button>
  </form>;
}

type Report={id:string;subject:string;name:string;details:string;reason:string;created_at:string};
export function ReportQueue({ reviewed, layout }: { reviewed: boolean; layout: ListViewMode }) {
  const [rows,setRows]=useState<Report[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    call<Report[]>('user-reports',{signal:controller.signal},{reviewed:reviewed?'1':'0'})
      .then(setRows).catch(e=>{if(!controller.signal.aborted)setError(errorText(e));});
    return ()=>controller.abort();
  },[reviewed]);
  return <>{error && <p role="alert">{error}</p>}
    {!!rows.length && <div className="list-view-collection moderation-report-list" data-list-view={layout}>{rows.map(r=><article className="slot-panel" key={r.id}>
      <strong>Gebruiker · {r.name}</strong>
      <small>Account {r.subject}</small>
      <b>{r.reason} · {new Date(r.created_at).toLocaleDateString('nl-SR')}</b>
      <p>{r.details}</p>
      {!reviewed && <button className="secondary" disabled={busy} onClick={async()=>{
        setBusy(true);
        try {
          await call('user-reports',post({action:'review',id:r.id}));
          setRows(list=>list.filter(item=>item.id!==r.id));
          say('Gebruikersmelding afgehandeld.');
        } catch(e){setError(errorText(e));} finally {setBusy(false);}
      }}>Gebruikersmelding afhandelen</button>}
    </article>)}</div>}
  </>;
}
