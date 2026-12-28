import { clearAccountDrafts } from './drafts';
import { adultContentPolicy, prohibitedTradePolicy } from './marketRules';
import { phone, android } from './PhoneAlerts';
import { useState, type FormEvent } from 'react';
import { call, errorText, post } from './client';

export function Recovery({back}:{back:()=>void}) {
  const [email,setEmail]=useState('');
  const [step,setStep]=useState<'request'|'code'|'done'>('request');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form=new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      if (step==='request') {
        await call('forgot',post({email}));
        setStep('code');
      } else {
        if (form.get('password')!==form.get('repeat')) throw new Error('De wachtwoorden verschillen.');
        await call('reset-password',post({email,otp:form.get('otp'),password:form.get('password')}));
        setStep('done');
      }
    } catch(e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  return <section data-guide="recovery">
    <h1>Wachtwoord vergeten?</h1>
    {step==='done' ? <p role="status">Je wachtwoord is gewijzigd. Log opnieuw in met je nieuwe wachtwoord.</p> :
      <form onSubmit={submit}>
        <label>E-mailadres<input type="email" autoComplete="email" required maxLength={254} value={email}
          readOnly={step==='code'||busy} onChange={e=>setEmail(e.target.value)}/></label>
        {step==='code' && <>
          <p role="status">Als dit account bestaat, ontvang je een code. Kijk ook bij spam. Deel je code met niemand.</p>
          <label>Code uit je e-mail<input name="otp" required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{4,10}" maxLength={10}/></label>
          <label>Nieuw wachtwoord<input type="password" name="password" autoComplete="new-password" required minLength={8} maxLength={128}/></label>
          <label>Herhaal wachtwoord<input type="password" name="repeat" autoComplete="new-password" required minLength={8} maxLength={128}/></label>
        </>}
        {error && <p className="error" role="alert">{error}</p>}
        <button disabled={busy} className="primary">{busy?'Even wachten…':step==='request'?'Stuur herstelcode':'Wachtwoord wijzigen'}</button>
        {step==='code' && <button type="button" disabled={busy} className="text-button" onClick={()=>{setStep('request');setError('');}}>Ander adres of nieuwe code</button>}
      </form>}
    <button className="text-button" disabled={busy} onClick={back}>Terug naar inloggen</button>
  </section>;
}

export function CloseAccount({id}:{id:string}) {
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  if (!open) return <button className="text-button account-remove" onClick={()=>setOpen(true)}>Account verwijderen</button>;
  async function remove(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data=new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await call('delete-account',post({password:data.get('password'),confirm:data.get('confirm')}));
      if(android) await phone.disable().catch(()=>{});
    } catch(e) { setError(errorText(e)); setBusy(false); return; }
    try { localStorage.removeItem('baiseri-viewed-'+id); } catch { /* unavailable */ }
    await Promise.allSettled([clearAccountDrafts(id),call('logout',post({})),
      ...('caches' in window ? ['baiseri-public-listings-v1','baiseri-public-photos-v1'].map(key=>caches.delete(key)):[])]);
    window.location.replace('/');
  }
  return <form className="slot-panel" data-guide="close-account" onSubmit={remove}>
    <h2>Account definitief verwijderen?</h2>
    <p>Je profiel, advertenties, zoekvragen, favorieten, gesprekken en bijbehorende beoordelingen verdwijnen. Ook je gesprekspartners verliezen deze gesprekken. Je foto's worden klaargezet voor verwijdering.</p>
    <p>Rond openstaande afspraken af. Je kunt dit niet terugdraaien.</p>
    <label>Huidig wachtwoord<input name="password" required type="password" autoComplete="current-password" maxLength={128}/></label>
    <label>Typ VERWIJDEREN<input name="confirm" required pattern="VERWIJDEREN" autoComplete="off"/></label>
    {error && <p role="alert" className="error">{error}</p>}
    <button type="button" className="secondary" disabled={busy} onClick={()=>{setOpen(false);setError('');}}>Annuleren</button>
    <button className="primary account-confirm" disabled={busy}>{busy?'Even wachten…':'Definitief verwijderen'}</button>
  </form>;
}

