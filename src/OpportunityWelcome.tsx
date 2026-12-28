import { ChevronRight, Tags, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { call } from './client';
import { formatMoney, isCurrency } from './currency';
import { Guide } from './Guide';
import { useT } from './Locale';
import type { Opportunity } from './Opportunities';
import './opportunity-welcome.css';

const seenKey = 'sukufeni:opportunity-welcome-seen';

export function shouldShowOpportunityWelcome() {
  try { return sessionStorage.getItem(seenKey) !== 'yes'; } catch { return true; }
}

type Featured = Pick<Opportunity, 'id' | 'query' | 'district' | 'budget_amount' | 'budget_currency'>;

export function OpportunityWelcome({ onShown, onOpen }: {
  onShown: () => void; onOpen: (featured?: string) => void;
}) {
  const t = useT();
  const [entry, setEntry] = useState<Featured>();
  const modal = useRef<HTMLDialogElement>(null);
  const shown = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useId();
  const description = useId();

  useEffect(() => {
    const controller = new AbortController();
    call<Featured | null>('opportunities', { signal: controller.signal }, { view: 'featured' })
      .then(result => { if (!controller.signal.aborted && result) setEntry(result); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!entry) return;
    const dialog = modal.current;
    if (!dialog) return;
    function show() {
      if (shown.current || document.hidden || document.querySelector('dialog[open]') || !shouldShowOpportunityWelcome()) return;
      dialog?.showModal();
      shown.current = true;
      heading.current?.focus();
      try { sessionStorage.setItem(seenKey, 'yes'); } catch { /* The caller also tracks this in memory. */ }
    }
    const timer = window.setTimeout(show, 450);
    document.addEventListener('visibilitychange', show);
    document.addEventListener('close', show, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', show);
      document.removeEventListener('close', show, true);
    };
  }, [entry]);

  if (!entry) return null;
  return createPortal(<dialog ref={modal} className="opportunity-welcome" data-guide="opportunity-welcome"
    aria-labelledby={title} aria-describedby={description} onClose={event => {
      if (event.currentTarget === event.target) onShown();
    }}>
    <header className="opportunity-welcome-hero">
      <div className="opportunity-welcome-top">
        <span className="opportunity-welcome-brand"><Tags aria-hidden />{t('Verkoopkansen')}</span>
        <div className="opportunity-welcome-tools">
          <Guide screen="opportunity-welcome" />
          <button className="opportunity-welcome-close" aria-label={t('Sluit welkomstmelding')}
            type="button" onClick={() => modal.current?.close()}><X aria-hidden /></button>
        </div>
      </div>
      <h2 id={title} ref={heading} tabIndex={-1}>{t('Wil je geld verdienen?')}</h2>
      <p id={description}>{t('Heb je het of ken je iemand die het heeft? Stuur een bericht.')}</p>
    </header>
    <div className="opportunity-welcome-body">
      <button className="opportunity-welcome-card" type="button" onClick={() => onOpen(entry.id)}>
        <span className="opportunity-welcome-card-icon"><Tags aria-hidden /></span>
        <span className="opportunity-welcome-copy">
          <small>{t('Uitgelichte zoekvraag')}</small>
          <strong>{entry.query}</strong>
          {entry.district && <small>{entry.district}</small>}
          {entry.budget_amount != null && isCurrency(entry.budget_currency) &&
            <span className="opportunity-welcome-budget">{t('Budget tot')} {formatMoney(Number(entry.budget_amount), entry.budget_currency)}</span>}
        </span>
        <ChevronRight aria-hidden />
      </button>
      <button className="opportunity-welcome-all" type="button" onClick={() => onOpen()}>{t('Bekijk verkoopkansen')} <ChevronRight aria-hidden /></button>
      <button className="opportunity-welcome-later" type="button" onClick={() => modal.current?.close()}>{t('Nu niet')}</button>
    </div>
  </dialog>, document.body);
}
