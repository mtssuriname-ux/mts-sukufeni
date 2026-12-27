import { Check, Monitor, Smartphone } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useT } from './Locale';

const storageKey = 'sukufeni:layout-mode';
const desktopWidth = '(min-width: 761px)';
const choices = [['auto', 'Automatisch'], ['mobile', 'Mobiel'], ['desktop', 'Desktop']] as const;
type Mode = typeof choices[number][0];

export function MarketplaceLayout() {
  const t = useT();
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved === 'mobile' || saved === 'desktop' ? saved : 'auto';
    } catch { return 'auto'; }
  });
  const [wide, setWide] = useState(() => window.matchMedia(desktopWidth).matches);
  const active = mode === 'auto' ? wide ? 'desktop' : 'mobile' : mode;

  useEffect(() => {
    const query = window.matchMedia(desktopWidth);
    const resize = () => setWide(query.matches);
    resize();
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dataset.marketLayout = active;
    return () => { delete document.documentElement.dataset.marketLayout; };
  }, [active]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !group.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function choose(value: Mode) {
    setMode(value);
    setOpen(false);
    try { localStorage.setItem(storageKey, value); } catch { /* The current view still works. */ }
    trigger.current?.focus();
  }

  const Icon = active === 'desktop' ? Monitor : Smartphone;
  return <div className="market-layout-choice" ref={group}
    onBlur={event => {
      if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !open) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }}>
    <button type="button" className="market-layout-trigger" ref={trigger} aria-label={t('Weergave')}
      title={t('Weergave')} aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
      <Icon aria-hidden />
    </button>
    <div id={id} className="market-layout-options" role="group" aria-label={t('Weergave')} hidden={!open}>
      {choices.map(([value, label]) => <button type="button" key={value} aria-pressed={value === mode} onClick={() => choose(value)}>
        <span>{t(label)}</span>{value === mode && <Check aria-hidden />}
      </button>)}
    </div>
  </div>;
}
