import { ChevronRight, Tags, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { call } from './client';
import { formatMoney, isCurrency } from './currency';
import { Guide } from './Guide';
import { useT } from './Locale';
import { OpportunityDigestList, type DailyOpportunityDigest } from './OpportunityDigest';
import type { Opportunity } from './Opportunities';
import './opportunity-welcome.css';

type Featured = Pick<Opportunity, 'id' | 'query' | 'district' | 'budget_amount' | 'budget_currency'>;

export function OpportunityWelcome({ onShown, onOpen, digest }: {
  digest?: DailyOpportunityDigest;
  onShown: () => void; onOpen: (featured?: string) => void;
}) {
  const t = useT();
  const [entry, setEntry] = useState<Featured | null>();
  const modal = useRef<HTMLDialogElement>(null);
  const shown = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useId();
  const description = useId();

  useEffect(() => {
    if (digest) return;
    const controller = new AbortController();
    call<Featured | null>('opportunities', { signal: controller.signal }, { view: 'featured' })
      .then(result => { if (!controller.signal.aborted) setEntry(result); })
      .catch(() => {});
    return () => controller.abort();
  }, [digest]);

  useEffect(() => {
    const dialog = modal.current;
    if (!dialog) return;
    const observer = new MutationObserver(show);
    let ready = false;

    function show() {
      if (!ready || shown.current || document.hidden || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      dialog!.showModal();
      shown.current = true;
      heading.current?.focus();
      observer.disconnect();
    }

    const timer = window.setTimeout(() => {
      ready = true;
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'aria-modal'] });
      show();
    }, 450);
    document.addEventListener('visibilitychange', show);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', show);
    };
  }, []);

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
      <h2 id={title} ref={heading} tabIndex={-1}>{t(digest ? 'Nieuwe verkoopkansen' : 'Wil je geld verdienen?')}</h2>
      <p id={description}>{t(digest ? 'Deze kopers zoeken iets dat jij misschien kunt aanbieden.' : 'Heb je het of ken je iemand die het heeft? Stuur een bericht.')}</p>
    </header>
    <div className="opportunity-welcome-body">
      {digest && <OpportunityDigestList entries={digest.entries} open={onOpen} />}
      {entry && !digest && <button className="opportunity-welcome-card" type="button" onClick={() => onOpen(entry.id)}>
        <span className="opportunity-welcome-card-icon"><Tags aria-hidden /></span>
        <span className="opportunity-welcome-copy">
          <small>{t('Uitgelichte zoekvraag')}</small>
          <strong>{entry.query}</strong>
          {entry.district && <small>{entry.district}</small>}
          {entry.budget_amount != null && isCurrency(entry.budget_currency) &&
            <span className="opportunity-welcome-budget">{t('Budget tot')} {formatMoney(Number(entry.budget_amount), entry.budget_currency)}</span>}
        </span>
        <ChevronRight aria-hidden />
      </button>}
      {!digest && entry === null && <p className="opportunity-welcome-empty">{t('Er zijn op dit moment geen zoekvragen voor je beschikbaar.')}</p>}
      <button className="opportunity-welcome-all" type="button" onClick={() => onOpen()}>{t('Bekijk verkoopkansen')} <ChevronRight aria-hidden /></button>
      <button className="opportunity-welcome-later" type="button" onClick={() => modal.current?.close()}>{t('Nu niet')}</button>
    </div>
  </dialog>, document.body);
}
