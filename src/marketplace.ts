import { formatMoney, type Currency } from './currency.js';

export type CatalogKind = 'products' | 'services';
export type SearchType = CatalogKind | 'businesses' | 'all';
export type BusinessInfo = { business_name: string; phone: string; facebook: string; website: string; whatsapp_enabled?: boolean };

export const blankBusiness: BusinessInfo = { business_name: '', phone: '', facebook: '', website: '' };
export function businessWhatsAppNumber(phone: string) {
  const formatted = phone.trim();
  const digits = formatted.replace(/\D/g, '');
  if (formatted.startsWith('+')) return /^[1-9]\d{6,14}$/.test(digits) ? digits : '';
  if (formatted.startsWith('00')) return /^[1-9]\d{6,14}$/.test(digits.slice(2)) ? digits.slice(2) : '';
  if (/^597\d{6,7}$/.test(digits)) return digits;
  return /^\d{6,7}$/.test(digits) ? '597' + digits : '';
}

export const profileHandle = /^[a-z][a-z0-9_-]{1,22}[a-z0-9]$/;
const reservedProfilePaths = new Set(['api', 'assets', 'icons', 'media', 'profiel', 'promo', 'kerstloting', 'test-photos']);

export function publicProfilePath(username: string) {
  const handle = encodeURIComponent(username);
  return reservedProfilePaths.has(username) ? '/profiel/' + handle : '/' + handle;
}

export function publicHandleFromPath(pathname: string) {
  const legacy = /^\/profiel\/([^/]+)\/?$/.exec(pathname)?.[1];
  const root = /^\/([^/]+)\/?$/.exec(pathname)?.[1];
  const handle = legacy ?? (root && !reservedProfilePaths.has(root) ? root : '');
  return profileHandle.test(handle) ? handle : undefined;
}

export const servicePriceModes = { fixed: 'Vaste prijs', from: 'Vanafprijs', quote: 'Op aanvraag' } as const;
export type PriceMode = keyof typeof servicePriceModes;

export type ListingAmount = { price: string | number | null; price_mode?: PriceMode; currency?: Currency };

export function listingPrice(listing: ListingAmount) {
  if (listing.price_mode === 'quote' || listing.price === null) return 'Op aanvraag';
  return (listing.price_mode === 'from' ? 'Vanaf ' : '') + formatMoney(Number(listing.price), listing.currency ?? 'SRD');
}

export type ProfileImageKind = 'avatar' | 'cover';
export type ProfileAppearanceData = { bio: string; avatar: boolean; cover: boolean; revision: number };
export const profileImageDimensions = { avatar: [320, 320], cover: [1050, 525] } as const;

export type StorefrontCategory = { id: string; name: string };
export const storefrontCategoryId = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
