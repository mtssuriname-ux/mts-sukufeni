import type { Currency } from './currency';
import type { PriceMode } from './marketplace';

export const propertyCategory = 'Vastgoed';

export function listingHasCondition(category: string) {
  return category !== 'Diensten' && category !== propertyCategory;
}

export const serviceCategoryGroups = [
  { label: 'Computer en digitaal', artwork: 'digital', tone: 'blue', choices: [
    'Computerreparatie en onderhoud', 'Software installeren en opschonen',
    'Netwerk en wifi', 'Websites, apps en automatisering',
  ] },
  { label: 'Huis en tuin', artwork: 'home', tone: 'green', choices: [
    'Kluswerk en installatie', 'Schoonmaak', 'Tuinonderhoud',
  ] },
  { label: 'Reparaties en voertuigen', artwork: 'repair', tone: 'orange', choices: [
    'Telefoon- en tabletreparatie', 'Reparatie van huishoudelijke apparaten', 'Auto- en motoronderhoud',
  ] },
  { label: 'Vervoer en bezorging', artwork: 'transport', tone: 'violet', choices: [
    'Personenvervoer', 'Ophalen en bezorgen', 'Verhuizen en transport',
  ] },
  { label: 'Lessen en begeleiding', artwork: 'lessons', tone: 'indigo', choices: [
    'Bijles en huiswerkbegeleiding', 'Training en coaching',
  ] },
  { label: 'Zakelijk en creatief', artwork: 'other', tone: 'teal', choices: [
    'Administratie en advies', 'Grafisch ontwerp en marketing', 'Fotografie en video',
  ] },
  { label: 'Persoonlijke diensten', artwork: 'other', tone: 'rose', choices: [
    'Haar en verzorging', 'Kleding maken en vermaken', 'Catering en maaltijden',
  ] },
  { label: 'Muziek en geluid', artwork: 'other', tone: 'indigo', choices: [
    'Muzieklessen', 'Dj en live muziek', 'Studio-opnames en muziekproductie',
    'Geluidsverhuur en geluidstechniek', 'Instrumenten stemmen en repareren',
  ] },
  { label: 'Vastgoeddiensten', artwork: 'home', tone: 'green', choices: [
    'Makelaardij en verhuurbemiddeling', 'Vastgoedbeheer', 'Taxatie van vastgoed',
  ] },
  { label: 'Overige diensten', artwork: 'other', tone: 'neutral', choices: ['Overig'] },
] as const;

export const legacyServiceCategories = [
  'Reparatie en onderhoud', 'ICT en digitaal', 'Huis en tuin', 'Vervoer', 'Lessen en coaching',
];

export function serviceCategoryGroup(subcategory: string) {
  return serviceCategoryGroups.find(group => group.choices.some(choice => choice === subcategory));
}

export const categories: Record<string, readonly string[]> = {
  Elektronica: ['Telefoons', 'Computers', "Tv's", 'Gaming', "Camera's", 'Audio', 'Overig'],
  'Voertuigen en onderdelen': ['Auto’s', 'Motorfietsen', 'Banden', 'Velgen', 'Onderdelen', 'Overig'],
  Wonen: ['Meubels', 'Apparaten', 'Keuken', 'Decoratie', 'Overig'],
  [propertyCategory]: [
    'Appartementen te huur', 'Appartementen te koop', 'Huizen te huur', 'Huizen te koop',
    'Kamers en studio’s', 'Vakantieverblijven', 'Grond en percelen', 'Bedrijfsruimten', 'Overig',
  ],
  Muziekinstrumenten: [
    'Gitaren en basgitaren', 'Piano’s en keyboards', 'Drums en percussie',
    'Blaasinstrumenten', 'Strijkinstrumenten', 'Studio- en podiumapparatuur',
    'Muziekaccessoires', 'Overig',
  ],
  'Kleding en mode': ['Heren', 'Dames', 'Kinderen', 'Schoenen', 'Accessoires', 'Overig'],
  'Baby en kind': ['Babyartikelen', 'Speelgoed', 'Kinderkleding', 'Overig'],
  'Sport en recreatie': ['Sportartikelen', 'Fitness', 'Buiten', 'Overig'],
  Gereedschap: ['Handgereedschap', 'Elektrisch gereedschap', 'Machines', 'Overig'],
  Diensten: [...serviceCategoryGroups.flatMap(group => [...group.choices]), ...legacyServiceCategories],
  Overig: [],
};
export const districts = ['Paramaribo', 'Wanica', 'Para', 'Commewijne', 'Saramacca', 'Coronie', 'Nickerie', 'Marowijne', 'Brokopondo', 'Sipaliwini'];
export const conditions = ['Nieuw', 'Gebruikt'];
export const payments = ['Contant', 'Bankoverschrijving', 'Mope', 'Alle betaalmethoden'];

export type ListingStatus = 'active' | 'paused' | 'sold' | 'removed';

export const listingStatusLabels = { active: 'Actief', paused: 'Gepauzeerd', sold: 'Verkocht', removed: 'Verwijderd' };

export type Listing = {
  id: string;
  test?: boolean;
  demo?: boolean;
  deal_state?: 'pending'|'confirmed';
  view_count?: number;
  photo_key?: string;
  status: ListingStatus;
  title: string;
  seller_name?: string | null;
  category: string;
  subcategory: string;
  price: string | null;
  price_mode?: PriceMode;
  currency?: Currency;
  has_photo?: boolean;
  negotiable: boolean;
  condition: string;
  district: string;
  payment: string;
  description: string;
  seller_note?: string;
  pickup_available?: number | null;
  storefront_category_id?: string | null;
};

export type DiscoverySort = 'recent' | 'popular' | 'deals' | 'personal' | 'price-asc' | 'price-desc';
export type DiscoveryFilters = {
  q: string; district: string; category: string; sort: DiscoverySort;
  subcategory?: string; serviceGroup?: string; condition?: string; payment?: string;
  minPrice?: string; maxPrice?: string; exclude?: string;
};

export const searchPricePattern = /^\d{1,12}(?:[.,]\d{1,2})?$/;
export const initialDiscovery: DiscoveryFilters = { q: '', district: '', category: '', sort: 'recent' };
export type DiscoveryPage = { items: Listing[]; next: string | null };
export const discoveryPageSize = 24;
