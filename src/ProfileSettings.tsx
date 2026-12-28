import { fullNameError, hasFullName } from './fullName';
import { useT } from './Locale';
import { ImagePlus } from 'lucide-react';
import { ProfileAppearanceEditor } from './ProfileAppearance';
import { say } from './Feni';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { districts } from './catalog';
import { call, errorText, post } from './client';
import { Options } from './Seller';
import { AccountType, BusinessFields } from './MarketplaceProfiles';
import { blankBusiness, type BusinessInfo } from './marketplace';

export type ProfileDetails = { owner_id?: string; admin?: boolean; name: string; username: string; avatar_revision?: number | null; district: string; business?: BusinessInfo | null };

export function ProfileSettings({ profile, email, onSave, startAppearance = false, onAppearanceBack, focusName = false }: {
  focusName?: boolean; startAppearance?: boolean; onAppearanceBack?: () => void;
  profile: ProfileDetails; email: string; onSave: (profile: ProfileDetails) => void;
}) {
  const t = useT();
  const [editAppearance, setEditAppearance] = useState(startAppearance);
  const nameField = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(profile.name);
  const [username, setUsername] = useState(profile.username);
  const [district, setDistrict] = useState(profile.district);
  const [isBusiness, setIsBusiness] = useState(!!profile.business);
  const [business, setBusiness] = useState(profile.business ?? blankBusiness);
  const [confirmed, setConfirmed] = useState(!!profile.business);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setName(profile.name); setUsername(profile.username); setDistrict(profile.district);
    setIsBusiness(!!profile.business); setBusiness(profile.business ?? blankBusiness); setConfirmed(!!profile.business);
  }, [profile.name, profile.username, profile.district, profile.business]);

  useEffect(() => { if (focusName) nameField.current?.focus(); }, [focusName]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (name.trim() !== profile.name && !hasFullName(name)) {
      setError(t(fullNameError));
      nameField.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const saved = await call<ProfileDetails>('profile', post({ name: name.trim(), username: username.trim(), district, business: isBusiness ? { ...business, enable_whatsapp: !!business.whatsapp_enabled, confirmed } : null }));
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
      <label>Officiële naam<input ref={nameField} name="name" autoComplete="name" required maxLength={60}
        value={name} onChange={event => setName(event.target.value)} />
        <small className="field-hint">Vul je echte voornaam en achternaam in, met minstens twee woorden. Bij winst controleren we of de naam bij je account klopt. Je openbare gebruikersnaam blijft apart.</small>
      </label>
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
