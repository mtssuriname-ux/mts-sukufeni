import { useEffect, useState } from 'react';
import { call, errorText } from './client';

export type ReminderStatus = {
  state: 'sending' | 'sent' | 'failed' | 'uncertain';
  sentAt: string | null;
  attemptAt: string;
  availableAt: string;
  codeRequestedAt: string | null;
};

const dateTime = new Intl.DateTimeFormat('nl-SR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Paramaribo',
});
export const notificationDate = (value: string) => dateTime.format(new Date(value));

const reminderLabels = {
  sending: 'Herinnering wordt verstuurd', sent: 'Herinnering geaccepteerd door maildienst',
  failed: 'Verzending geweigerd door maildienst', uncertain: 'Verzending nog niet bevestigd',
};
const mailLabels: Record<string, string> = {
  sent: 'Geaccepteerd door maildienst', delivered: 'Afgeleverd bij ontvangende mailserver',
  opened: 'Openen gemeld door maildienst', clicked: 'Klik gemeld door maildienst', bounced: 'Teruggestuurd',
  delivery_delayed: 'Bezorging vertraagd', failed: 'Bezorging mislukt', complained: 'Als spam gemeld',
  suppressed: 'Niet afgeleverd door maildienst', canceled: 'Verzending geannuleerd',
};

export function ReminderSummary({ reminder, verified }: { reminder?: ReminderStatus | null; verified?: boolean }) {
  if (!reminder) return verified === false ? <small className="admin-reminder-status">Nog geen herinnering verstuurd</small> : null;
  const time = reminder.state === 'sent' && reminder.sentAt ? reminder.sentAt : reminder.attemptAt;
  return <small className="admin-reminder-status">
    <strong>{reminderLabels[reminder.state]}</strong>
    <span><time dateTime={time}>{notificationDate(time)}</time>
      {reminder.sentAt && reminder.state !== 'sent' && (' · Laatst verstuurd ' + notificationDate(reminder.sentAt))}
    </span>
    {reminder.codeRequestedAt && !verified && <span>Code aangevraagd na herinnering · e-mailadres nog niet bevestigd</span>}
    {!verified && Date.parse(reminder.availableAt) > Date.now() &&
      <span>Opnieuw mogelijk vanaf <time dateTime={reminder.availableAt}>{notificationDate(reminder.availableAt)}</time></span>}
  </small>;
}

type Push = {
  id: string; kind: string; createdAt: string; acceptedAt: string | null; channel: string;
  state: 'skipped' | 'accepted' | 'processed' | 'stopped' | 'expired' | 'pending'; read: boolean | null;
};
type Status = { verified: boolean; reminder: ReminderStatus | null; mailEvent: string | null; push: Push[] };
const pushLabels: Record<string, string> = {
  match: 'Passende advertentie', opportunity: 'Nieuwe verkoopkans', chat: 'Bericht of activiteit in chat', registration: 'Nieuwe registratie', favorite: 'Nieuw favoriet',
};
const pushStates = {
  pending: 'In wachtrij', accepted: 'Geaccepteerd door pushdienst', skipped: 'Overgeslagen',
  processed: 'Verwerkt · uitkomst onbekend', stopped: 'Verzendpogingen gestopt', expired: 'Verlopen',
};

export function AdminNotificationStatus({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Status>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    call<Status>('admin-dashboard', { signal: controller.signal }, { section: 'notification-status', id })
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [id, open, version]);

  function refresh() {
    setError('');
    setResult(undefined);
    setVersion(value => value + 1);
  }

  return <details className="dashboard-panel admin-notification-status" data-guide="admin-notification-status"
    onToggle={event => { setOpen(event.currentTarget.open); }}>
    <summary>Meldingsstatus</summary>
    {open && <>
      <button type="button" className="secondary admin-notification-refresh" onClick={refresh}>Status vernieuwen</button>
      {error && <p role="alert">{error}</p>}
      {!result && !error && <p role="status">Meldingsstatus laden…</p>}
      {result && <>
        <h3>E-mailherinnering</h3>
        <ReminderSummary reminder={result.reminder} verified={result.verified} />
        {result.reminder?.sentAt && <p>{result.mailEvent && Object.hasOwn(mailLabels, result.mailEvent) ? mailLabels[result.mailEvent]
          : 'Geen bezorg- of leesstatus beschikbaar.'}</p>}
        {result.mailEvent && ['opened','clicked'].includes(result.mailEvent) && <p>Dit signaal bevestigt geen menselijke lezing.</p>}
        <p>{result.verified ? 'E-mailadres bevestigd' : 'E-mailadres nog niet bevestigd'}</p>
        <h3>Recente pushmeldingen</h3>
        {result.push.length ? <ul className="admin-push-history">
          {result.push.map(job => <li key={job.id}>
            <strong>{pushLabels[job.kind] ?? 'Melding'} · {job.channel}</strong>
            <small>{pushStates[job.state]} · <time dateTime={job.acceptedAt ?? job.createdAt}>{notificationDate(job.acceptedAt ?? job.createdAt)}</time></small>
            {job.read !== null && <small>{job.read ? 'Melding gelezen in SukuFeni' : 'Melding nog niet gelezen in SukuFeni'}</small>}
          </li>)}
        </ul> : <p>Geen pushmeldingen in de wachtrijgeschiedenis van de afgelopen 14 dagen.</p>}
        {result.push.length > 0 && <p>Acceptatie door de pushdienst bevestigt geen ontvangst op het toestel.</p>}
      </>}
    </>}
  </details>;
}
