import { LayoutHandle } from './SiteCopyEditor';
import { usePhotoViewer } from './PhotoViewer';
import { Check, Crop, ImagePlus, Pencil, Share2, Trash2, UserRound, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { call, endpoint, errorText, preparePhoto } from './client';
import { Guide } from './Guide';
import { profileImageDimensions, publicProfilePath, type ProfileAppearanceData, type ProfileImageKind } from './marketplace';

const labels = { avatar: 'Profielfoto of logo', cover: 'Omslagfoto' };

export const profilePhotoUrl = (username: string, kind: ProfileImageKind, revision: number) =>
  endpoint('profile-photo', { username, kind, v: String(revision) });

export function ProfileImage({ src, className, label, onOpen }: {
  src: string; className: string; label: string; onOpen?: (trigger: HTMLElement) => void;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  if (!onOpen) return <img className={className} src={src} alt="" onError={() => setFailed(true)} />;
  return <button type="button" className={className + ' profile-photo-trigger'} aria-label={label + ' vergroten'}
    onClick={event => onOpen(event.currentTarget)}>
    <img src={src} alt="" onError={() => setFailed(true)} />
  </button>;
}

export function ProfileAvatar({ src, className, fallback }: { src?: string; className: string; fallback: ReactNode }) {
  return <span className={'avatar-with-fallback ' + className} aria-hidden="true">
    {fallback}
    {src && <ProfileImage key={src} className="profile-avatar-image" src={src} label="" />}
  </span>;
}

export function ProfileCover({ name, company, avatar, cover, action, expandable = false }: {
  name: string; company?: boolean; avatar?: string; cover?: string; action?: ReactNode; expandable?: boolean;
}) {
  const { open, viewer } = usePhotoViewer();
  const letters = name.trim().split(/\s+/).slice(0, company ? 2 : 1).map(word => Array.from(word)[0]).join('').toUpperCase();
  return <div className={'profile-cover' + (company ? ' profile-cover-business' : '')}>
    {cover && <ProfileImage key={cover} className="profile-cover-photo" src={cover} label="Omslagfoto"
      onOpen={expandable ? trigger => open(cover, 'Omslagfoto van ' + name, trigger) : undefined} />}
    <span className="profile-cover-avatar">
      <span aria-hidden="true">{letters || <UserRound />}</span>
      {avatar && <ProfileImage key={avatar} className="profile-avatar-photo" src={avatar} label="Profielfoto"
        onOpen={expandable ? trigger => open(avatar, 'Profielfoto van ' + name, trigger) : undefined} />}
    </span>
    {action && <div className="profile-cover-action site-layout-profile-cover"><LayoutHandle region="profile-cover" />{action}</div>}
    {viewer}
  </div>;
}

const clamp = (number: number, min: number, max: number) => Math.min(max, Math.max(min, number));

function CropPhoto({ file, kind, close, save }: {
  file: File; kind: ProfileImageKind; close: () => void; save: (file: File) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  const dragging = useRef<{ x: number; y: number; centerX: number; centerY: number } | undefined>(undefined);
  const [src, setSrc] = useState('');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ x: .5, y: .5 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [width, height] = profileImageDimensions[kind];
  const ratio = width / height;
  const baseWidth = size.width ? Math.min(size.width, size.height * ratio) : 0;
  const cropWidth = baseWidth / zoom;
  const cropHeight = cropWidth / ratio;
  const bounded = (point: { x: number; y: number }) => size.width ? {
    x: clamp(point.x, cropWidth / (2 * size.width), 1 - cropWidth / (2 * size.width)),
    y: clamp(point.y, cropHeight / (2 * size.height), 1 - cropHeight / (2 * size.height)),
  } : point;
  const point = bounded(center);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    const modal = dialog.current!;
    modal.showModal();
    return () => { modal.close(); URL.revokeObjectURL(url); };
  }, [file]);

  async function apply() {
    if (!photo.current || !cropWidth) return;
    setBusy(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Bijsnijden is niet beschikbaar.');
      ctx.drawImage(photo.current, point.x * size.width - cropWidth / 2, point.y * size.height - cropHeight / 2,
        cropWidth, cropHeight, 0, 0, width, height);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', .85));
      if (!blob) throw new Error('Deze afbeelding kon niet worden opgeslagen.');
      save(new File([blob], kind + (blob.type === 'image/webp' ? '.webp' : '.png'), { type: blob.type }));
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="profile-crop-dialog" aria-label={labels[kind] + ' bijsnijden'}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <div className="profile-crop-title"><h2>{labels[kind]} bijsnijden</h2><Guide screen="profile-crop" />
      <button className="text-button" type="button" aria-label="Bijsnijden sluiten" onClick={close} disabled={busy}><X aria-hidden /></button>
    </div>
    <p>Sleep de foto om het belangrijkste deel in het kader te zetten.</p>
    <div className="profile-crop-window" ref={frame} style={{ aspectRatio: ratio }} onPointerDown={event => {
      event.currentTarget.setPointerCapture(event.pointerId);
      dragging.current = { x: event.clientX, y: event.clientY, centerX: point.x, centerY: point.y };
    }} onPointerMove={event => {
      const origin = dragging.current;
      if (!origin || !frame.current || !size.width) return;
      const frameWidth = frame.current.clientWidth;
      const motion = cropWidth / frameWidth;
      setCenter(bounded({ x: origin.centerX - (event.clientX - origin.x) * motion / size.width,
        y: origin.centerY - (event.clientY - origin.y) * motion / size.height }));
    }} onPointerUp={() => { dragging.current = undefined; }} onLostPointerCapture={() => { dragging.current = undefined; }}>
      {src && <img ref={photo} src={src} alt="" draggable={false}
        onLoad={event => setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
        style={cropWidth ? { width: `${size.width / cropWidth * 100}%`, height: `${size.height / cropHeight * 100}%`,
          left: `${(0.5 - point.x * size.width / cropWidth) * 100}%`,
          top: `${(0.5 - point.y * size.height / cropHeight) * 100}%` } : { visibility: 'hidden' }} />}
    </div>
    <div className="profile-crop-controls">
      <label>Zoom<input type="range" min="1" max="3" step=".05" value={zoom} onChange={event => {
        setCenter(point); setZoom(Number(event.target.value));
      }} /></label>
      <label>Horizontaal<input type="range" min={cropWidth / (2 * (size.width || 1))}
        max={1 - cropWidth / (2 * (size.width || 1))} step=".001" value={point.x}
        onChange={event => setCenter({ ...point, x: Number(event.target.value) })} /></label>
      <label>Verticaal<input type="range" min={cropHeight / (2 * (size.height || 1))}
        max={1 - cropHeight / (2 * (size.height || 1))} step=".001" value={point.y}
        onChange={event => setCenter({ ...point, y: Number(event.target.value) })} /></label>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <button type="button" className="primary" onClick={() => void apply()} disabled={busy || !cropWidth}>
      <Crop aria-hidden /> Gebruik deze foto
    </button>
  </dialog>;
}

function usePreview(file?: File) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = file ? URL.createObjectURL(file) : '';
    setUrl(next);
    return () => { if (next) URL.revokeObjectURL(next); };
  }, [file]);
  return url;
}

export function ProfileAppearanceEditor({ username, name, company, onBack }: {
  username: string; name: string; company: boolean; onBack: () => void;
}) {
  const [info, setInfo] = useState<ProfileAppearanceData>();
  const [bio, setBio] = useState('');
  const [pending, setPending] = useState<Partial<Record<ProfileImageKind, File | null>>>({});
  const [crop, setCrop] = useState<{ kind: ProfileImageKind; file: File }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const avatarPreview = usePreview(pending.avatar ?? undefined);
  const coverPreview = usePreview(pending.cover ?? undefined);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    call<ProfileAppearanceData>('profile-appearance', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setInfo(data); setBio(data.bio); setError(''); } })
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [reload]);

  async function choose(kind: ProfileImageKind, file?: File) {
    if (!file) return;
    setBusy(true); setError(''); setMessage('');
    try { setCrop({ kind, file: await preparePhoto(file) }); }
    catch (error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!info || busy) return;
    setBusy(true); setError(''); setMessage('');
    const form = new FormData();
    form.set('bio', bio);
    form.set('revision', String(info.revision));
    for (const kind of ['avatar', 'cover'] as const) {
      const value = pending[kind];
      if (value) form.set(kind, value);
      else if (value === null) form.set('remove_' + kind, '1');
    }
    try {
      const saved = await call<ProfileAppearanceData>('profile-appearance', { method: 'POST', body: form });
      setInfo(saved); setPending({}); setBio(saved.bio); setMessage('Profiel opgeslagen.');
      window.dispatchEvent(new Event('sukufeni:profile-appearance-saved'));
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const currentUrl = (kind: ProfileImageKind) => info?.[kind] && pending[kind] !== null
    ? profilePhotoUrl(username, kind, info.revision) : undefined;

  return <section className="profile-appearance-editor" data-guide="profile-appearance">
    <button className="text-button back" type="button" onClick={onBack}>Terug naar profiel bewerken</button>
    <h1>Profielfoto en omslag</h1>
    <p>Deze afbeeldingen en je bio zijn zichtbaar op je openbare profiel.</p>
    <ProfileCover name={name} company={company}
      avatar={avatarPreview || currentUrl('avatar')} cover={coverPreview || currentUrl('cover')} />
    {info ? <form onSubmit={submit}>
      {(['cover', 'avatar'] as const).map(kind => <div className="profile-media-row" key={kind}>
        <ImagePlus aria-hidden /><div><strong>{labels[kind]}</strong>
          <small>{kind === 'cover' ? 'Brede foto bovenaan je profiel.' : 'Vierkante afbeelding, rond getoond.'}</small>
        </div>
        <label className="secondary profile-file-button"><Pencil aria-hidden /> Wijzigen
          <input type="file" aria-label={labels[kind] + ' wijzigen'} accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
            const file = event.target.files?.[0]; event.target.value = ''; void choose(kind, file);
          }} />
        </label>
        {(pending[kind] || currentUrl(kind)) && <button className="text-button" type="button" disabled={busy}
          aria-label={labels[kind] + ' verwijderen'} onClick={() => { setPending(current => ({ ...current, [kind]: null })); setMessage(''); }}>
          <Trash2 aria-hidden />
        </button>}
      </div>)}
      <label>Korte bio <small>optioneel</small><textarea rows={2} maxLength={160} value={bio} onChange={event => setBio(event.target.value)} /></label>
      {message && <p role="status" className="market-save-status">{message}</p>}
      <a className="secondary" href={publicProfilePath(username)} data-public-profile><Share2 aria-hidden /> Bekijk openbaar profiel</a>
      <button className="primary" disabled={busy}><Check aria-hidden /> {busy ? 'Opslaan…' : 'Profiel opslaan'}</button>
    </form> : !error && <p role="status">Profiel laden…</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {!info && error && <button type="button" className="secondary" onClick={() => setReload(value => value + 1)}>Probeer opnieuw</button>}
    {crop && <CropPhoto file={crop.file} kind={crop.kind} close={() => setCrop(undefined)}
      save={file => { setPending(current => ({ ...current, [crop.kind]: file })); setCrop(undefined); }} />}
  </section>;
}
