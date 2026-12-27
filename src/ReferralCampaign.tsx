import { ChevronDown, Gift, Link2, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { call, errorText, post } from './client';
import { profileShareLink, referralPrizes } from './referrals';
import { EmailConfirmation } from './Verification';
import './referral-campaign.css';

type Leader = { place: number; username: string; total: number; amount?: number; paid?: boolean; paymentReference?: string };
type Entry = { member: string; sourceKind: 'listing'|'profile'; username: string; inviter: string; exclusion?: string; verifiedAt?: string };
type Status = 'draft'|'scheduled'|'open'|'closed'|'finalized';
type Campaign = {
  status: Status; startsAt?: string; closesAt?: string; leaders?: Leader[];
  mine?: { excluded: boolean; total?: number; pending: number; place?: number; amount?: number; paid: boolean };
  items?: Entry[]; more?: boolean;
};

const amounts = new Intl.NumberFormat('nl-SR');
const money = (amount: number) => 'SRD ' + amounts.format(amount);
const date = new Intl.DateTimeFormat('nl-NL', { timeZone:'America/Paramaribo', day:'numeric', month:'long', year:'numeric' });

function schedule(campaign: Campaign) {
  if (campaign.status==='finalized') return 'De uitslag is bekend';
  if (campaign.status==='closed') return 'Gesloten · uitslag volgt na controle';
  if (campaign.status==='scheduled' && campaign.startsAt) return 'Start op ' + date.format(new Date(campaign.startsAt));
  if (campaign.status==='open' && campaign.closesAt) return 'Doe mee t/m ' + date.format(new Date(Date.parse(campaign.closesAt)-1));
  return 'De actie staat klaar als concept';
}

function Standings({ data }: { data: Campaign }) {
  if (!data.leaders?.length) return <p>De ranglijst heeft nog geen geldige aanmeldingen.</p>;
  return <ol className="referral-leaders" aria-label="Ranglijst">
    {data.leaders.map(leader=><li key={leader.place}>
      <span className="referral-place" aria-label={'Plaats '+leader.place}>{leader.place}</span>
      <span><strong>{leader.username}</strong>{leader.amount && <small>{money(leader.amount)}</small>}</span>
      <span><strong>{leader.total}</strong><small>{leader.total===1?'aanmelding':'aanmeldingen'}</small></span>
    </li>)}
  </ol>;
}

export function ReferralPanel({ username, email, emailVerified, initiallyOpen = false }: { initiallyOpen?: boolean; username?: string; email: string; emailVerified: boolean }) {
  const [expanded, setExpanded] = useState(initiallyOpen);
  const [data,setData]=useState<Campaign>();
  const [status,setStatus]=useState('');
  const [manual,setManual]=useState(false);
  const [confirmEmail,setConfirmEmail]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    const load=()=>void call<Campaign>('referrals',{signal:controller.signal}).then(setData).catch(()=>{});
    load();
    window.addEventListener('focus',load);
    return ()=>{ controller.abort(); window.removeEventListener('focus',load); };
  },[]);
  if (!data || data.status==='draft') return null;

  const link=username?profileShareLink(username):undefined;
  async function share() {
    if (!link) return;
    if (!emailVerified) { setManual(false); setConfirmEmail(true); return; }
    setStatus('');
    try {
      if (navigator.share) await navigator.share({title:'Bekijk mijn profiel op SukuFeni',url:link});
      else { await navigator.clipboard.writeText(link); setStatus('Uitnodigingslink gekopieerd.'); }
    } catch(error) {
      if (!(error instanceof Error && error.name==='AbortError')) setManual(true);
    }
  }

  return <details className="referral-panel" data-guide="referrals" open={expanded}
    onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary><span className="referral-icon"><Trophy size={21} aria-hidden /></span>
      <span><strong>SukuFeni Uitnodigingsactie</strong><small>{schedule(data)}</small></span>
      <ChevronDown size={18} aria-hidden />
    </summary>
    <div className="referral-body">
      <ol className="referral-prizes" aria-label="Prijzen">{referralPrizes.map((amount,i)=><li key={amount}>
        <small>Plaats {i+1}</small><strong>{money(amount)}</strong>
      </li>)}</ol>
      {data.mine?.excluded ? <p>Dit account kan de ranglijst bekijken. Het account doet niet mee aan de actie.</p> : <>
        {data.status==='open' && <>
          <p>Deel je advertentie of winkel met de gewone Deel-knop. Meldt iemand zich via die link aan en bevestigt die het e-mailadres? Dan telt de aanmelding voor de eigenaar.</p>
          <button className="primary referral-share" type="button" onClick={share} disabled={!link}><Link2 size={17} aria-hidden /> Deel mijn uitnodigingslink</button>
          {confirmEmail && !emailVerified && <EmailConfirmation email={email} done={()=>setConfirmEmail(false)} />}
          {manual && emailVerified && <label>Uitnodigingslink<input readOnly value={link} onFocus={event=>event.target.select()} /></label>}
          {status && <p role="status">{status}</p>}
        </>}
        <div className="referral-mine"><span>Mijn geldige aanmeldingen <strong>{data.mine?.total??0}</strong></span>
          {!!data.mine?.pending && data.status==='open' && <small>{data.mine.pending} wacht{data.mine.pending===1?'':'en'} op bevestiging</small>}
          {data.mine?.place && <small>Plaats {data.mine.place}</small>}
          {!!data.mine?.amount && <strong>{money(data.mine.amount)} · {data.mine.paid?'Uitbetaald':'Prijs toegekend'}</strong>}
        </div>
      </>}
      <h3>Ranglijst</h3><Standings data={data} />
      <details className="referral-rules"><summary>Hoe telt een aanmelding?</summary>
        <p>Een nieuw account kan één keer meetellen. De laatst geopende uitnodigingslink in dezelfde browser telt. Het nieuwe account moet tijdens de actie zijn gemaakt en het e-mailadres vóór sluiting hebben bevestigd.</p>
        <p>Gebruik je volledige, echte naam in je account. Op de dag dat we de winnaars kiezen, controleren we hun naam. Als de naam op je account bij de controle niet overeenkomt, is je winst ongeldig.</p>
        <p>Dubbele, eigen en uitgesloten accounts tellen niet mee. Bij gelijke aantallen gaat degene voor die dat aantal geldige aanmeldingen eerder bereikte. De uitslag is definitief na controle.</p>
      </details>
    </div>
  </details>;
}

