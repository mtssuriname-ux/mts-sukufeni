import { useT } from './Locale';
import { serviceCategoryGroup, type Listing } from './catalog';
import type { StorefrontCategory } from './marketplace';

const tones = ['blue', 'violet', 'green', 'amber', 'rose', 'teal', 'orange', 'indigo'] as const;
const categoryTones: Record<string, typeof tones[number]> = {
  Elektronica: 'blue',
  'Voertuigen en onderdelen': 'violet',
  Wonen: 'green',
  Vastgoed: 'teal',
  Muziekinstrumenten: 'indigo',
  'Kleding en mode': 'rose',
  'Baby en kind': 'amber',
  'Sport en recreatie': 'teal',
  Gereedschap: 'orange',
  'Reparatie en onderhoud': 'orange',
  'ICT en digitaal': 'blue',
  'Huis en tuin': 'green',
  Vervoer: 'violet',
  'Lessen en coaching': 'indigo',
};

export function storefrontCategoryTone(id: string) {
  let hash = 0;
  for (const character of id) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  return tones[hash % tones.length];
}

export function ListingCategoryBadge({ item, storefront }: {
  item: Pick<Listing, 'category' | 'subcategory'>; storefront?: StorefrontCategory;
}) {
  const t = useT();
  const label = storefront?.name || (item.category === 'Diensten' ? item.subcategory || item.category : item.category);
  if (!label) return null;
  const tone = storefront ? storefrontCategoryTone(storefront.id) : serviceCategoryGroup(label)?.tone ?? categoryTones[label] ?? 'neutral';
  return <span className="listing-category-badge" data-category-tone={tone}>{storefront ? label : t(label)}</span>;
}
