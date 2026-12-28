import packageInfo from '../package.json' with { type: 'json' };

export type AppRelease = { version: string; changes: string[] };

const version = packageInfo.version.split('-')[0];

export const appRelease: AppRelease = {
  version,
  changes: [
    'Diensten kun je bewerken en verwijderen vanuit Voorraad & kassa.',
    'Kopers en verkopers krijgen meldingen over afhaalbestellingen.',
    'Opgeslagen advertenties vind je bij Mijn concepten.',
    'Dien een vraag, verzoek of klacht in en bekijk het antwoord bij Hulp en klachten.',
    'Beheerders zien advertentietellers, verstuurde herinneringen en uitgevoerde taken.',
    'Aanbiedingen en zoekvragen voor wapens, munitie en recreatieve drugs zijn verboden.',
  ],
};

const versionPattern = /^\d+\.\d+\.\d+$/;

export function isAppRelease(value: unknown): value is AppRelease {
  if (!value || typeof value !== 'object') return false;
  const release = value as Partial<AppRelease>;
  return typeof release.version === 'string' && versionPattern.test(release.version)
    && Array.isArray(release.changes) && release.changes.every(change => typeof change === 'string' && change.trim());
}

export function isNewerVersion(candidate: string, current: string) {
  if (!versionPattern.test(candidate)) return false;
  if (!versionPattern.test(current)) return true;
  const before = current.split('.').map(Number);
  const after = candidate.split('.').map(Number);
  const difference = after.findIndex((part, index) => part !== before[index]);
  return difference >= 0 && after[difference] > before[difference];
}
