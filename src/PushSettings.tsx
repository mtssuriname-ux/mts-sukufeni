import { phone, android } from './PhoneAlerts';
import { say } from './Feni';
import { useEffect, useState } from 'react';
import { registerWebWorker } from './offline';
import { Capacitor } from '@capacitor/core';
import { categories } from './catalog';
import { call, errorText, post } from './client';
import { NotificationEmailSettings } from './NotificationEmailSettings';

type Preferences = { chatAlerts:boolean; buyerMatches: boolean; sellerOpportunities: boolean; registrationAlerts: boolean; favoriteAlerts: boolean; categories: string[] };
type DeviceState = ({ enabled: true } & Preferences) | { enabled: false };
const supported = () => !Capacitor.isNativePlatform() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const categorized = Object.keys(categories);

function publicKeyBytes(key: string) {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), char => char.charCodeAt(0));
}

export async function disableCurrentPush() {
  if (android) return phone.disable().catch(()=>{});
  if (!supported()) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  try {
    await call('push', { ...post({ operation: 'disable', endpoint: subscription.endpoint }), signal: AbortSignal.timeout(4_000) });
  } finally {
    await subscription.unsubscribe();
  }
}

export function PushSettings() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [publicKey, setPublicKey] = useState<string>();
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => supported() ? Notification.permission : 'unsupported');
  const [enabled, setEnabled] = useState(false);
  const [registrationAccess, setRegistrationAccess] = useState(false);
  const [registrationEmail, setRegistrationEmail] = useState(false);
  const [reload, setReload] = useState(0);
  const [prefs, setPrefs] = useState<Preferences>({ chatAlerts:true, buyerMatches: true, sellerOpportunities: false, registrationAlerts: true, favoriteAlerts: true, categories: [] });
  const [all, setAll] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const settings = await call<{ publicKey: string | null; registrationAccess: boolean; registrationEmail: boolean }>('push', { signal: controller.signal });
      if (controller.signal.aborted) return;
      setRegistrationAccess(settings.registrationAccess === true);
      setRegistrationEmail(settings.registrationEmail === true);
      if (!supported()) return;
      if (!settings.publicKey) throw new Error('Pushmeldingen zijn tijdelijk niet beschikbaar.');
      const reg = await registerWebWorker();
      if (!reg) throw new Error('Pushmeldingen konden niet worden gestart. Open SukuFeni opnieuw en probeer het nog eens.');
      const ready = reg.active ? reg : await navigator.serviceWorker.ready;
      if (controller.signal.aborted) return;
      const subscription = await ready.pushManager.getSubscription();
      const state = subscription && await call<DeviceState>('push', {
        ...post({ operation: 'status', endpoint: subscription.endpoint }), signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setRegistration(ready);
      setPublicKey(settings.publicKey);
      if (state?.enabled) {
        setEnabled(true);
        setPrefs({ chatAlerts:state.chatAlerts??false, buyerMatches: state.buyerMatches, sellerOpportunities: state.sellerOpportunities, registrationAlerts: state.registrationAlerts ?? settings.registrationAccess, favoriteAlerts: state.favoriteAlerts === true, categories: state.categories });
        setAll(state.categories.length === 0);
      }
    }
    load().catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    function updatePermission() {
      if (supported()) setPermission(Notification.permission);
    }
    window.addEventListener('focus', updatePermission);
    return () => window.removeEventListener('focus', updatePermission);
  }, []);

  async function change(operation: 'enable' | 'disable' | 'test' | 'test-registration') {
    if (!registration || !publicKey) return;
    setBusy(true);
    setError('');
    try {
      if (operation === 'disable') {
        await disableCurrentPush();
        setEnabled(false);
        say('Pushmeldingen staan uit op dit apparaat.');
        return;
      }
      if (operation === 'enable' && !prefs.chatAlerts && !prefs.buyerMatches && !prefs.sellerOpportunities && !prefs.favoriteAlerts && !(registrationAccess && prefs.registrationAlerts)) {
        throw new Error('Kies ten minste één soort melding.');
      }
      if (operation === 'enable' && prefs.sellerOpportunities && !all && !prefs.categories.length) {
        throw new Error('Kies minstens één categorie of kies alle categorieën.');
      }
      const granted = operation === 'enable' && Notification.permission !== 'granted'
        ? await Notification.requestPermission() : Notification.permission;
      setPermission(granted);
      if (granted !== 'granted') throw new Error('Geef SukuFeni toestemming voor meldingen in je browserinstellingen.');
      let subscription = await registration.pushManager.getSubscription();
      if (operation === 'enable') {
        const key = publicKeyBytes(publicKey);
        const storedKey = subscription?.options?.applicationServerKey;
        const existingKey = storedKey && new Uint8Array(storedKey);
        const changedKey = existingKey && (existingKey.length !== key.length || existingKey.some((value, index) => value !== key[index]));
        if (subscription && changedKey) {
          await disableCurrentPush();
          subscription = null;
        }
        if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      if (!subscription) throw new Error('Schakel pushmeldingen opnieuw in.');
      if (operation === 'test' || operation === 'test-registration') {
        try {
          await call('push', post({ operation, endpoint: subscription.endpoint }));
        } catch (error) {
          // The server removes expired subscriptions. Clear the browser copy so Enable renews it.
          const state = await call<DeviceState>('push', post({ operation: 'status', endpoint: subscription.endpoint })).catch(() => undefined);
          if (state && !state.enabled) {
            await subscription.unsubscribe().catch(() => {});
            setEnabled(false);
          }
          throw error;
        }
        say('Testmelding aangeboden aan de pushdienst.');
        return;
      }
      await call('push', post({
        operation, endpoint: subscription.endpoint, keys: subscription.toJSON().keys,
        chatAlerts:prefs.chatAlerts, buyerMatches: prefs.buyerMatches, sellerOpportunities: prefs.sellerOpportunities, registrationAlerts: registrationAccess && prefs.registrationAlerts, favoriteAlerts: prefs.favoriteAlerts, categoryKeys: all ? [] : prefs.categories,
      }));
      setEnabled(true);
      say('Pushinstellingen opgeslagen voor dit apparaat.');
    } catch (error) {
      say("Dat is niet gelukt. Bekijk de melding op deze pagina.", "oops");
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <section data-guide="push">
    <h1>Notificaties</h1>
    <p>Kies per onderwerp pushmeldingen, e-mail of beide.</p>
    {registrationAccess && <p><strong>E-mail bij nieuwe registraties</strong><br />
      {registrationEmail ? 'Actief op je bevestigde beheeradres.' : 'Momenteel niet beschikbaar.'}
    </p>}
    {error && <p className="error" role="alert">{error}</p>}
    {error && !registration && <button type="button" className="secondary" onClick={() => {
      setError('');
      setReload(value => value + 1);
    }}>Probeer opnieuw</button>}
    <h2>Pushmeldingen op dit apparaat</h2>
    {permission === 'unsupported' ? <p className="empty">Pushmeldingen zijn hier niet beschikbaar. Open SukuFeni in een ondersteunde browser. Op iPhone open je SukuFeni via het beginscherm.</p> :
      <div className="push-settings">
        <p role="status">Dit apparaat: <strong>{enabled && permission === 'granted' ? 'Ingeschakeld' : 'Uitgeschakeld'}</strong></p>
        {permission === 'denied' && <p>Sta meldingen voor SukuFeni toe in de instellingen van je toestel of browser. Open SukuFeni daarna opnieuw.</p>}
        <fieldset disabled={busy || !registration}>
          <legend>Waarover wil je meldingen?</legend>
          {registrationAccess && <label className="checkbox"><input type="checkbox" checked={prefs.registrationAlerts}
            onChange={event => setPrefs({ ...prefs, registrationAlerts: event.target.checked })} /> Nieuwe aanmeldingen</label>}
          <label className="checkbox"><input type="checkbox" checked={prefs.chatAlerts} onChange={e => setPrefs({...prefs,chatAlerts:e.target.checked})}/> Berichten, biedingen, deals, beoordelingen en bestellingen</label>
          <label className="checkbox"><input type="checkbox" checked={prefs.favoriteAlerts} onChange={e => setPrefs({...prefs,favoriteAlerts:e.target.checked})}/> Favorieten van mijn advertenties en verkopersprofiel</label>
          <label className="checkbox"><input type="checkbox" checked={prefs.buyerMatches} onChange={e => setPrefs({ ...prefs, buyerMatches: e.target.checked })} /> Passende advertenties</label>
          <label className="checkbox"><input type="checkbox" checked={prefs.sellerOpportunities} onChange={e => setPrefs({ ...prefs, sellerOpportunities: e.target.checked })} /> Dagoverzicht verkoopkansen</label>
          {prefs.sellerOpportunities && <>
            <label className="checkbox"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Alle categorieën</label>
            {!all && categorized.map(category => <label key={category} className="checkbox">
              <input type="checkbox" checked={prefs.categories.includes(category)} onChange={e => setPrefs({
                ...prefs, categories: e.target.checked ? [...prefs.categories, category] : prefs.categories.filter(value => value !== category),
              })} />{category}
            </label>)}
          </>}
        </fieldset>
        <button className="primary" disabled={busy || !registration || permission === 'denied'} onClick={() => void change('enable')}>
          {enabled ? 'Voorkeuren opslaan' : 'Schakel pushmeldingen in'}
        </button>
        {enabled && <>
          <button className="secondary" disabled={busy || permission !== 'granted'} onClick={() => void change('test')}>Stuur testmelding</button>
          {registrationAccess && prefs.registrationAlerts && <button className="secondary registration-push-test"
            disabled={busy || permission !== 'granted'} onClick={() => void change('test-registration')}>Test aanmeldingsmelding</button>}
          <button className="text-button centered" disabled={busy} onClick={() => void change('disable')}>Uitschakelen op dit apparaat</button>
        </>}
      </div>}
    <NotificationEmailSettings />
  </section>;
}
