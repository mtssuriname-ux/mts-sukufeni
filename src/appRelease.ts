import packageInfo from '../package.json' with { type: 'json' };

export type AppRelease = { version: string; changes: string[] };

const version = packageInfo.version.split('-')[0];

export const appRelease: AppRelease = {
  version,
  changes: [
    'Filter op subcategorie, prijs, conditie en betaalmethode, ook vanuit een advertentie.',
    'Beheerders zien met iconen wie een profielfoto, bevestigde e-mail en zelf bevestigde naam heeft.',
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
