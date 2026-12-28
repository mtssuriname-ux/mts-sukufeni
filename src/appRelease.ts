import packageInfo from '../package.json' with { type: 'json' };

export type AppRelease = { version: string; changes: string[] };

const version = packageInfo.version.split('-')[0];

export const appRelease: AppRelease = {
  version,
  changes: [
    'Op Home zie je bij je eerste bezoek aan de browsersessie een uitgelichte verkoopkans als er zoekvragen beschikbaar zijn.',
    'Via Stuur bericht bij een zoekvraag kun je de zoeker rechtstreeks spreken. Het gesprek staat bij Berichten.',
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
