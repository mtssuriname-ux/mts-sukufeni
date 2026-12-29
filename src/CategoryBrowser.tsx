import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BriefcaseBusiness, CarFront, Camera, ChevronRight, Grid2X2, House, Laptop, Package, Shirt, Smartphone, Truck, Wrench, X } from 'lucide-react';
import { CopyAction, EditableCopy, LayoutHandle } from './SiteCopyEditor';
import { Guide } from './Guide';
import { categories, initialDiscovery, legacyServiceCategories, serviceCategoryGroups, type DiscoveryFilters } from './catalog';
import { useT } from './Locale';

type CategoryKind = 'products' | 'services';
type Scope = { label: string; choices: readonly string[]; filters: DiscoveryFilters };

const productGroups: Scope[] = Object.entries(categories).filter(([label]) => label !== 'Diensten').map(([label, choices]) =>
  ({ label, choices, filters: { ...initialDiscovery, category: label } }));

const serviceGroups: Scope[] = [
  ...serviceCategoryGroups.map(({ label, choices }) => ({
    label, choices, filters: { ...initialDiscovery, category: 'Diensten', serviceGroup: label },
  })),
  { label: 'Andere dienstcategorieën', choices: legacyServiceCategories, filters: { ...initialDiscovery, category: 'Diensten' } },
];

const productShortcuts = [
  { category: 'Elektronica', copyId: 'home-category-electronics', Icon: Smartphone },
  { category: 'Voertuigen en onderdelen', copyId: 'home-category-cars', Icon: CarFront },
  { category: 'Wonen', copyId: 'home-category-living', Icon: House },
  { category: 'Kleding en mode', copyId: 'home-category-clothing', Icon: Shirt },
] as const;
const serviceShortcuts = [
  { title: 'Fotografie en video', subcategory: 'Fotografie en video', Icon: Camera },
  { title: 'Computer en digitaal', serviceGroup: 'Computer en digitaal', Icon: Laptop },
  { title: 'Huis en tuin', serviceGroup: 'Huis en tuin', Icon: House },
  { title: 'Reparaties en voertuigen', serviceGroup: 'Reparaties en voertuigen', Icon: Wrench },
  { title: 'Vervoer en bezorging', serviceGroup: 'Vervoer en bezorging', Icon: Truck },
] as const;

function nameKey(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function CategoryBrowser({ choose, className, label = 'Alle categorieën', prominent = false }: {
  choose: (filters: DiscoveryFilters) => void; className?: string; label?: string; prominent?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={`category-browser-open ${className ?? (prominent ? 'category-browser-open--home' : 'text-button')}`}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      {prominent ? <span className="category-browser-grid" aria-hidden="true">
        <span /><span /><span /><span />
      </span> : <Grid2X2 size={18} aria-hidden />}
      <span>{t(label)}</span>
      {prominent && <ChevronRight size={16} aria-hidden />}
    </button>
    {open && createPortal(<CategoryDialog close={() => setOpen(false)} choose={choose} />, document.body)}
  </>;
}

function CategoryDialog({ close, choose }: { close: () => void; choose: (filters: DiscoveryFilters) => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [kind, setKind] = useState<'all' | CategoryKind>('all');
  const [query, setQuery] = useState('');
  const term = nameKey(query.trim());
  const matches = (label: string) => nameKey(label).includes(term) || nameKey(t(label)).includes(term);
  useEffect(() => { ref.current?.showModal(); }, []);
  function apply(filters: DiscoveryFilters) {
    ref.current?.close();
    choose(filters);
  }
  const blocks = [
    { type: 'products', title: 'Producten', groups: productGroups },
    { type: 'services', title: 'Diensten', groups: serviceGroups },
  ].filter(block => kind === 'all' || kind === block.type).map(block => ({
    ...block,
    groups: block.groups.flatMap(group => {
      const wholeGroup = matches(group.label);
      const choices = group.choices.filter(choice => wholeGroup || matches(choice));
      return wholeGroup || choices.length ? [{ ...group, choices }] : [];
    }),
  })).filter(block => block.groups.length);
  return <dialog className="storefront-category-sheet market-category-dialog" ref={ref}
    aria-labelledby={title} data-guide="category-browser" onClose={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="storefront-category-header">
      <h2 id={title}>{t('Alle categorieën')}</h2>
      <Guide screen="category-browser" />
      <button type="button" className="secondary storefront-category-close" aria-label="Sluit categorieën" onClick={() => ref.current?.close()}><X aria-hidden /></button>
    </div>
    <div className="segments" aria-label="Soort categorie">
      {([['all', 'Alles'], ['products', 'Producten'], ['services', 'Diensten']] as const).map(([key, label]) =>
        <button type="button" key={key} aria-pressed={kind === key} onClick={() => setKind(key)}>{t(label)}</button>)}
    </div>
    <label>{t('Zoek een categorie')}<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
    {!blocks.length && <p role="status">{t('Geen categorie gevonden.')}</p>}
    {blocks.map(block => <section key={block.type}>
      <h3>{t(block.title)}</h3>
      {block.groups.map(({ label, choices, filters }) => <details key={label + ':' + term} open={term ? true : undefined}>
        <summary>{t(label)}</summary>
        <div className="market-category-choices">
          {label !== 'Andere dienstcategorieën' && <button type="button" className="secondary" onClick={() => apply(filters)}>{t('Bekijk categorie')}</button>}
          {choices.map(choice => <button type="button" key={choice} className="secondary" onClick={() => apply({ ...filters, subcategory: choice })}>{t(choice)}</button>)}
        </div>
      </details>)}
    </section>)}
  </dialog>;
}

export function HomeCategories({ browse }: { browse: (filters: DiscoveryFilters) => void }) {
  const t = useT();
  const [kind, setKind] = useState<CategoryKind>('products');
  const shortcuts = useId();
  return <section className="discovery-categories" aria-labelledby="category-heading">
    <div className="discovery-heading">
      <h2 id="category-heading"><EditableCopy id="home-categories" /></h2>
      <CategoryBrowser choose={browse} prominent />
    </div>
    <div className="segments market-category-tabs" role="group" aria-label={t('Soort categorie')}>
      <button type="button" aria-controls={shortcuts} aria-pressed={kind === 'products'} onClick={() => setKind('products')}>
        <Package aria-hidden />{t('Producten')}
      </button>
      <button type="button" aria-controls={shortcuts} aria-pressed={kind === 'services'} onClick={() => setKind('services')}>
        <BriefcaseBusiness aria-hidden />{t('Diensten')}
      </button>
    </div>
    <div id={shortcuts} className="site-layout-home-categories market-category-shortcuts">
      <LayoutHandle region="home-categories" />
      {kind === 'products' ? productShortcuts.map(({ category, copyId, Icon }) =>
        <CopyAction copyId={copyId} className="secondary" type="button" key={category} onClick={() => browse({ ...initialDiscovery, category })}>
          <Icon aria-hidden /><span className="market-category-label"><EditableCopy id={copyId} insideAction /></span><ChevronRight className="category-chevron" aria-hidden />
        </CopyAction>) : serviceShortcuts.map(({ title, Icon, ...scope }) =>
        <button className="secondary" type="button" key={title} onClick={() => browse({ ...initialDiscovery, category: 'Diensten', ...scope })}>
          <Icon aria-hidden /><span className="market-category-label">{t(title)}</span><ChevronRight className="category-chevron" aria-hidden />
        </button>)}
    </div>
  </section>;
}
