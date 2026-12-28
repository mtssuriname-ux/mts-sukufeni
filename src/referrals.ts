import { marketplaceUrl } from './listingLink.js';
import { profileHandle, publicHandleFromPath, publicProfilePath } from './marketplace.js';

export const referralCampaign = 'uitnodigingen-2027-01';
export const referralPrizes = [750, 500, 250] as const;
export type ReferralSource = { kind: 'listing' | 'profile' | 'code'; value: string };

export const invitationCodePattern = '[0-9A-Fa-f]{12}';
const invitationCode = new RegExp('^' + invitationCodePattern + '$');
const listingId = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const storageKey = 'sukufeni:invitation';
const attributionAge = 7 * 24 * 60 * 60 * 1000;

export function referralSource(input: unknown): ReferralSource | undefined {
  if (!input || typeof input !== 'object' || !('kind' in input) || !('value' in input) || typeof input.value !== 'string') return;
  if (input.kind === 'code' && invitationCode.test(input.value.trim())) return { kind: 'code', value: input.value.trim().toUpperCase() };
  if (input.kind === 'listing' && listingId.test(input.value)) return { kind: input.kind, value: input.value.toLowerCase() };
  if (input.kind === 'profile' && profileHandle.test(input.value)) return { kind: input.kind, value: input.value };
}

export function profileShareLink(username: string) {
  return new URL(publicProfilePath(username) + '?uitnodiging=1', marketplaceUrl).href;
}

export function personalInvitationLink(code: string) {
  return new URL('/?view=registreren&code=' + encodeURIComponent(code), marketplaceUrl).href;
}

export function sharedReferral(url: URL) {
  const code = referralSource({ kind: 'code', value: url.searchParams.get('code') });
  if (code && url.searchParams.get('view') === 'registreren') return code;
  if (url.searchParams.get('uitnodiging') !== '1') return;
  const profile = publicHandleFromPath(url.pathname);
  if (profile) return referralSource({kind:'profile', value:profile});
  if (url.pathname === '/' || url.pathname === '/index.html') {
    return referralSource({kind:'listing', value:url.searchParams.get('listing')});
  }
}

export function rememberReferral(url: URL) {
  const source = sharedReferral(url);
  if (!source) return;
  try { localStorage.setItem(storageKey, JSON.stringify({ source, at: Date.now() })); } catch { /* Storage may be unavailable. */ }
}

export function pendingReferral() {
  try {
    const entry = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (entry && typeof entry.at === 'number' && Date.now() - entry.at < attributionAge) return referralSource(entry.source);
  } catch { /* Storage may be unavailable. */ }
}

export function clearReferral() {
  try { localStorage.removeItem(storageKey); } catch { /* Storage may be unavailable. */ }
}
