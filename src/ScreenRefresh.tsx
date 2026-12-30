import { useState, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Check, RefreshCw } from 'lucide-react';
import { useT } from './Locale';

export type RefreshRequest = { signal: AbortSignal; pending: () => boolean; finish: (success: boolean) => void };

export function useRefreshRequest() {
  const [request, setRequest] = useState<RefreshRequest>();
  function refresh(signal: AbortSignal) {
    return new Promise<boolean>(resolve => {
      let pending = true;
      function finish(success: boolean) {
        pending = false;
        signal.removeEventListener('abort', cancel);
        resolve(success);
      }
      function cancel() { finish(false); }
      signal.addEventListener('abort', cancel, { once: true });
      setRequest({ signal, pending: () => pending, finish });
    });
  }
  return { request, refresh };
}

export function ScreenRefresh({ indicator }: { indicator: Ref<HTMLDivElement> }) {
  const t = useT();
  return createPortal(<div className="screen-refresh" ref={indicator} hidden>
    <div className="screen-refresh-badge" aria-hidden="true">
      <span className="screen-refresh-icon"><RefreshCw /><Check /></span>
      <span data-phase="pull">{t('Trek om te vernieuwen')}</span>
      <span data-phase="ready">{t('Laat los om te vernieuwen')}</span>
      <span data-phase="busy">{t('Bezig met vernieuwen…')}</span>
      <span data-phase="done">{t('Vernieuwd')}</span>
      <span data-phase="failed">{t('Vernieuwen is niet gelukt')}</span>
    </div>
    <span className="sr-only" role="status" />
  </div>, document.body);
}
