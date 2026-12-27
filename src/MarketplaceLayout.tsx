import { useEffect, useLayoutEffect, useState } from 'react';
import { useT } from './Locale';

const storageKey = 'sukufeni:layout-mode';
const desktopWidth = '(min-width: 761px)';
const choices = [['auto', 'Automatisch'], ['mobile', 'Mobiel'], ['desktop', 'Desktop']] as const;
type Mode = typeof choices[number][0];

export function MarketplaceLayout() {
  const t = useT();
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

  return <label className="market-layout-choice">
    <span>{t('Weergave')}</span>
    <select value={mode} onChange={event => {
      const value = event.target.value as Mode;
      setMode(value);
      try { localStorage.setItem(storageKey, value); } catch { /* The current view still works. */ }
    }}>
      {choices.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
    </select>
  </label>;
}