export function Policies() {
  return <div className="account-info">
    <details data-policy="privacy">
      <summary>Privacy bij SukuFeni</summary>
      <small>SukuFeni · 28 december 2026</small>
      <p>We bewaren je officiële naam en e-mailadres voor je account. Jij en bevoegde beheerders hebben daar toegang toe. Andere gebruikers zien je gebruikersnaam bij advertenties en gesprekken. Je advertentiefoto, prijs, district, verkoopgegevens en beoordelingen kunnen openbaar zijn.</p>
      <p>We bewaren bij je account wanneer je hebt verklaard dat je 18 jaar of ouder bent. Voor deze verklaring vragen we geen geboortedatum of identiteitsbewijs.</p>
      <p>Een bewaarde zoekvraag kan met categorie en district onder Verkoopkansen verschijnen, standaard zonder naam. Per zoekvraag kies je of ingelogde gebruikers je gebruikersnaam zien. Zet geen contactgegevens in je zoektekst of foto's.</p>
      <p>We bewaren favorieten, biedingen, berichten en meldingen voor de werking van de marktplaats. Gesprekken zijn zichtbaar voor de deelnemers. Beheerders kunnen gemelde advertenties en meldingen beoordelen. Om dubbele bezoeken aan advertenties te herkennen gebruiken we per advertentie een afgeschermde code voor je account of browser.</p>
      <p>Voor bezoekstatistieken gebruikt de website een willekeurige browsercode die na 30 dagen wordt vernieuwd. De telling bewaart de code, de datum en hoe vaak de website of een openbaar profiel is bekeken. Alleen opgetelde aantallen zijn zichtbaar. Het aantal unieke browsers is een schatting van het aantal bezoekers. De website slaat deze telling over als je browser Do Not Track of Global Privacy Control doorgeeft.</p>
      <p>We bewaren je accountgegevens, advertenties en foto's online. Concepten, recent bekeken artikelen en offline kopieën kunnen op je apparaat staan. Je beheert meldingen via Profiel → Pushmeldingen.</p>
      <p>Pas je naam en district aan via Profiel bewerken. Via Account verwijderen verwijder je je account en gekoppelde marktplaatsgegevens. Foto's worden apart opgeruimd. Kopieën op andere apparaten, in back-ups of bij andere gebruikers kunnen langer bestaan. Wis zo nodig ook je lokale appgegevens.</p>
    </details>
    <details data-policy="terms">
      <summary>Gebruiksvoorwaarden</summary>
      <small>SukuFeni · 28 december 2026</small>
      <p>Gebruik je eigen naam en een bereikbaar e-mailadres. Houd wachtwoorden en codes privé. Bied alleen artikelen aan die je mag verkopen. Gebruik foto's waarvoor je toestemming hebt en vermeld de juiste prijs, conditie en eventuele gebreken.</p>
      <p>Je moet 18 jaar of ouder zijn om een account aan te maken of actief te handelen. Advertenties bekijken kan zonder account. Ben je jonger dan 18? Een ouder of voogd kan via een eigen account zelf de advertentie, het contact en de overdracht regelen.</p>
      <p>{adultContentPolicy}</p>
      <p>{prohibitedTradePolicy} Beheerders kunnen aanbiedingen die deze regels overtreden verwijderen.</p>
      <p>Fraude, spam, misleiding, intimidatie, verboden artikelen en het delen van andermans privégegevens zijn niet toegestaan. We controleren advertentietekst automatisch op signalen van misbruik. Beheerders kunnen advertenties verbergen.</p>
      <p>SukuFeni brengt kopers en verkopers in contact. Jullie regelen zelf betaling, controle en overdracht. Een geaccepteerd bod of bevestigde e-mail is geen betalingsbewijs of identiteitsbewijs.</p>
      <p>Gebruik Meld advertentie bij een verdachte aanbieding. Blokkeer ongewenst contact in het gesprek. Controleer het artikel en de betaling vóór overdracht en spreek af op een veilige plek.</p>
    </details>
  </div>;
}
