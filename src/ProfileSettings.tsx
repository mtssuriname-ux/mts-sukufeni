import { useT } from './Locale';
import { ImagePlus } from 'lucide-react';
import { ProfileAppearanceEditor } from './ProfileAppearance';
import { say } from './Feni';
import { useEffect, useState, type FormEvent } from 'react';
import { districts } from './catalog';
import { call, errorText, post } from './client';
import { Options } from './Seller';
import { AccountType, BusinessFields } from './MarketplaceProfiles';
import { blankBusiness, type BusinessInfo } from './marketplace';

export type ProfileDetails = { owner_id?: string; admin?: boolean; nameConfirmed?: boolean; name: string; username: string; district: string; business?: BusinessInfo | null };

export function ProfileSettings({ profile, email, onSave, startAppearance = false, onAppearanceBack }: {
  startAppearance?: boolean; onAppearanceBack?: () => void;
  profile: ProfileDetails; email: string; onSave: (profile: ProfileDetails) => void;
}) {
  const t = useT();
  const [editAppearance, setEditAppearance] = useState(startAppearance);
  const [name, setName] = useState(profile.name);
  const [nameConfirmed, setNameConfirmed] = useState(!!profile.nameConfirmed);
  const [username, setUsername] = useState(profile.username);
  const [district, setDistrict] = useState(profile.district);
  const [isBusiness, setIsBusiness] = useState(!!profile.business);
  const [business, setBusiness] = useState(profile.business ?? blankBusiness);
  const [confirmed, setConfirmed] = useState(!!profile.business);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setName(profile.name); setNameConfirmed(!!profile.nameConfirmed); setUsername(profile.username); setDistrict(profile.district);
    setIsBusiness(!!profile.business); setBusiness(profile.business ?? blankBusiness); setConfirmed(!!profile.business);
  }, [profile.name, profile.nameConfirmed, profile.username, profile.district, profile.business]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const saved = await call<ProfileDetails>('profile', post({ name: name.trim(), nameConfirmed, username: username.trim(), district, business: isBusiness ? { ...business, enable_whatsapp: !!business.whatsapp_enabled, confirmed } : null }));
      setUsername(saved.username);
      setDistrict(saved.district);
      onSave(saved);
      say('Profiel opgeslagen.');
    } catch (error) {
      say("Dat is niet gelukt. Bekijk de melding op deze pagina.", "oops");
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  if (editAppearance && profile.username) return <ProfileAppearanceEditor username={profile.username}
    name={profile.business?.business_name ?? profile.username} company={!!profile.business}
    onBack={onAppearanceBack ?? (() => setEditAppearance(false))} />;

  return <section>
    <h1>{t("Profiel bewerken")}</h1>
    {profile.username && <button type="button" className="secondary profile-appearance-link"
      onClick={() => setEditAppearance(true)}><ImagePlus aria-hidden /> Profielfoto en omslag</button>}
    <form onSubmit={save}>
      <label>{t("Openbare gebruikersnaam")}<input autoComplete="username" autoCapitalize="none" spellCheck={false}
        required minLength={3} maxLength={24} pattern={'[A-Za-z][A-Za-z0-9_\\-]{1,22}[A-Za-z0-9]'} value={username}
        onChange={event => { setUsername(event.target.value); }} />
        <small className="field-hint">Dit zien anderen bij je advertenties en gesprekken.</small>
      </label>
      <label>Officiële naam<input name="name" autoComplete="name" required maxLength={60}
        value={name} onChange={event => { setName(event.target.value); setNameConfirmed(false); }} />
        <small className="field-hint">Gebruik je echte naam om mee te dingen naar prijzen bij acties in de SukuFeni-groep. Je openbare gebruikersnaam blijft apart.</small>
      </label>
      <label className="checkbox"><input type="checkbox" name="nameConfirmed" checked={nameConfirmed}
        onChange={event => setNameConfirmed(event.target.checked)} /> Dit is mijn echte naam</label>
      <label>District (optioneel)<select value={district} onChange={event => { setDistrict(event.target.value); }}>
        <Options choices={districts} empty="Selecteer een district" />
      </select></label>
      <p>E-mailadres voor inloggen<br /><strong>{email}</strong></p>
      <AccountType business={isBusiness} onChange={value => { setIsBusiness(value); setConfirmed(false); }} />
      {isBusiness && <><h2>Openbare bedrijfsgegevens</h2><BusinessFields value={business} onChange={setBusiness}
        confirmed={confirmed} onConfirm={setConfirmed} /></>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Opslaan…' : 'Profiel opslaan'}</button>
    </form>
  </section>;
}
