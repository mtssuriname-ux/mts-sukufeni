import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const read = path => readFileSync(path, 'utf8');
const app = read('src/main.tsx');
const pages = [...app.match(/^type Page = (.*);$/m)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
const tabs = [...app.match(/const alertTabs = \[([\s\S]*?)\]/)[1].matchAll(/id: '([^']+)'/g)].map(m => m[1]);
assert(pages.length && tabs.length);
const ids = new Set();
for (const block of read('FENI.md').split(/^## /m).slice(1)) {
  const [heading, ...steps] = block.trim().split(/\r?\n/);
  const id = heading.match(/^(.+) <!-- ([\w-]+) -->$/)?.[2];
  assert(id && !ids.has(id), 'Invalid or duplicate heading: ' + heading);
  assert(steps.length >= 2 && steps.every((s,i) => s.startsWith((i+1)+'. ') && s.length > 4), 'Check steps for ' + id);
  ids.add(id);
}
const pagesWithoutGuide = new Set(['notifications', 'kerstloting', 'kerstloting-beheer']);
for (const id of [...pages.filter(page => !pagesWithoutGuide.has(page)), ...tabs,
  'login','register','adult-confirmation','recovery','close-account','filters','listing','example','manage','delete','seller','photo',
  'deal','review','user-report','report','details','publish','edit','offer','chat','app-release','opportunity-welcome','account-welcome','intro-video','admin-user','public-profile','profile-share','feni-feedback','profile-appearance','profile-crop','profile-management','site-copy','site-layout','storefront-categories','profile-listing-type','seller-upgrade','seller-modules','seller-pos','pos-remove-service','pos-receipt','referrals','referral-admin','admin-block','referral-payment','admin-cme-rate','email-confirmation','category-browser','admin-reminder','admin-notification-status','admin-work','support-thread','admin-tickets','admin-role','admin-registrations','admin-listing','stock-link','stock-today','pickup-order','pickup-sales']) {
  assert(ids.has(id), 'Missing Feni guide for ' + id);
}
console.log(ids.size + ' Feni topics verified');
assert(app.includes('<FeniIntro') && read('FENI.md').includes('Maak kennis met Feni'));

for (const label of ['Accountstatus', 'Sorteren op', 'Naam A–Z']) {
  assert(read('FENI.md').includes(label) && read('src/AccountDashboards.tsx').includes(label));
}

assert(read('FENI.md').includes('beschikbare module') && read('src/MarketplaceProfiles.tsx').includes('<SellerModuleShortcuts'));
