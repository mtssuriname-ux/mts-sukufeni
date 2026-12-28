import { ChevronDown, Copy, Gift, Link2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { call, errorText, post } from './client';
import { personalInvitationLink, referralPrizes } from './referrals';
import { EmailConfirmation } from './Verification';
import './referral-campaign.css';

type Leader = { place: number; username: string; total: number; amount?: number; paid?: boolean; paymentReference?: string };
type Entry = { member: string; sourceKind: 'listing'|'profile'|'code'; username: string; inviter: string; exclusion?: string; verifiedAt?: string };
type Status = 'draft'|'scheduled'|'open'|'closed'|'finalized';
type Campaign = {
  status: Status; code?: string; startsAt?: string; closesAt?: string; leaders?: Leader[];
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

export function InvitationShareControls({ code, copyCode = false }: { code: string; copyCode?: boolean }) {
  const codeInput = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  const [manual, setManual] = useState(false);
  const link = personalInvitationLink(code);
  const shareText = 'Meld je aan op SukuFeni met mijn code ' + code +
    ' en krijg 10 extra advertentieplaatsen zodra je je e-mailadres bevestigt. Via mijn link staat de code al ingevuld.';
  async function copyInvitation() {
    try {
      await navigator.clipboard.writeText(copyCode ? code : link);
      setStatus(copyCode ? 'Uitnodigingscode gekopieerd.' : 'Uitnodigingslink gekopieerd.');
    } catch {
      if (copyCode) {
        codeInput.current?.focus();
        codeInput.current?.select();
        setStatus('Kopieer de geselecteerde code.');
      } else {
        setManual(true);
      }
    }
  }

  return <>
    <p>Deel je code of link. Nieuwe gebruikers krijgen 10 extra advertentieplaatsen zodra ze hun e-mailadres bevestigen.</p>
    <label>Mijn uitnodigingscode<input ref={codeInput} readOnly value={code} onFocus={event=>event.target.select()} /></label>
    <button className="secondary referral-share" type="button" onClick={copyInvitation}>
      {copyCode ? <><Copy size={17} aria-hidden /> Kopieer uitnodigingscode</> : <><Link2 size={17} aria-hidden /> Kopieer uitnodigingslink</>}
    </button>
    <a className="primary referral-share" href={'https://wa.me/?text=' + encodeURIComponent(shareText + '\n' + link)}
      target="_blank" rel="noopener noreferrer">Deel via WhatsApp</a>
    {manual && <label>Uitnodigingslink<input readOnly value={link} onFocus={event=>event.target.select()} /></label>}
    {status && <p role="status">{status}</p>}
  </>;
}

export function ReferralPanel({ email, emailVerified }: { email: string; emailVerified: boolean }) {
  const [data,setData]=useState<Campaign>();
  const [confirmEmail,setConfirmEmail]=useState(false);
  const [loadError,setLoadError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    const load=()=>void call<Campaign>('referrals',{signal:controller.signal})
      .then(next=>{ setData(next); setLoadError(''); })
      .catch(error=>{ if (!controller.signal.aborted) setLoadError(errorText(error)); });
    load();
    window.addEventListener('focus',load);
    return ()=>{ controller.abort(); window.removeEventListener('focus',load); };
  },[emailVerified]);
  if (!data) return loadError ? <p role="alert" className="error">{loadError}</p> : <p role="status">Uitnodigingen laden…</p>;

  return <div className="referral-panel" data-guide="referrals">
    <div className="referral-body">
      {data.code ? <InvitationShareControls code={data.code} /> : !emailVerified && <>
        <p>Bevestig je e-mailadres om je uitnodigingscode en link te krijgen.</p>
        <button className="secondary" type="button" onClick={()=>setConfirmEmail(true)}>Bevestig je e-mailadres</button>
        {confirmEmail && <EmailConfirmation email={email} done={()=>setConfirmEmail(false)} />}
      </>}
      {data.status !== 'draft' && <>
      <h2>SukuFeni Uitnodigingsactie</h2>
      <p>{schedule(data)}</p>
      <ol className="referral-prizes" aria-label="Prijzen">{referralPrizes.map((amount,i)=><li key={amount}>
        <small>Plaats {i+1}</small><strong>{money(amount)}</strong>
      </li>)}</ol>
      {data.mine?.excluded ? <p>Dit account kan de ranglijst bekijken. Aanmeldingen via dit account leveren geen punten op voor de actie.</p> : <>
        <div className="referral-mine"><span>Mijn geldige aanmeldingen <strong>{data.mine?.total??0}</strong></span>
          {!!data.mine?.pending && data.status==='open' && <small>{data.mine.pending} wacht{data.mine.pending===1?'':'en'} op bevestiging</small>}
          {data.mine?.place && <small>Plaats {data.mine.place}</small>}
          {!!data.mine?.amount && <strong>{money(data.mine.amount)} · {data.mine.paid?'Uitbetaald':'Prijs toegekend'}</strong>}
        </div>
      </>}
      <h3>Ranglijst</h3><Standings data={data} />
      <details className="referral-rules"><summary>Hoe telt een aanmelding?</summary>
        <p>Elke geldige aanmelding levert één punt op. Een ingevulde code heeft voorrang op een eerder geopende uitnodigingslink. Het nieuwe account moet tijdens de actie zijn gemaakt en het e-mailadres vóór sluiting bevestigen.</p>
        <p>Gebruik je volledige, echte naam in je account. Op de dag dat we de winnaars kiezen, controleren we hun naam. Als de naam op je account bij de controle niet overeenkomt, is je winst ongeldig.</p>
        <p>Dubbele, eigen en uitgesloten accounts tellen niet mee. Bij gelijke aantallen gaat degene voor die dat aantal geldige aanmeldingen eerder bereikte. De uitslag is definitief na controle.</p>
      </details>
      </>}
    </div>
  </div>;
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
            <span><strong>{entry.username}</strong><small>Via {entry.inviter} · {entry.sourceKind==='listing'?'Advertentie':entry.sourceKind==='code'?'Uitnodigingscode':'Profiel of winkel'}</small>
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
