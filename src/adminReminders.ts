export const reminderLabels = {
  verification: 'E-mail bevestigen',
  photo: 'Profielfoto toevoegen',
  campaign: 'Meedoen aan de actie',
  push: 'Pushmeldingen inschakelen',
  combined: 'Alles in één',
} as const;

export type ReminderKind = keyof typeof reminderLabels;
export const reminderKinds = Object.keys(reminderLabels) as ReminderKind[];
export function isReminderKind(value: unknown): value is ReminderKind {
  return typeof value === 'string' && Object.hasOwn(reminderLabels, value);
}
