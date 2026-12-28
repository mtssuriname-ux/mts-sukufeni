import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { call, errorText, post } from './client';
import { Guide } from './Guide';
import { adultRequiredEvent, adultStatement, type AdultConfirmationRequest } from './marketRules';

export function AdultConfirmation() {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const resume = useRef<AdultConfirmationRequest['finish'] | undefined>(undefined);
  const [nextAction, setNextAction] = useState<string>();

  function settle(accepted: boolean) {
    const current = resume.current;
    resume.current = undefined;
    current?.(accepted);
  }

  useEffect(() => {
    function open(event: Event) {
      if (!dialog.current || dialog.current.open) return;
      const pending = (event as CustomEvent<AdultConfirmationRequest | undefined>).detail;
      if (pending?.signal?.aborted) return;
      if (pending) {
        event.preventDefault();
        const abort = () => { settle(false); dialog.current?.close(); };
        pending.signal?.addEventListener('abort', abort, { once: true });
        resume.current = accepted => {
          pending.signal?.removeEventListener('abort', abort);
          pending.finish(accepted);
        };
      }
      setNextAction(pending?.message);
      dialog.current.showModal();
    }
    window.addEventListener(adultRequiredEvent, open);
    return () => {
      window.removeEventListener(adultRequiredEvent, open);
      settle(false);
    };
  }, []);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || new FormData(event.currentTarget).get('adult') !== 'on') return;
    const pending = resume.current;
    setBusy(true);
    setError('');
    try {
      await call('adult-confirmation', post({ adult: true }));
      if (pending !== resume.current) return;
      if (pending) {
        dialog.current?.close();
        settle(true);
      } else if (dialog.current?.open) setSaved(true);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return createPortal(<dialog className="storefront-category-sheet adult-confirmation" ref={dialog}
    data-guide="adult-confirmation" aria-labelledby={heading}
    onCancel={event => { if (busy) event.preventDefault(); }}
    onClose={() => { settle(false); setError(''); setSaved(false); dialog.current?.querySelector('form')?.reset(); }}>
    <div className="storefront-category-header">
      <h2 id={heading}>Bevestig dat je 18+ bent</h2>
      <Guide screen="adult-confirmation" />
    </div>
    {saved ? <div>
      <p role="status">Je verklaring is opgeslagen. Probeer je actie opnieuw.</p>
      <button className="primary" type="button" onClick={() => dialog.current?.close()}>Verder</button>
    </div> : <form onSubmit={confirm}>
      <p>Je moet 18 jaar of ouder zijn om een advertentie of zoekvraag te plaatsen, berichten te sturen of te handelen. Advertenties bekijken kan zonder account.</p>
      {nextAction && <p>{nextAction}</p>}
      <label className="checkbox"><input name="adult" type="checkbox" required disabled={busy} /> {adultStatement}</label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" type="submit" disabled={busy}>{busy ? 'Opslaan…' : 'Bevestig 18+'}</button>
      <button className="secondary" type="button" disabled={busy} onClick={() => dialog.current?.close()}>Terug</button>
    </form>}
  </dialog>, document.body);
}
