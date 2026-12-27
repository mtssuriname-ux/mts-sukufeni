import { useT } from './Locale';
import { CopyAction, EditableCopy } from './SiteCopyEditor';
import { Maximize, Minimize, Play, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Guide } from './Guide';
import './home-explainer.css';

const durationSeconds = 48;
const videoSource = '/media/sukufeni-intro.mp4?v=4';
const poster = '/media/sukufeni-intro.webp?v=4';

type MobileVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
type LockableOrientation = ScreenOrientation & { lock?: (orientation: 'landscape') => Promise<void> };

export function HomeExplainer() {
  const t = useT();
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const video = useRef<MobileVideo>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const orientationLocked = useRef(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [remaining, setRemaining] = useState(durationSeconds);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const player = panel.current;
    function syncFullscreen() {
      const active = document.fullscreenElement === player;
      setFullscreen(active);
      if (!active && orientationLocked.current) {
        screen.orientation?.unlock?.();
        orientationLocked.current = false;
      }
    }
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      if (orientationLocked.current) screen.orientation?.unlock?.();
    };
  }, []);

  function updateTime(player: HTMLVideoElement) {
    if (Number.isFinite(player.duration)) {
      setRemaining(Math.max(0, Math.ceil(player.duration - player.currentTime)));
    }
  }

  async function enterFullscreen(allowNativeVideo: boolean) {
    const stage = panel.current;
    if (!stage || !dialog.current?.open) return;
    if (document.fullscreenEnabled && stage.requestFullscreen) {
      try {
        await stage.requestFullscreen();
        const orientation = screen.orientation as LockableOrientation | undefined;
        if (orientation?.lock && matchMedia('(pointer: coarse)').matches) {
          try {
            await orientation.lock('landscape');
            if (document.fullscreenElement === stage) orientationLocked.current = true;
            else orientation.unlock?.();
          } catch { /* The viewer can rotate the device manually. */ }
        }
        return;
      } catch { /* The dialog can fill the browser viewport. */ }
    }
    if (allowNativeVideo && video.current?.webkitEnterFullscreen) {
      try { video.current.webkitEnterFullscreen(); } catch { /* Inline controls remain available. */ }
    }
  }

  function play() {
    const player = video.current;
    if (!player) return;
    if (!player.getAttribute('src')) player.src = videoSource;
    void player.play().catch(() => { /* The native play button can restart playback. */ });
  }

  function open() {
    if (!dialog.current || dialog.current.open) return;
    setFailed(false);
    dialog.current.showModal();
    play();
    void enterFullscreen(true);
  }

  function close() {
    const player = video.current;
    if (player) {
      player.pause();
      if (player.readyState > 0) player.currentTime = 0;
    }
    setRemaining(durationSeconds);
    requestAnimationFrame(() => openButton.current?.focus({ preventScroll: true }));
  }

  async function requestClose() {
    if (document.fullscreenElement === panel.current) {
      try { await document.exitFullscreen(); } catch { /* Still close the dialog. */ }
    }
    dialog.current?.close();
  }

  function toggleFullscreen() {
    if (document.fullscreenElement === panel.current) void document.exitFullscreen().catch(() => {});
    else void enterFullscreen(true);
  }

  return <>
    <section className="home-explainer intro-compact" aria-label="Introductie van SukuFeni">
      <CopyAction copyId="intro-open" type="button" className="intro-open" ref={openButton} onClick={open} aria-haspopup="dialog">
        <span className="intro-open-text"><strong><Play aria-hidden /> <EditableCopy id="intro-open" insideAction /></strong>
          <small>0:{durationSeconds}</small></span>
      </CopyAction>
    </section>
    {createPortal(<dialog ref={dialog} className="intro-dialog" data-guide="intro-video" aria-labelledby={title}
      onClose={close} onClick={event => { if (event.target === dialog.current) void requestClose(); }}>
      <div className="intro-player" ref={panel}>
        <header className="intro-player-header">
          <h2 id={title}><EditableCopy id="intro-caption" /></h2>
          <span className="intro-time">{remaining ? `0:${String(remaining).padStart(2, '0')} resterend` : 'Afgelopen'}</span>
          <Guide screen="intro-video" />
          <button type="button" className="intro-fullscreen" onClick={toggleFullscreen}
            aria-label={fullscreen ? 'Volledig scherm verlaten' : 'Volledig scherm'}
            title={fullscreen ? 'Volledig scherm verlaten' : 'Volledig scherm'}>
            {fullscreen ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
          </button>
          <button type="button" className="intro-close" aria-label="Sluit introductie" onClick={() => void requestClose()}><X aria-hidden /></button>
        </header>
        <video ref={video} poster={poster} controls playsInline preload="none"
          aria-label="Uitlegvideo over zoeken, verkopen en bedrijven vinden"
          onLoadedMetadata={event => updateTime(event.currentTarget)}
          onTimeUpdate={event => updateTime(event.currentTarget)}
          onError={() => setFailed(true)}>
          <track kind="captions" src="/media/sukufeni-intro-nl.vtt?v=4" srcLang="nl" label="Nederlands" />
        </video>
        <p className="intro-rotation">Draai je telefoon voor breed beeld</p>
        {failed && <p className="intro-error" role="status">De video kon niet laden. <button type="button" onClick={() => {
          setFailed(false);
          video.current?.load();
          play();
        }}>{t("Probeer opnieuw")}</button></p>}
      </div>
    </dialog>, document.body)}
  </>;
}
