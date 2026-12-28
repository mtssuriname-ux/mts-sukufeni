import { Link2, Share2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { call } from './client';
import { Guide } from './Guide';
import { InvitationShareControls } from './ReferralCampaign';
import { profileShareLink } from './referrals';
import { profilePreviewImage } from './profileShare';

export function ProfileShareDialog({ username, name, company, bio, revision, showInvitation, close }: {
  username: string; name: string; company: boolean; bio?: string; revision?: number; showInvitation: boolean; close: () => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  const [invitation, setInvitation] = useState<{ code?: string }>();
  const link = profileShareLink(username);
  const image = revision === undefined ? '/icons/baiseri-512.png' : profilePreviewImage(username, revision);
  const canShare = typeof navigator.share === 'function';

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (!showInvitation) return;
    const controller = new AbortController();
    void call<{ code?: string }>('referrals', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setInvitation(data); })
      .catch(() => { if (!controller.signal.aborted) setInvitation({}); });
    return () => controller.abort();
  }, [showInvitation]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setNotice('Profiellink gekopieerd.');
    } catch {
      input.current?.focus();
      input.current?.select();
      setNotice('Kopieer de geselecteerde link.');
    }
  }

  async function share() {
    try {
      await navigator.share({ title: name + ' op SukuFeni', text: bio || undefined, url: link });
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) {
        setNotice('Delen is hier niet beschikbaar. Kies Kopieer link.');
      }
    }
  }

  return <dialog ref={dialog} className="storefront-category-sheet profile-share-sheet" data-guide="profile-share"
    aria-labelledby={title} onClose={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="storefront-category-header">
      <h2 id={title}>{company ? 'Winkel delen' : 'Profiel delen'}</h2>
      <Guide screen="profile-share" />
      <button type="button" className="secondary storefront-category-close" aria-label="Sluit deelvenster" onClick={() => dialog.current?.close()}>
        <X aria-hidden />
      </button>
    </div>
    <div className="profile-share-card">
      <img src={image} alt="" />
      <div><strong>{name}</strong>{bio && <p>{bio}</p>}</div>
    </div>
    <label>Openbare link<input ref={input} readOnly value={link} onFocus={event => event.target.select()} /></label>
    <div className="profile-share-actions">
      {canShare && <button type="button" className="primary profile-send-link" onClick={() => void share()}><Share2 size={18} aria-hidden />Delen via…</button>}
      <button type="button" className={canShare ? 'secondary profile-copy-link' : 'primary profile-copy-link'}
        onClick={() => void copy()}><Link2 size={18} aria-hidden />Kopieer link</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {showInvitation && <section className="profile-share-invitations" aria-label="Vrienden uitnodigen">
      <h3>Vrienden uitnodigen</h3>
      {invitation?.code ? <InvitationShareControls code={invitation.code} copyCode /> :
        <p role="status">{invitation ? 'Uitnodigingscode niet beschikbaar. Open het deelvenster opnieuw om het nog eens te proberen.' : 'Uitnodigingscode laden…'}</p>}
    </section>}
  </dialog>;
}
