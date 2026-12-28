import { Capacitor,registerPlugin,type PluginListenerHandle } from '@capacitor/core';
import { useEffect,useState } from 'react';
import { errorText } from './client';

const names={chats:'Berichten, biedingen, deals, beoordelingen en bestellingen',matches:'Passende advertenties',opportunities:'Nieuwe verkoopkansen'};
type Tab=keyof typeof names;
type Choices=Record<Tab,boolean>;
export const android=Capacitor.getPlatform()==='android';
export const phone=registerPlugin<{
  reconnect(data:{owner:string}):Promise<void>;
  settings(data:{owner:string}):Promise<Choices & {enabled:boolean;ready:boolean}>;
  enable(data:Choices & {owner:string}):Promise<void>;
  disable():Promise<void>;
  test():Promise<void>;
  addListener(event:'openAlert',callback:(data:{tab:Tab;thread?:string})=>void):Promise<PluginListenerHandle>;
}>('PhoneAlerts');

export function AndroidAlerts({owner}:{owner:string}){
  const [choices,setChoices]=useState<Choices>({chats:true,matches:true,opportunities:false});
  const [enabled,setEnabled]=useState(false);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(true);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let live=true;
    phone.settings({owner}).then(({enabled,ready,...prefs})=>{
      if(!live)return;
      setEnabled(enabled);
      setReady(ready);
      if(enabled)setChoices(prefs);
    }).catch(()=>setMessage('Werk de app bij om meldingen te gebruiken.')).finally(()=>setBusy(false));
    return ()=>{live=false};
  },[owner]);
  useEffect(()=>{
    if(!enabled||ready)return;
    const timer=setInterval(()=>phone.settings({owner}).then(result=>setReady(result.ready)).catch(()=>{}),5000);
    return ()=>clearInterval(timer);
  },[enabled,ready,owner]);
  async function run(action:'enable'|'disable'|'test'){
    setBusy(true);
    try{
      if(action==='enable')await phone.enable({owner,...choices});
      else await phone[action]();
      if(action!=='test')setEnabled(action==='enable');
      setMessage(action==='test'?'Lokale testmelding aangemaakt. Dit test alleen de weergave op je telefoon.':action==='enable'?'Je voorkeuren zijn opgeslagen.':'Meldingen uitgeschakeld.');
    }catch(e){setMessage(errorText(e))}finally{setBusy(false)}
  }
  return <section data-guide="push"><h1>Meldingen op je telefoon</h1>
    <p>{enabled ? ready ? 'Pushmeldingen zijn ingesteld. Android controleert ook periodiek op gemiste meldingen.' : 'Android controleert ongeveer elke 15 minuten. Bij batterijbesparing kan dit langer duren.' : 'Kies welke meldingen je op deze telefoon wilt ontvangen.'}</p>
    <div className="push-settings">
      {(Object.keys(names) as Tab[]).map(tab=><label key={tab} className="checkbox"><input type="checkbox" disabled={busy} checked={choices[tab]} onChange={e=>setChoices({...choices,[tab]:e.target.checked})}/>{names[tab]}</label>)}
      <button className="primary" disabled={busy||!Object.values(choices).some(Boolean)} onClick={()=>run('enable')}>{enabled?'Voorkeuren opslaan':'Meldingen inschakelen'}</button>
      {enabled && <><button className="secondary" disabled={busy} onClick={()=>run('test')}>Stuur testmelding</button>
        <button disabled={busy} onClick={()=>run('disable')}>Meldingen uitschakelen</button></>}
      <p role="status">{message}</p>
    </div>
  </section>
}
