import { useEffect, useState } from 'react';
import { call, errorText, post } from './client';

const options = [
  ['activity', 'Berichten, biedingen, deals, beoordelingen en bestellingen'],
  ['favorites', 'Favorieten van mijn advertenties en verkopersprofiel'],
  ['matches', 'Passende advertenties'],
  ['opportunities', 'Dagoverzicht verkoopkansen'],
] as const;
type Preferences = Record<(typeof options)[number][0], boolean>;
type Settings = { preferences: Preferences; verified: boolean; available: boolean };

export function NotificationEmailSettings() {
  const [settings, setSettings] = useState<Settings>();
  const [preferences, setPreferences] = useState<Preferences>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    call<Settings>('notification-email', { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setSettings(data);
      setPreferences(data.preferences);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(errorText(reason));
    });
    return () => controller.abort();
  }, [retry]);

  async function save() {
    if (!preferences || busy) return;
    setBusy(true);
    setError('');
    try {
      await call('notification-email', post(preferences));
      setSettings(current => current && { ...current, preferences });
      setSaved(true);
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return <section className="push-settings notification-email-settings" aria-labelledby="notification-email-title">
    <h2 id="notification-email-title">Meldingen per e-mail</h2>
    {!preferences && !error && <p role="status">E-mailvoorkeuren laden…</p>}
    {settings && !settings.verified && <p>Bevestig je e-mailadres om meldingen per e-mail te ontvangen.</p>}
    {settings && !settings.available && <p>De maildienst is momenteel niet beschikbaar.</p>}
    {preferences && <fieldset disabled={busy}>
      <legend>Waarover wil je e-mail krijgen?</legend>
      {options.map(([topic, label]) => <label key={topic} className="checkbox">
        <input type="checkbox" checked={preferences[topic]} disabled={!settings?.verified && !preferences[topic]}
          onChange={event => {
            setSaved(false);
            setPreferences({ ...preferences, [topic]: event.target.checked });
          }} />{label}
      </label>)}
    </fieldset>}
    {error && <p className="error" role="alert">{error}</p>}
    {error && !preferences && <button type="button" className="secondary" onClick={() => {
      setError('');
      setRetry(value => value + 1);
    }}>Probeer opnieuw</button>}
    {preferences && <button type="button" className="secondary" disabled={busy ||
      (!settings?.verified && Object.values(preferences).some(Boolean)) ||
      options.every(([topic]) => preferences[topic] === settings?.preferences[topic])}
      onClick={() => void save()}>E-mailvoorkeuren opslaan</button>}
    {saved && <p role="status">E-mailvoorkeuren opgeslagen.</p>}
  </section>;
}
