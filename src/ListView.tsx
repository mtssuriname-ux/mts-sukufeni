import { Grid2X2, LayoutList, List } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useT } from './Locale';
import './list-views.css';

const options = [
  { mode: 'grid', label: 'Raster', Icon: Grid2X2 },
  { mode: 'compact', label: 'Compacte lijst', Icon: List },
  { mode: 'feed', label: 'Uitgebreide lijst', Icon: LayoutList },
] as const;

const phoneViewport = '(max-width: 599px), (max-height: 480px) and (pointer: coarse)';

export type ListViewMode = typeof options[number]['mode'];

export function useListView(scope: string) {
  const key = 'sukufeni:list-view:' + scope;
  const isSearch = scope === 'search';
  const [phone, setPhone] = useState(() => isSearch && window.matchMedia(phoneViewport).matches);
  const [selection, setSelection] = useState<ListViewMode | undefined>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === 'compact' || saved === 'grid' || (saved === 'feed' && isSearch) ? saved : undefined;
    } catch {
      return undefined;
    }
  });
  useEffect(() => {
    if (!isSearch) return;
    const query = window.matchMedia(phoneViewport);
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [isSearch]);

  const defaultMode = isSearch && phone ? 'feed' : 'grid';
  return {
    mode: selection ?? defaultMode,
    defaultMode,
    change(next: ListViewMode) {
      setSelection(next);
      try { localStorage.setItem(key, next); } catch { /* Keep the view for this session. */ }
    },
  };
}

export function ListView({ view, expanded = false, label }: {
  view: ReturnType<typeof useListView>; expanded?: boolean; label?: ReactNode;
}) {
  const t = useT();
  const [grid, compact, feed] = options;
  const choices = !expanded ? [grid, compact] : view.defaultMode === 'feed' ? [feed, grid, compact] : options;
  return <div className="list-view" role="group" aria-label={t('Weergave')}>
    <span className="list-view-label">{label ?? t('Weergave')}</span>
    <div className="list-view-options">
      {choices.map(({ mode, label, Icon }) =>
        <button key={mode} type="button" aria-pressed={mode === view.mode} onClick={() => view.change(mode)}>
          <Icon aria-hidden /> <span>{t(label)}</span>
        </button>)}
    </div>
  </div>;
}
