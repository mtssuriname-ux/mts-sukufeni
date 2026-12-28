import { Grid2X2, LayoutList, List } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useT } from './Locale';
import './list-views.css';

const options = [
  { mode: 'compact', label: 'Compacte lijst', Icon: List },
  { mode: 'grid', label: 'Raster', Icon: Grid2X2 },
  { mode: 'feed', label: 'Uitgebreide lijst', Icon: LayoutList },
] as const;

export type ListViewMode = typeof options[number]['mode'];

export function useListView(scope: string, defaultMode: ListViewMode = 'compact') {
  const key = 'sukufeni:list-view:' + scope;
  const [mode, setMode] = useState<ListViewMode>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === 'compact' || saved === 'grid' || (saved === 'feed' && scope === 'search') ? saved : defaultMode;
    } catch {
      return defaultMode;
    }
  });
  return {
    mode,
    change(next: ListViewMode) {
      setMode(next);
      try { localStorage.setItem(key, next); } catch { /* Keep the view for this session. */ }
    },
  };
}

export function ListView({ view, expanded = false, label }: {
  view: ReturnType<typeof useListView>; expanded?: boolean; label?: ReactNode;
}) {
  const t = useT();
  return <div className="list-view" role="group" aria-label={t('Weergave')}>
    <span className="list-view-label">{label ?? t('Weergave')}</span>
    <div className="list-view-options">
      {options.slice(0, expanded ? options.length : 2).map(({ mode, label, Icon }) =>
        <button key={mode} type="button" aria-pressed={mode === view.mode} onClick={() => view.change(mode)}>
          <Icon aria-hidden /> <span>{t(label)}</span>
        </button>)}
    </div>
  </div>;
}