export function ReferralAdmin() {
  const [data,setData]=useState<Campaign>();
  const [error,setError]=useState('');
  const [page,setPage]=useState(0);
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [member,setMember]=useState('');
  const [reason,setReason]=useState('');
  const [confirm,setConfirm]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    call<Campaign>('referrals',{signal:controller.signal},{mode:'admin',page:String(page)})
      .then(setData).catch(failure=>{ if (!controller.signal.aborted) setError(errorText(failure)); });
    return ()=>controller.abort();
  },[page,revision]);

  async function submit(command: object) {
    setBusy(true); setError('');
    try {
      await call('referrals',post(command),{ mode:'admin' });
      setRevision(current=>current+1); setMember(''); setReason(''); setConfirm('');
    } catch(failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  if (!data) return error ? <p role="alert" className="error">Uitnodigingsactie: {error}</p> : null;
  return <details className="referral-panel referral-admin" data-guide="referral-admin">
    <summary><span className="referral-icon"><Gift size={21} aria-hidden /></span>
      <span><strong>Uitnodigingsactie beheren</strong><small>{schedule(data)}</small></span>
      <ChevronDown size={18} aria-hidden />
    </summary>
    <div className="referral-body">
      {error && <p className="error" role="alert">{error}</p>}
      {data.status==='draft' ? <p>De actie is nog gesloten voor deelnemers.</p> : <>
        <h3>{data.status==='finalized'?'Winnaars':'Voorlopige ranglijst'}</h3><Standings data={data} />
        {data.status==='finalized' ? data.leaders?.filter(winner=>winner.amount).map(winner=><section key={winner.place} data-guide="referral-payment">
          <p><strong>{winner.username} · {money(winner.amount??0)}</strong></p>
          {winner.paid ? <p>Uitbetaald{winner.paymentReference && <> · Betalingskenmerk: {winner.paymentReference}</>}</p> :
            <form className="referral-finalize" onSubmit={event=>{
              event.preventDefault();
              void submit({op:'paid',place:winner.place,reference:new FormData(event.currentTarget).get('reference')});
            }}>
              <label>Betalingskenmerk<input name="reference" required maxLength={120} placeholder="Bijv. bankreferentie of bonnummer" /></label>
              <button disabled={busy} className="secondary" type="submit">Markeer als uitbetaald</button>
            </form>}
        </section>) : <>
          <h3>Aanmeldingen controleren</h3>
          {data.items?.length===0 && <p>Er zijn nog geen aanmeldingen om te controleren.</p>}
          <ul className="referral-review">{data.items?.map(entry=><li key={entry.member}>
            <span><strong>{entry.username}</strong><small>Via {entry.inviter} · {entry.sourceKind==='listing'?'Advertentie':'Profiel of winkel'}</small>
              <small>{entry.exclusion ? 'Uitgesloten · '+entry.exclusion : entry.verifiedAt ? 'Bevestigd' : 'Wacht op bevestiging'}</small></span>
            <button type="button" className="secondary" disabled={busy} onClick={()=>entry.exclusion
              ? void submit({op:'restore',member:entry.member}) : setMember(entry.member)}>{entry.exclusion?'Herstellen':'Uitsluiten'}</button>
            {member===entry.member && <form onSubmit={event=>{ event.preventDefault(); void submit({op:'exclude',member,reason}); }}>
              <label>Reden<input value={reason} onChange={event=>setReason(event.target.value)} required minLength={4} maxLength={300} /></label>
              <button type="submit" className="primary" disabled={busy}>Uitsluiting opslaan</button>
            </form>}
          </li>)}</ul>
          {(page>0 || data.more) && <div className="referral-pagination">
            <button className="secondary" type="button" disabled={page===0} onClick={()=>setPage(page-1)}>Vorige</button>
            <button className="secondary" type="button" disabled={!data.more} onClick={()=>setPage(page+1)}>Volgende</button>
          </div>}
          {data.status==='closed' && <form className="referral-finalize" onSubmit={event=>{ event.preventDefault();void submit({op:'finalize',confirm}); }}>
            <p>Controleer eerst de aanmeldingen. Met deze stap leg je de drie plaatsen definitief vast.</p>
            <label>Typ LEG UITSLAG VAST<input value={confirm} onChange={event=>setConfirm(event.target.value)} /></label>
            <button className="primary" type="submit" disabled={busy || confirm!=='LEG UITSLAG VAST'}>Uitslag vastleggen</button>
          </form>}
        </>}
      </>}
    </div>
  </details>;
}
